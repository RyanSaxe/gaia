// The painted sky as one piece: every body as bytes, set side by side on a few
// gray pictures. At full size stands what holds the grain of the brush: the
// cover, the open sky and the strongest basis picture. How long the paint lasts
// and the other basis pictures stand at half size.

import type { Body } from "./bodies.ts";
import { BASIS, type LitBody, paintBody } from "./light.ts";
import type { Brushes } from "./marks.ts";
import type { Frame } from "./shape.ts";

/** Pixels a radian: what a screen 1080 high shows with a field of view of 34 degrees. */
const DENSITY = 1766;
/** The width of the full pictures. A body is never wider. */
const WIDE = 8192;

export const FULL_PICTURES = ["cover", "open", "first"] as const;
export const HALF_PICTURES = [
  "lasts",
  "rest0",
  "rest1",
  "rest2",
  "rest3",
  "rest4",
] as const;
export type PictureName =
  | (typeof FULL_PICTURES)[number]
  | (typeof HALF_PICTURES)[number];

/** A body as bytes, before it has a place on the pictures. Its width and height are even. */
export interface StoredBody {
  readonly key: string;
  readonly w: number;
  readonly h: number;
  readonly frame: Frame;
  /** What the largest value of `first` stands for, and that of the other basis pictures. */
  readonly first: number;
  readonly rest: number;
  readonly pictures: Readonly<Record<PictureName, Uint8Array>>;
  /** The weights of the basis pictures by hour and age. */
  readonly table: Float32Array;
}

/** Where a body stands on the full pictures, in pixels. On the others everything is half as large. */
export interface PlacedBody extends Pick<
  StoredBody,
  "key" | "w" | "h" | "frame" | "first" | "rest"
> {
  readonly x: number;
  readonly y: number;
}

/** A sky's bodies on their pictures. */
export interface Sky {
  readonly seed: number;
  /** Width and height of the full pictures. */
  readonly size: readonly [number, number];
  readonly bodies: readonly PlacedBody[];
  readonly pictures: Readonly<Record<PictureName, Uint8Array>>;
  /** The weights of every body in the order of `bodies`, as shares of `peak` in 1/32767. */
  readonly tables: Int16Array;
  readonly peak: number;
}

const byte = (v: number): number =>
  Math.max(0, Math.min(255, Math.round(v * 255)));

function largest(pictures: readonly Float32Array[]): number {
  let most = 1e-6;
  for (const picture of pictures) {
    for (const v of picture) most = Math.max(most, Math.abs(v));
  }
  return most;
}

function atFullSize(
  lit: LitBody,
  picture: Float32Array,
  most: number,
  w: number,
  h: number,
): Uint8Array {
  const bytes = new Uint8Array(w * h);
  for (let y = 0; y < lit.h; y++) {
    for (let x = 0; x < lit.w; x++) {
      bytes[y * w + x] = byte((picture[y * lit.w + x] as number) / most);
    }
  }
  return bytes;
}

/** Halves a picture. Each pixel counts by how much paint covers it. */
function atHalfSize(
  lit: LitBody,
  picture: Float32Array,
  w: number,
  h: number,
): Float32Array {
  const half = new Float32Array((w * h) / 4);
  for (let y = 0; y < h / 2; y++) {
    for (let x = 0; x < w / 2; x++) {
      let sum = 0;
      let weight = 0;
      for (let corner = 0; corner < 4; corner++) {
        const X = Math.min(lit.w - 1, 2 * x + (corner % 2));
        const Y = Math.min(lit.h - 1, 2 * y + (corner >> 1));
        const o = Y * lit.w + X;
        const c = (lit.cover[o] as number) + 1e-3;
        sum += (picture[o] as number) * c;
        weight += c;
      }
      half[(y * w) / 2 + x] = sum / weight;
    }
  }
  return half;
}

/** Paints one body and keeps it as bytes. This is the long part of a sky's work, and bodies can be painted apart from one another. */
export function storeBody(body: Body, brushes: Brushes): StoredBody {
  const px = body.wide * DENSITY;
  const lit = paintBody(body, px, brushes);
  const w = lit.w + (lit.w % 2);
  const h = lit.h + (lit.h % 2);
  const [strongest, ...others] = lit.basis as [Float32Array, ...Float32Array[]];
  const first = largest([strongest]);
  const rest = largest(others);
  const full = (picture: Float32Array, most: number): Uint8Array =>
    atFullSize(lit, picture, most, w, h);
  const signed = (picture: Float32Array | undefined): Uint8Array => {
    if (picture === undefined) {
      throw new Error(
        `The cloud ${body.key} has fewer than ${BASIS} pictures.`,
      );
    }
    return Uint8Array.from(atHalfSize(lit, picture, w, h), (v) =>
      byte((128 + (v / rest) * 127) / 255),
    );
  };
  return {
    key: body.key,
    w,
    h,
    frame: [
      lit.frame[0],
      lit.frame[3] - h / px,
      lit.frame[0] + w / px,
      lit.frame[3],
    ],
    first,
    rest,
    pictures: {
      cover: full(lit.cover, 1),
      open: full(lit.open, 1),
      first: full(strongest, first),
      lasts: Uint8Array.from(atHalfSize(lit, lit.lasts, w, h), byte),
      rest0: signed(others[0]),
      rest1: signed(others[1]),
      rest2: signed(others[2]),
      rest3: signed(others[3]),
      rest4: signed(others[4]),
    },
    table: lit.table,
  };
}

/** Sets the bodies in rows, the tallest first, and returns each with its corner, and the height they take together. */
function placed(bodies: readonly StoredBody[]): {
  readonly at: readonly (readonly [StoredBody, number, number])[];
  readonly height: number;
} {
  let x = 0;
  let y = 0;
  let row = 0;
  const at = bodies
    .toSorted((a, b) => b.h - a.h || (a.key < b.key ? -1 : 1))
    .map((body) => {
      if (x + body.w > WIDE) {
        y += row;
        x = 0;
        row = 0;
      }
      const corner = [body, x, y] as const;
      x += body.w;
      row = Math.max(row, body.h);
      return corner;
    });
  return { at, height: y + row };
}

/** Sets every body of a sky on its pictures. The bodies may come in any order. */
export function skyFrom(seed: number, stored: readonly StoredBody[]): Sky {
  const { at, height } = placed(stored);
  const sheet = (name: PictureName, by: 1 | 2): Uint8Array => {
    const wide = WIDE / by;
    const picture = new Uint8Array((wide * height) / by);
    for (const [body, x, y] of at) {
      const w = body.w / by;
      for (let row = 0; row < body.h / by; row++) {
        picture.set(
          body.pictures[name].subarray(row * w, (row + 1) * w),
          (y / by + row) * wide + x / by,
        );
      }
    }
    return picture;
  };
  let peak = 0;
  for (const [{ table }] of at) {
    for (const v of table) peak = Math.max(peak, Math.abs(v));
  }
  return {
    seed,
    size: [WIDE, height],
    bodies: at.map(([{ key, w, h, frame, first, rest }, x, y]) => ({
      key,
      x,
      y,
      w,
      h,
      frame,
      first,
      rest,
    })),
    pictures: {
      cover: sheet("cover", 1),
      open: sheet("open", 1),
      first: sheet("first", 1),
      lasts: sheet("lasts", 2),
      rest0: sheet("rest0", 2),
      rest1: sheet("rest1", 2),
      rest2: sheet("rest2", 2),
      rest3: sheet("rest3", 2),
      rest4: sheet("rest4", 2),
    },
    tables: Int16Array.from(
      at.flatMap(([{ table }]) => [...table]),
      (v) => Math.round((v / peak) * 32767),
    ),
    peak,
  };
}
