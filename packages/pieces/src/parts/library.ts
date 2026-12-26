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
import { nearestIn, sizeCode, stepsOf, wayCode } from "../codes.ts";
import { type PartFacts, bladeOf, named } from "../placements.ts";
import { type Nested, nestOf } from "./nest.ts";

/** A part in the library. */
export interface PackedPart extends PartFacts {
  /** Its place among all parts. */
  readonly number: number;
  /** How many times its marks are put together, four to one. */
  readonly levels: number;
  /** Its marks are packed this many times smaller than painted, but for the widths of those that stand for others. A use has to say so many times larger marks. */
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
/** Numbers in the head of a part. */
export const HEAD = 12;
/** Numbers in a row of the pictures that the page reads both from. */
const ROW = 8192;

/** What can be said in two or three bits. */
export const FACES = [0, 0.35, 0.5, 0.6, 0.65, 0.7, 0.85, 1] as const;
export const SWAYS = [0, 0.012, 0.04, 0.08] as const;
export const LIFTS = [0, 0.008, 0.025, 0.06] as const;
export const OPENS = [0.25, 0.5, 0.75, 1] as const;
/** A ramp that the use of a part decides. */
export const TINTED = 60;
/** A mark without a way of its own, which stands upright in the picture. Straight down has other codes. */
export const UPRIGHT = 0xffff;

/** The box of a part's painted marks, with a centimeter to spare. */
function boxOf(leaves: readonly Nested[]): {
  readonly low: Vec3;
  readonly size: Vec3;
} {
  const box = new Box();
  for (const { numbers } of leaves) box.holdAll(numbers.subarray(0, 3));
  const [x, y, z] = box.low;
  const [w, h, d] = box.size(0);
  return {
    low: [x - 0.01, y - 0.01, z - 0.01],
    size: [w + 0.02, h + 0.02, d + 0.02],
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
  return {
    radius: Math.max(0.01 / shrink, middleOf(Math.max)),
    blade: Math.max(0.004 / shrink, middleOf(bladeOf)),
  };
}

export function wordsOf(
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

export const rowsFor = (numbers: number): number =>
  Math.max(1, Math.ceil(numbers / ROW)) * ROW;

/** A library that grows. Parts are numbered in the order in which they come. */
export class Growing {
  readonly #parts = new Map<string, PackedPart>();
  readonly #list: PackedPart[] = [];
  readonly #marks: Uint32Array[] = [];
  readonly #heads: number[] = [];
  #first = 0;

  get(id: string): PackedPart | undefined {
    return this.#parts.get(id);
  }

  /** The part with a number. */
  at(number: number): PackedPart {
    const part = this.#list[number];
    if (part === undefined) throw new Error(`There is no part ${number}.`);
    return part;
  }

  /** Packs a part, unless it is there already. */
  add(id: string, painted: ArrayLike<number>): PackedPart {
    const had = this.#parts.get(id);
    if (had !== undefined) return had;
    const { levels, parents, leaves, shrink } = nestOf(painted);
    const marks = [...parents, ...leaves];
    const usual = usualOf(leaves, shrink);
    const { low, size } = boxOf(leaves);
    const words = new Uint32Array(marks.length * WORDS);
    for (const [i, mark] of marks.entries()) {
      if (mark !== undefined) words.set(wordsOf(mark, low, size), i * WORDS);
    }
    this.#marks.push(words);
    this.#heads.push(...low, this.#first, ...size, levels, usual.radius);
    this.#heads.push(leaves.length, hashOf(id) / 2 ** 32, usual.blade);
    this.#first += marks.length;
    const number = named(this.#parts.size);
    const part = { number, levels, shrink, marks: leaves.length, ...usual };
    this.#parts.set(id, part);
    this.#list.push(part);
    return part;
  }

  /** All that is there by now, packed. */
  get library(): Library {
    const marks = new Uint32Array(rowsFor(this.#first * WORDS));
    const heads = new Float32Array(rowsFor(this.#heads.length));
    heads.set(this.#heads);
    let first = 0;
    for (const words of this.#marks) {
      marks.set(words, first);
      first += words.length;
    }
    return { parts: this.#parts, marks, heads };
  }
}

/** Packs some parts, painted marks by name, in the order in which they come. */
export function packLibrary(
  painted: ReadonlyMap<string, ArrayLike<number>>,
): Library {
  const growing = new Growing();
  for (const [id, numbers] of painted) growing.add(id, numbers);
  return growing.library;
}
