// Where stone begins and ends over every cell of a square of land, from the rays that
// go straight up through the middles of the cells.

import { CHUNK } from "@gaia/land";
import type { Stones } from "./stones.ts";

/** Meters along a cell, and cells along a square. */
export const CELL = 0.25;
export const SIDE = CHUNK / CELL;

/** The rays of cell `k` meet stone at the numbers from `first[k]` up to `first[k + 1]`, the lowest first. */
export interface Columns {
  readonly first: Uint32Array;
  readonly heights: Float32Array;
  /** 1 where the stone is seen from above. */
  readonly isTop: Uint8Array;
}

/** How much is done in one slice, in triangles looked at or heights placed: well under a millisecond. */
const SLICE = 4000;

/** Every time a ray meets a stone: over which cell, how high, and from which side. */
class Meetings {
  readonly cells: number[] = [];
  readonly heights: number[] = [];
  readonly tops: number[] = [];
}

type Corner = readonly [u: number, y: number, v: number];

/** Adds where the rays of a square pass through one triangle, whose corners are told in cells. Says how many cells it looked at. */
function pass(into: Meetings, p: Corner, q: Corner, r: Corner): number {
  const range = (axis: 0 | 2): readonly [number, number] => [
    Math.max(0, Math.ceil(Math.min(p[axis], q[axis], r[axis]))),
    Math.min(SIDE - 1, Math.floor(Math.max(p[axis], q[axis], r[axis]))),
  ];
  const [u0, u1] = range(0);
  const [v0, v1] = range(2);
  if (u0 > u1 || v0 > v1) return 0;
  const [qu, qv, ru, rv] = [q[0] - p[0], q[2] - p[2], r[0] - p[0], r[2] - p[2]];
  const area = qv * ru - qu * rv;
  if (Math.abs(area) < 1e-6) return 0;
  for (let v = v0; v <= v1; v++) {
    for (let u = u0; u <= u1; u++) {
      const f = ((v - p[2]) * ru - (u - p[0]) * rv) / area;
      const g = (qv * (u - p[0]) - qu * (v - p[2])) / area;
      if (f < 0 || g < 0 || f + g > 1) continue;
      into.cells.push(v * SIDE + u);
      into.heights.push(p[1] + f * (q[1] - p[1]) + g * (r[1] - p[1]));
      into.tops.push(area > 0 ? 1 : 0);
    }
  }
  return (u1 - u0 + 1) * (v1 - v0 + 1);
}

/** Sorts the meetings by their cells and heights, and rests after each slice. */
function* sorted({ cells, heights, tops }: Meetings): Generator<void, Columns> {
  const first = new Uint32Array(SIDE * SIDE + 1);
  for (const cell of cells) first[cell + 1] = (first[cell + 1] as number) + 1;
  for (let k = 0; k < SIDE * SIDE; k++) {
    first[k + 1] = (first[k + 1] as number) + (first[k] as number);
  }
  const high = new Float32Array(cells.length);
  const isTop = new Uint8Array(cells.length);
  const ends = first.slice(0, SIDE * SIDE);
  yield;
  for (const [n, cell] of cells.entries()) {
    if (n % (4 * SLICE) === 0) yield;
    // It goes in among those of its cell that are already there. There are never more than a few.
    const y = heights[n] as number;
    let k = ends[cell] as number;
    ends[cell] = k + 1;
    for (; k > (first[cell] as number) && (high[k - 1] as number) > y; k--) {
      high[k] = high[k - 1] as number;
      isTop[k] = isTop[k - 1] as number;
    }
    high[k] = y;
    isTop[k] = tops[n] as number;
  }
  return { first, heights: high, isTop };
}

/** Works out the columns of the square (i, j) from the stones in and round it, and rests after each slice. Null is a square without stone. */
export function* columnsFrom(
  around: readonly Stones[],
  i: number,
  j: number,
): Generator<void, Columns | null> {
  const met = new Meetings();
  let done = 0;
  for (const { corners, triangles } of around) {
    const corner = (t: number): Corner => {
      const at = 3 * (triangles[t] as number);
      return [
        ((corners[at] as number) - i * CHUNK) / CELL - 0.5,
        corners[at + 1] as number,
        ((corners[at + 2] as number) - j * CHUNK) / CELL - 0.5,
      ];
    };
    for (let t = 0; t < triangles.length; t += 3) {
      done += 1 + pass(met, corner(t), corner(t + 1), corner(t + 2)) / 4;
      if (done < SLICE) continue;
      done = 0;
      yield;
    }
  }
  if (met.cells.length === 0) return null;
  yield;
  return yield* sorted(met);
}
