// What is wrong with the pictures of a walk. They are only ever compared with each
// other, never with stored ones, because every graphics chip paints a little otherwise.
// A picture comes as the mean colors of its squares (`Squares`).

import type { Squares } from "../../app/renderer/painted/checks.ts";

/** A small step hardly changes a picture. A square that changes by this much of 255 within less than a millimeter has jumped. Flowers that vanish 30 m away make 9. Marks that change from points to squares make up to 7 today, which is why this isn't lower. */
export const JUMP = 8;
/** The same for what is there or gone in one picture only. Fine leaves make up to 3 as they pass, and a small bush makes 8. */
export const FLICKER = 7;
/** So much more than its neighbors in time a square may always change, as where an edge passes through it. */
const SWAY = 1.5;
/** The same place seen twice may differ by this in a square, because light and shadow keep a little of what was before. */
export const SAME = 2;
/** A square darker than this is black. By day no paint is. */
const BLACK = 6;

export interface Spot {
  /** Of the picture, or of the step that leads to the next one. */
  readonly at: number;
  readonly column: number;
  readonly row: number;
  /** Of 255. */
  readonly by: number;
}

/** How much each square differs between two pictures, as the mean of its three colors. */
function changeOf(a: Squares, b: Squares): Float64Array {
  const change = new Float64Array(a.columns * a.rows);
  a.colors.forEach((color, i) => {
    const square = Math.floor(i / 3);
    const by = Math.abs(color - (b.colors[i] as number)) / 3;
    change[square] = (change[square] as number) + by;
  });
  return change;
}

/** The most that a square or one of its eight neighbors has. */
function mostRound(
  change: Float64Array,
  { columns, rows }: Squares,
): Float64Array {
  return change.map((_, i) => {
    const [column, row] = [i % columns, Math.floor(i / columns)];
    let most = 0;
    for (let y = Math.max(0, row - 1); y <= Math.min(rows - 1, row + 1); y++) {
      const from = y * columns;
      const near = change.subarray(
        from + Math.max(0, column - 1),
        from + Math.min(columns, column + 2),
      );
      most = Math.max(most, ...near);
    }
    return most;
  });
}

/** The largest change of a square that has neighbors on all sides. At the edge of the picture something comes in or goes with every step. */
const largestIn = (
  change: Float64Array,
  { columns, rows }: Squares,
  at: number,
): Spot => {
  const inner = change.map((by, i) => {
    const [column, row] = [i % columns, Math.floor(i / columns)];
    const isAtEdge =
      column === 0 || row === 0 || column === columns - 1 || row === rows - 1;
    return isAtEdge ? 0 : by;
  });
  const by = Math.max(...inner);
  const i = inner.indexOf(by);
  return { at, column: i % columns, row: Math.floor(i / columns), by };
};

/** What one change has beyond so many times another, each square against the other's neighborhood. */
const beyond = (
  change: Float64Array,
  others: readonly Float64Array[],
): Float64Array =>
  change.map((by, i) =>
    Math.max(0, by - SWAY * Math.max(...others.map((o) => o[i] as number))),
  );

/** The square that stands out most in each step but the first and the last: from the steps beside it, as something does that vanishes or comes at once. */
export function jumps(pictures: readonly Squares[]): readonly Spot[] {
  const [first] = pictures;
  if (first === undefined) return [];
  const changes = pictures
    .slice(1)
    .map((picture, i) => changeOf(pictures[i] as Squares, picture));
  const round = changes.map((change) => mostRound(change, first));
  return changes.slice(1, -1).map((change, i) => {
    const beside = [round[i], round[i + 2]] as Float64Array[];
    return largestIn(beyond(change, beside), first, i + 1);
  });
}

/** The square of each picture but the first and the last that differs most from both beside it, while those are alike: something flickers there. */
export function flickers(pictures: readonly Squares[]): readonly Spot[] {
  return pictures.slice(1, -1).map((picture, i) => {
    const [before, after] = [pictures[i], pictures[i + 2]] as [
      Squares,
      Squares,
    ];
    const from = changeOf(before, picture);
    const to = changeOf(picture, after);
    const both = from.map((by, k) => Math.min(by, to[k] as number));
    const beside = mostRound(changeOf(before, after), picture);
    return largestIn(beyond(both, [beside]), picture, i + 1);
  });
}

/** How much one square differs between two pictures. */
export const changeAt = (
  a: Squares,
  b: Squares,
  { column, row }: Spot,
): number => changeOf(a, b)[row * a.columns + column] as number;

/** Where two pictures of one place differ most. */
export const difference = (a: Squares, b: Squares): Spot =>
  largestIn(changeOf(a, b), a, 0);

const luminances = ({ colors }: Squares): number[] =>
  Array.from({ length: colors.length / 3 }, (_, i) => {
    const [red, green, blue] = colors.slice(i * 3, i * 3 + 3) as [
      number,
      number,
      number,
    ];
    return 0.3 * red + 0.59 * green + 0.11 * blue;
  });

const meanOf = (of: readonly number[]): number =>
  of.reduce((sum, v) => sum + v, 0) / of.length;

export interface Tones {
  /** The mean of the picture, of 255. */
  readonly light: number;
  /** How far its squares lie from that mean, on average. An empty picture has next to nothing. */
  readonly spread: number;
  /** The share of its squares that are black. */
  readonly black: number;
}

export function tonesOf(picture: Squares): Tones {
  const all = luminances(picture);
  const light = meanOf(all);
  return {
    light,
    spread: meanOf(all.map((v) => Math.abs(v - light))),
    black: all.filter((v) => v < BLACK).length / all.length,
  };
}
