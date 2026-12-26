// The sheet a cloud is painted on: a cover and several values for each pixel.
// The values stay multiplied by the cover until the sheet is cut.

import type { Mark } from "./marks.ts";
import { clamp } from "./numbers.ts";

/** Where a mark lands: its middle, the direction of the pull, its length and its width, in pixels. */
export interface Stroke {
  readonly x: number;
  readonly y: number;
  readonly angle: number;
  readonly long: number;
  readonly wide: number;
}

export interface Cut {
  readonly w: number;
  readonly h: number;
  /** How much was cut off on the left and above. */
  readonly x: number;
  readonly y: number;
  /** The cover first, then each value. A value no longer carries the cover, and goes on a little beside the paint, so a filtered edge never picks up emptiness. */
  readonly planes: readonly Float32Array[];
}

/** The least cover that counts as paint. */
const PAINTED = 0.004;
/** Pixels left free round the paint when a sheet is cut. */
const MARGIN = 4;
/** Pixels by which a value goes on beside the paint. */
const BESIDE = 6;

interface Bounds {
  readonly x0: number;
  readonly x1: number;
  readonly y0: number;
  readonly y1: number;
}

function printFor(mark: Mark, long: number, wide: number): Mark[number] {
  const largest = (mark[0] as Mark[number]).size;
  const step = Math.round(
    Math.log2(largest / Math.max(3, Math.min(long, wide) * 1.4)),
  );
  return mark[clamp(step, 0, mark.length - 1)] as Mark[number];
}

export class Sheet {
  readonly w: number;
  readonly h: number;
  /** Numbers for each pixel: the cover, then the values. */
  readonly channels: number;
  /** Paint covers a small part of most sheets, so a row takes memory only once some lands on it. */
  readonly #rows: (Float32Array | undefined)[];

  constructor(w: number, h: number, values: number) {
    this.w = w;
    this.h = h;
    this.channels = values + 1;
    this.#rows = Array.from({ length: h });
  }

  /** The numbers of a row, for painting on it. */
  row(y: number): Float32Array {
    return (this.#rows[y] ??= new Float32Array(this.w * this.channels));
  }

  lay(
    mark: Mark,
    { x, y, angle, long, wide }: Stroke,
    values: ArrayLike<number>,
    cover: number,
  ): void {
    if (long < 0.4 || wide < 0.3 || cover <= 0.003) return;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const ex = (Math.abs(c) * long + Math.abs(s) * wide) / 2 + 1;
    const ey = (Math.abs(s) * long + Math.abs(c) * wide) / 2 + 1;
    const x0 = Math.max(0, Math.floor(x - ex));
    const x1 = Math.min(this.w - 1, Math.ceil(x + ex));
    const y0 = Math.max(0, Math.floor(y - ey));
    const y1 = Math.min(this.h - 1, Math.ceil(y + ey));
    const { size: n, cover: print } = printFor(mark, long, wide);
    const alongStep = n / long;
    const acrossStep = n / wide;
    const outside = (p: number): boolean => p < 0 || p >= n - 1;
    for (let j = y0; j <= y1; j++) {
      const dy = j + 0.5 - y;
      for (let i = x0; i <= x1; i++) {
        const dx = i + 0.5 - x;
        const p = (dx * c + dy * s) * alongStep + n / 2 - 0.5;
        const q = (-dx * s + dy * c) * acrossStep + n / 2 - 0.5;
        if (outside(p) || outside(q)) continue;
        const iu = p | 0;
        const iv = q | 0;
        const fu = p - iu;
        const fv = q - iv;
        const e = iv * n + iu;
        const k =
          (((print[e] as number) * (1 - fu) + (print[e + 1] as number) * fu) *
            (1 - fv) +
            ((print[e + n] as number) * (1 - fu) +
              (print[e + n + 1] as number) * fu) *
              fv) *
          cover;
        if (k > PAINTED) this.#mix(this.row(j), i * this.channels, values, k);
      }
    }
  }

  #mix(
    paint: Float32Array,
    o: number,
    values: ArrayLike<number>,
    k: number,
  ): void {
    const { channels } = this;
    const rest = 1 - k;
    paint[o] = (paint[o] as number) * rest + k;
    for (let b = 1; b < channels; b++) {
      paint[o + b] =
        (paint[o + b] as number) * rest + (values[b - 1] as number) * k;
    }
  }

  #bounds(): Bounds | null {
    const { w, h, channels } = this;
    let x0 = w;
    let x1 = -1;
    let y0 = h;
    let y1 = -1;
    for (const [y, paint] of this.#rows.entries()) {
      if (paint === undefined) continue;
      for (let x = 0; x < w; x++) {
        if ((paint[x * channels] as number) <= PAINTED) continue;
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = y;
      }
    }
    return x1 < 0 ? null : { x0, x1, y0, y1 };
  }

  /** Returns the painted part of the sheet, or null when nothing was painted. */
  cut(): Cut | null {
    const bounds = this.#bounds();
    if (bounds === null) return null;
    const x0 = bounds.x0 - MARGIN;
    const y0 = bounds.y0 - MARGIN;
    const w = bounds.x1 + MARGIN + 1 - x0;
    const h = bounds.y1 + MARGIN + 1 - y0;
    const planes = Array.from(
      { length: this.channels },
      () => new Float32Array(w * h),
    );
    const known = new Uint8Array(w * h);
    for (let y = Math.max(0, -y0); y < Math.min(h, this.h - y0); y++) {
      const paint = this.#rows[y + y0];
      if (paint === undefined) continue;
      for (let x = Math.max(0, -x0); x < Math.min(w, this.w - x0); x++) {
        liftFrom(paint, (x + x0) * this.channels, planes, known, y * w + x);
      }
    }
    for (let pass = 0; pass < BESIDE; pass++) runOn(planes, known, w, h);
    return { w, h, x: x0, y: y0, planes };
  }
}

/** Takes a painted pixel into the planes, its values without the cover. */
function liftFrom(
  paint: Float32Array,
  o: number,
  planes: readonly Float32Array[],
  known: Uint8Array,
  i: number,
): void {
  const cover = paint[o] as number;
  if (cover <= PAINTED) return;
  known[i] = 1;
  for (const [b, plane] of planes.entries()) {
    plane[i] = b === 0 ? Math.min(1, cover) : (paint[o + b] as number) / cover;
  }
}

function knownBeside(
  known: Uint8Array,
  w: number,
  h: number,
  x: number,
  y: number,
): number[] {
  const i = y * w + x;
  const beside: number[] = [];
  if (x + 1 < w && known[i + 1] === 1) beside.push(i + 1);
  if (x > 0 && known[i - 1] === 1) beside.push(i - 1);
  if (y + 1 < h && known[i + w] === 1) beside.push(i + w);
  if (y > 0 && known[i - w] === 1) beside.push(i - w);
  return beside;
}

/** Lets every value run one pixel further out from the paint. The cover stays. */
function runOn(
  planes: readonly Float32Array[],
  known: Uint8Array,
  w: number,
  h: number,
): void {
  const reached: number[] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (known[i] === 1) continue;
      const beside = knownBeside(known, w, h, x, y);
      if (beside.length === 0) continue;
      reached.push(i);
      for (const plane of planes.slice(1)) {
        let sum = 0;
        for (const j of beside) sum += plane[j] as number;
        plane[i] = sum / beside.length;
      }
    }
  }
  for (const i of reached) known[i] = 1;
}
