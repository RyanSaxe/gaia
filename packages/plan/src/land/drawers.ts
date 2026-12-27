// Things filed by the square of ground they touch, so a point asks only what lies
// near it. All of it is flat numbers, so threads may share it.

import type { Notes } from "./notes.ts";

/** The least and the most x and z that a thing reaches. */
export type Box = readonly [x0: number, z0: number, x1: number, z1: number];

/** The box about a place, `far` meters to each side. */
export const boxAbout = (x: number, z: number, far: number): Box => [
  x - far,
  z - far,
  x + far,
  z + far,
];

export interface Files {
  /** Meters across one drawer. */
  readonly size: number;
  /** The first drawer along x and z, and how many there are along each. */
  readonly corner: readonly [number, number];
  readonly wide: number;
  readonly deep: number;
  /** Where each drawer begins in `things`. The first is empty and stands for all ground outside. */
  readonly starts: Int32Array;
  /** The number of each thing in each drawer, in the order in which they were filed. */
  readonly things: Int32Array;
}

/** Files things numbered from 0 by the boxes they reach. */
export function filed(size: number, boxes: readonly Box[]): Files {
  const at = (v: number): number => Math.floor(v / size);
  let [a0, b0, a1, b1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x0, z0, x1, z1] of boxes) {
    a0 = Math.min(a0, at(x0));
    b0 = Math.min(b0, at(z0));
    a1 = Math.max(a1, at(x1));
    b1 = Math.max(b1, at(z1));
  }
  const wide = boxes.length > 0 ? a1 - a0 + 1 : 0;
  const deep = boxes.length > 0 ? b1 - b0 + 1 : 0;
  const starts = new Int32Array(wide * deep + 2);
  const each = (of: (thing: number, drawer: number) => void): void => {
    for (const [i, [x0, z0, x1, z1]] of boxes.entries()) {
      for (let b = at(z0); b <= at(z1); b++) {
        for (let a = at(x0); a <= at(x1); a++) {
          of(i, (b - b0) * wide + a - a0 + 1);
        }
      }
    }
  };
  each((_, drawer) => {
    starts[drawer + 1] = (starts[drawer + 1] as number) + 1;
  });
  for (let k = 1; k < starts.length; k++) {
    starts[k] = (starts[k] as number) + (starts[k - 1] as number);
  }
  const things = new Int32Array(starts.at(-1) as number);
  const next = starts.slice();
  each((thing, drawer) => {
    const k = next[drawer] as number;
    things[k] = thing;
    next[drawer] = k + 1;
  });
  return { size, corner: [a0, b0], wide, deep, starts, things };
}

/** The drawer in a column and a row, counted from the middle of the land. */
export function drawerIn(
  { corner, wide, deep }: Files,
  column: number,
  row: number,
): number {
  const a = column - corner[0];
  const b = row - corner[1];
  return a < 0 || b < 0 || a >= wide || b >= deep ? 0 : b * wide + a + 1;
}

/** Finds the drawer of a point. What is in it lies in `things` from `starts[drawer]` up to `starts[drawer + 1]`. */
export const drawerOf =
  (files: Files, notes: Notes): ((x: number, z: number) => number) =>
  (x, z) => {
    notes.at(x, z);
    return drawerIn(
      files,
      Math.floor(x / files.size),
      Math.floor(z / files.size),
    );
  };
