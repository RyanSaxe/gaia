// How far the outline of a shape moves when a coarser one takes its place, and what
// moved it.

import { Box } from "../box.ts";
import type { Pieces, Triangles } from "./corners.ts";

/** The way between two axes, and how far a pixel lies from the next one across. */
const SLANTED = 7071 / 10_000;
const DIAGONAL = 1414 / 1000;
/** Four sides it is looked at from, level: along x, along z and between them. The picture's x runs this way over the ground, and its y runs up. */
const SIDES = [
  [1, 0],
  [0, 1],
  [SLANTED, SLANTED],
  [SLANTED, -SLANTED],
] as const;
/** The most pixels a picture is wide. */
const MOST = 1200;
const FAR = 1e6;

interface Picture {
  readonly wide: number;
  readonly high: number;
  /** Pixels to the meter. */
  readonly fine: number;
  readonly way: readonly [x: number, z: number];
  readonly left: number;
  readonly low: number;
}

/** Calls `mark` with every pixel that a triangle covers. */
function cover(
  { wide, high, fine, way, left, low }: Picture,
  places: Float64Array,
  three: readonly [a: number, b: number, c: number],
  mark: (pixel: number) => void,
): void {
  const x = (i: number): number =>
    ((places[i * 3] as number) * way[0] +
      (places[i * 3 + 2] as number) * way[1] -
      left) *
    fine;
  const y = (i: number): number => ((places[i * 3 + 1] as number) - low) * fine;
  const [a, b, c] = three;
  const [x0, x1, x2] = [x(a), x(b), x(c)];
  const [y0, y1, y2] = [y(a), y(b), y(c)];
  const whole = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
  if (Math.abs(whole) < 1e-6) return;
  const share = 1 / whole;
  const left0 = Math.max(0, Math.floor(Math.min(x0, x1, x2)));
  const right = Math.min(wide - 1, Math.ceil(Math.max(x0, x1, x2)));
  const bottom = Math.max(0, Math.floor(Math.min(y0, y1, y2)));
  const top = Math.min(high - 1, Math.ceil(Math.max(y0, y1, y2)));
  for (let row = bottom; row <= top; row++) {
    const py = row + 0.5;
    for (let column = left0; column <= right; column++) {
      const px = column + 0.5;
      const u = ((px - x0) * (y2 - y0) - (x2 - x0) * (py - y0)) * share;
      if (u < -1e-4) continue;
      const w = ((x1 - x0) * (py - y0) - (px - x0) * (y1 - y0)) * share;
      if (w >= -1e-4 && u + w <= 1.0001) mark(row * wide + column);
    }
  }
}

function outlineOf(
  picture: Picture,
  places: Float64Array,
  triangles: Triangles,
): Uint8Array {
  const filled = new Uint8Array(picture.wide * picture.high);
  for (const list of triangles.values()) {
    for (let t = 0; t < list.length; t += 3) {
      const three = [list[t], list[t + 1], list[t + 2]] as [
        number,
        number,
        number,
      ];
      cover(picture, places, three, (pixel) => {
        filled[pixel] = 1;
      });
    }
  }
  return filled;
}

/** Adds the pieces whose triangles cover a marked pixel. */
function blame(
  picture: Picture,
  places: Float64Array,
  triangles: Triangles,
  pieces: Pieces,
  marked: Uint8Array,
  who: Set<number>,
): void {
  for (const [group, list] of triangles) {
    const own = pieces.get(group) ?? [];
    for (let t = 0; t < list.length; t += 3) {
      const piece = own[t / 3] as number;
      if (who.has(piece)) continue;
      const three = [list[t], list[t + 1], list[t + 2]] as [
        number,
        number,
        number,
      ];
      cover(picture, places, three, (pixel) => {
        if (marked[pixel] === 1) who.add(piece);
      });
    }
  }
}

/** For every pixel how far the nearest one lies that is `want`, in pixels. */
function distances(
  filled: Uint8Array,
  want: 0 | 1,
  { wide, high }: Picture,
): Float32Array {
  const far = Float32Array.from(filled, (is) => (is === want ? 0 : FAR));
  /** Looks at the four pixels that were asked before this one. */
  const pass = (x: number, y: number, step: 1 | -1): void => {
    const o = y * wide + x;
    let v = far[o] as number;
    if (v === 0) return;
    const before = step === 1 ? x > 0 : x < wide - 1;
    const after = step === 1 ? x < wide - 1 : x > 0;
    const above = step === 1 ? y > 0 : y < high - 1;
    const ask = (is: boolean, by: number, cost: number): void => {
      const own = (far[o - by * step] ?? FAR) + cost;
      if (is && own < v) v = own;
    };
    ask(before, 1, 1);
    ask(above, wide, 1);
    ask(before && above, wide + 1, DIAGONAL);
    ask(after && above, wide - 1, DIAGONAL);
    far[o] = v;
  };
  for (let y = 0; y < high; y++) {
    for (let x = 0; x < wide; x++) pass(x, y, 1);
  }
  for (let y = high - 1; y >= 0; y--) {
    for (let x = wide - 1; x >= 0; x--) pass(x, y, -1);
  }
  return far;
}

/** Two shapes and which piece each of their triangles belongs to. */
export interface Compared {
  readonly fine: Triangles;
  readonly coarse: Triangles;
  readonly finePieces: Pieces;
  readonly coarsePieces: Pieces;
}

/**
 * The most that the outline moves, in meters. A place that only one shape covers
 * counts by how far the other is, but by no more than how wide the thing is there: a
 * wire that goes far from any wall counts as its own three centimeters. Pieces that
 * stand where it moved by more than `size` are added to `who`.
 */
export function outlineShift(
  places: Float64Array,
  { fine, coarse, finePieces, coarsePieces }: Compared,
  size: number,
  who: Set<number>,
): number {
  const box = new Box();
  for (const list of fine.values()) {
    for (const c of list) box.holdAll(places.subarray(c * 3, c * 3 + 3));
  }
  const { low, high } = box;
  if (low[0] > high[0]) return 0;
  const span = Math.max(...box.size(0.1));
  // Four pixels to `size`, unless a large thing would make the picture too wide.
  const pixel = Math.max(size / 4, span / MOST);
  let most = 0;
  for (const way of SIDES) {
    const ends = [low[0], high[0]].flatMap((x) =>
      [low[2], high[2]].map((z) => x * way[0] + z * way[1]),
    );
    const left = Math.min(...ends);
    const picture: Picture = {
      wide: Math.ceil((Math.max(...ends) - left) / pixel) + 4,
      high: Math.ceil((high[1] - low[1]) / pixel) + 4,
      fine: 1 / pixel,
      way,
      left: left - pixel * 2,
      low: low[1] - pixel * 2,
    };
    const before = outlineOf(picture, places, fine);
    const after = outlineOf(picture, places, coarse);
    const lost = missing(before, after, picture, { size, pixel });
    const grown = missing(after, before, picture, { size, pixel });
    const worst = Math.max(lost.worst, grown.worst);
    most = Math.max(most, worst * pixel);
    if (worst * pixel <= size) continue;
    blame(picture, places, fine, finePieces, lost.marked, who);
    blame(picture, places, coarse, coarsePieces, grown.marked, who);
  }
  return most;
}

/** What one outline covers and the other doesn't: how far that is at most, and the pixels where it is more than `size` meters. */
function missing(
  own: Uint8Array,
  other: Uint8Array,
  picture: Picture,
  { size, pixel }: { readonly size: number; readonly pixel: number },
): { readonly worst: number; readonly marked: Uint8Array } {
  const toOther = distances(other, 1, picture);
  const toRim = distances(own, 0, picture);
  const marked = new Uint8Array(own.length);
  let worst = 0;
  for (let i = 0; i < own.length; i++) {
    if (own[i] === 0 || other[i] === 1) continue;
    const off = Math.min(
      Math.max(0, (toOther[i] as number) - 0.5),
      2 * (toRim[i] as number),
    );
    worst = Math.max(worst, off);
    if (off * pixel > size) marked[i] = 1;
  }
  return { worst, marked };
}
