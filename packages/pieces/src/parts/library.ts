// The shared parts of a world, for the graphics chip: every mark of every part in
// four words of 32 bits, and for each part a head of twelve numbers.
//
// A mark:
//   0  place 2 x 14 in the box of its part, code 4 (see `Nested`)
//   1  place 16, half its width 8, half its height 8
//   2  the way it faces 16, the way the brush moved 16
//   3  brush shape 4, ramp 6, tone 7, which painted mark it is 6, how far it turns
//      to the eye 3, how far it sways 2, how far it is lifted 2, openness 2
//
// A head: the low corner of its box and its first mark, the box's size and its
// levels, how large its usual mark is, how many painted marks it has, a number of
// its own from 0 to 1, and how thick a usual blade is.

import { TINT, hashOf } from "@gaia/forms";
import type { Vec3 } from "@gaia/numbers";
import { Box } from "../box.ts";
import { sizeCode, stepsOf, wayCode } from "../codes.ts";
import type { PartFacts } from "../placements.ts";
import { type Nest, type Nested, nestOf } from "./nest.ts";

/** A part in the library. */
export interface PackedPart extends PartFacts {
  /** Its place among all parts. */
  readonly number: number;
  /** How many times its marks are put together, four to one. */
  readonly levels: number;
  /** All its marks are this many times smaller than painted, so a use has to say so many times larger ones. */
  readonly shrink: number;
}

export interface Library {
  readonly parts: ReadonlyMap<string, PackedPart>;
  /** Four words a mark, in whole rows of 2048 marks. */
  readonly marks: Uint32Array;
  /** Twelve numbers a part, in whole rows of 8192 numbers. */
  readonly heads: Float32Array;
}

const WORDS = 4;
const HEAD = 12;
/** Numbers in a row of the pictures that the page reads both from. */
const ROW = 8192;

/** What can be said in two or three bits. */
const FACES = [0, 0.35, 0.5, 0.6, 0.65, 0.7, 0.85, 1] as const;
const SWAYS = [0, 0.012, 0.04, 0.08] as const;
const LIFTS = [0, 0.008, 0.025, 0.06] as const;
const OPENS = [0.25, 0.5, 0.75, 1] as const;
/** A ramp that the use of a part decides. */
const TINTED = 60;
/** A mark without a way of its own, which stands upright in the picture. Straight down has other codes. */
const UPRIGHT = 0xffff;

const nearestIn = (steps: readonly number[], v: number): number =>
  steps.reduce(
    (best, step, i) =>
      Math.abs(step - v) < Math.abs((steps[best] as number) - v) ? i : best,
    0,
  );

/** The box of a part's painted marks, with a centimeter to spare. */
function boxOf(leaves: readonly Nested[]): {
  readonly low: Vec3;
  readonly size: Vec3;
} {
  const box = new Box();
  for (const { numbers } of leaves) box.holdAll(numbers.subarray(0, 3));
  const [x, y, z] = box.low;
  const grown = (a: 0 | 1 | 2): number =>
    Math.max(0.02, box.high[a] - box.low[a] + 0.02);
  return {
    low: [x - 0.01, y - 0.01, z - 0.01],
    size: [grown(0), grown(1), grown(2)],
  };
}

/** How large a usual mark is, and how thick a blade of it, as they are packed. */
function usualOf(
  leaves: readonly Nested[],
  shrink: number,
): Pick<PartFacts, "radius" | "blade"> {
  const middleOf = (size: (wide: number, high: number) => number): number =>
    leaves
      .map(({ numbers: n }) => size(n[3] as number, n[7] as number))
      .toSorted((a, b) => a - b)[Math.trunc(leaves.length / 2)] as number;
  // A brush of grass paints several blades at once.
  const blade = middleOf((wide, high) => 0.25 * Math.min(wide, high));
  return {
    radius: Math.max(0.01 / shrink, middleOf(Math.max)),
    blade: Math.max(0.004 / shrink, blade),
  };
}

function wordsOf(
  { numbers, from, code }: Nested,
  low: Vec3,
  size: Vec3,
): readonly number[] {
  const of = (k: number): number => numbers[k] as number;
  const along = (a: 0 | 1 | 2, most: number): number =>
    stepsOf((of(a) - low[a]) / size[a], most);
  const half = (k: 3 | 7): number => Math.max(1, sizeCode(of(k)));
  const [x, y, z] = [of(8), of(9), of(10)];
  const way = wayCode([x, y, z]);
  const isUpright = x * x + y * y + z * z < 0.01;
  const moved = way === UPRIGHT ? 0 : way;
  const row = of(13) === TINT ? TINTED : of(13);
  return [
    along(0, 16_383) | (along(1, 16_383) << 14) | (code << 28),
    along(2, 65_535) | (half(3) << 16) | (half(7) << 24),
    wayCode([of(4), of(5), of(6)]) | ((isUpright ? UPRIGHT : moved) << 16),
    (of(12) & 15) |
      (row << 4) |
      (stepsOf((of(14) + 0.64) / 1.28, 127) << 10) |
      (from << 17) |
      (nearestIn(FACES, of(16)) << 23) |
      (nearestIn(SWAYS, of(11)) << 26) |
      (nearestIn(LIFTS, of(17)) << 28) |
      (nearestIn(OPENS, of(15)) << 30),
  ];
}

const rowsFor = (numbers: number): number =>
  Math.max(1, Math.ceil(numbers / ROW)) * ROW;

/** Packs the parts of a world, painted marks by name, in the order in which they come. */
export function packLibrary(
  painted: ReadonlyMap<string, readonly number[]>,
): Library {
  const nests = [...painted].map(([id, numbers]): readonly [string, Nest] => [
    id,
    nestOf(numbers),
  ]);
  const count = nests.reduce((n, [, { marks }]) => n + marks.length, 0);
  const words = new Uint32Array(rowsFor(count * WORDS));
  const heads = new Float32Array(rowsFor(nests.length * HEAD));
  const parts = new Map<string, PackedPart>();
  let first = 0;
  for (const [number, [id, { levels, marks, shrink }]] of nests.entries()) {
    const leaves = marks.slice((4 ** levels - 1) / 3) as Nested[];
    const usual = usualOf(leaves, shrink);
    const { low, size } = boxOf(leaves);
    for (const [i, mark] of marks.entries()) {
      if (mark !== undefined) {
        words.set(wordsOf(mark, low, size), (first + i) * WORDS);
      }
    }
    const head = [...low, first, ...size, levels, usual.radius];
    head.push(leaves.length, hashOf(id) / 2 ** 32, usual.blade);
    heads.set(head, number * HEAD);
    parts.set(id, { number, levels, shrink, marks: leaves.length, ...usual });
    first += marks.length;
  }
  return { parts, marks: words, heads };
}
