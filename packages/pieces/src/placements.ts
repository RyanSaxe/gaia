// Uses of shared parts in 24 bytes each, six words of 32 bits.
//
//   0  place 2 x 16, in the box of all of them
//   1  place 16, number of the part 16
//   2  turn 4 x 8
//   3  size 8, size of its marks 8, tone 8, how full it is 8
//   4  the way it takes the sun 16, how far its marks keep their own 4, sag 8, 4 free
//   5  ramp 6, second ramp 6, share of that 8, how thick its twig is 8, 4 free
//
// One that brings colors of its own, as in a cell of the land, has the share of its
// second palette in the free bits of word 4, and in word 5 instead of the twig: first
// palette 4, second 4, a bit that says so 1, how thick its twig is 3.

import {
  type Bag,
  PER_MARK,
  type Place,
  type Placed,
  rankOf,
} from "@gaia/forms";
import { type Vec3, clamp } from "@gaia/numbers";
import type { Blend } from "./countries.ts";
import { type Ball, ballOf } from "./skins.ts";
import { Box } from "./box.ts";
import { nearestIn, sizeCode, toByte, toSigned, wayCode } from "./codes.ts";
import { listIn } from "./lists.ts";
import { levelsOf } from "./parts/nest.ts";

/** What the packer has to know of a part, painted or packed. */
export interface PartFacts {
  /** How many marks it has when it is full. */
  readonly marks: number;
  /** How large its usual mark is, and how thick a blade of it. */
  readonly radius: number;
  readonly blade: number;
  /** How often its marks are put together, if that doesn't follow from how many there are. */
  readonly levels?: number;
  /** So many times smaller its marks are packed. A use says as many times larger ones. */
  readonly shrink?: number;
}

/** A use of a part, as it is packed. */
export interface Use extends Placed {
  /** The colors it takes, where they are not those of whatever it belongs to. */
  readonly colors?: Blend;
}

/** A run of placements that one draw takes. */
export interface Run {
  readonly bag: Bag;
  readonly start: number;
  readonly count: number;
  readonly ball: Ball;
  /** How many times its marks are put together, four to one, until one is left, how many a placement shows at most, and how large and how thick they are. */
  readonly levels: number;
  readonly most: number;
  readonly radius: number;
  readonly blade: number;
  /** The largest mark that stands for a whole part. */
  readonly coarse: number;
}

export interface Placements {
  readonly count: number;
  /** Whole rows of 256 placements. */
  readonly words: Uint32Array;
  readonly low: Vec3;
  readonly size: Vec3;
  readonly runs: readonly Run[];
  /** The names of the parts, which word 1 counts. */
  readonly parts: readonly string[];
}

export const WORDS = 6;
const ROW = 256;
/** The most a part may hang, in meters at a meter from its middle. */
const SAG = 12;

const nearest = (v: number, most: number): number => stepped(v, 0, most);
const stepped = (v: number, low: number, high: number): number =>
  clamp(Math.round(v), low, high);

/** Sizes of parts are told in so many steps to a doubling, from a centimeter. */
export const PART_STEPS = 20;
const partCode = (size: number): number =>
  toByte(PART_STEPS * Math.log2(Math.max(size, 1e-6) / 0.01));
export const partSize = (code: number): number =>
  0.01 * 2 ** (code / PART_STEPS);

/** Makes sure that a use of a part has room for the part's number. */
export function named(number: number): number {
  if (number > 0xffff) throw new Error("There are too many parts to number.");
  return number;
}

function turnWord(turn: Place["turn"]): number {
  const q =
    typeof turn === "number"
      ? [0, Math.sin(turn * 0.5), 0, Math.cos(turn * 0.5)]
      : turn.map((v) => v / (Math.hypot(...turn) || 1));
  return q.reduce((word, v, i) => word | ((toSigned(v) & 255) << (i * 8)), 0);
}

/** How many of a part's marks show when it is so full. */
export function showing(marks: number, full: number): number {
  const share = toByte(full * 255) / 255;
  if (share >= 0.999) return marks;
  let count = 0;
  for (let i = 0; i < marks; i++) {
    if (rankOf(i) < share) count++;
  }
  return count;
}

/** How thick the blades of a mark are. A brush of grass paints several at once. */
export const bladeOf = (wide: number, high: number): number =>
  0.25 * Math.min(wide, high);

/** What a painted part tells of itself. */
export function factsOf(numbers: ArrayLike<number>): PartFacts {
  const marks = numbers.length / PER_MARK;
  const blades: number[] = [];
  let sum = 0;
  for (let s = 0; s < numbers.length; s += PER_MARK) {
    const wide = Math.abs(numbers[s + 3] as number);
    const high = Math.abs(numbers[s + 7] as number);
    sum += Math.max(wide, high);
    blades.push(bladeOf(wide, high));
  }
  blades.sort((a, b) => a - b);
  return {
    marks,
    radius: Math.max(0.01, sum / marks),
    blade: Math.max(0.004, blades[Math.trunc(blades.length * 0.5)] || 0.02),
  };
}

/** How placements are put together into runs. */
export type Gathering =
  /** Things: by how many marks show, how large those are, and how high they lie. */
  | "thing"
  /** What covers the ground: by how many show, and how thick its blades are. */
  | "cover"
  /** From afar: only by how large the marks are. */
  | "far"
  /** By what somebody else says of them, in the order in which they come. */
  | ((use: Use) => string);

/** One use and what is known of its part. */
interface Known {
  readonly at: Use;
  readonly part: number;
  readonly facts: PartFacts;
  readonly mark: number;
}

const band = (v: number, small: number, large: number): 0 | 1 | 2 => {
  if (v <= small) return 0;
  return v <= large ? 1 : 2;
};

/** Groups by a number, from the least group to the largest. */
function groupsBy(
  uses: readonly Known[],
  of: (use: Known) => number,
): Known[][] {
  const groups = new Map<number, Known[]>();
  for (const use of uses) listIn(groups, of(use)).push(use);
  return [...groups].toSorted(([a], [b]) => a - b).map(([, group]) => group);
}

/** Cuts a large group of a high thing into its lower and its upper half. */
function halved(uses: readonly Known[]): readonly (readonly Known[])[] {
  if (uses.length <= 350) return [uses];
  const height = ({ at }: Known): number => at.p[1];
  const heights = uses.map(height);
  const [low, high] = [
    heights.reduce((a, b) => Math.min(a, b)),
    heights.reduce((a, b) => Math.max(a, b)),
  ];
  if (high - low <= 14) return [uses];
  const sorted = uses.toSorted((a, b) => height(a) - height(b));
  const half = sorted.length >> 1;
  return [sorted.slice(0, half), sorted.slice(half)];
}

function gathered(
  uses: readonly Known[],
  how: Gathering,
): readonly (readonly Known[])[] {
  const size = ({ facts, mark }: Known): number =>
    band(facts.radius * mark, 0.09, 0.16);
  if (how === "far") return groupsBy(uses, size);
  if (typeof how === "function") {
    const groups = new Map<string, Known[]>();
    for (const use of uses) listIn(groups, how(use.at)).push(use);
    return [...groups.values()];
  }
  const shown = ({ at, facts }: Known): number =>
    showing(facts.marks, at.full ?? 1);
  const seen = uses.filter((use) => shown(use) > 0);
  const many = (use: Known): number => (shown(use) <= 16 ? 0 : 1);
  if (how === "cover") {
    const thick = ({ facts, mark }: Known): number =>
      band(facts.blade * mark, 0.022, 0.045);
    return groupsBy(seen, (use) => many(use) + thick(use) * 2);
  }
  return groupsBy(seen, (use) => many(use) + size(use) * 2).flatMap(halved);
}

function runOf(uses: readonly Known[], bag: Bag, start: number): Run {
  const box = new Box();
  let [levels, most, radius, blade, size] = [0, 1, 0.02, 0.005, 0.2];
  for (const { at, facts, mark } of uses) {
    box.hold(...at.p, at.size);
    size = Math.max(size, at.size);
    levels = Math.max(levels, facts.levels ?? levelsOf(facts.marks));
    most = Math.max(most, showing(facts.marks, at.full ?? 1));
    radius = Math.max(radius, facts.radius * mark);
    blade = Math.max(blade, facts.blade * mark);
  }
  return {
    bag,
    start,
    count: uses.length,
    ball: ballOf(box, 0.5),
    levels,
    most,
    radius,
    blade,
    coarse: Math.max(radius, size * 0.65),
  };
}

/** The way a placement takes the sun, and how far its marks keep their own. */
const sunWord = ({ light, own = 1 }: Placed): number =>
  light === undefined
    ? wayCode([0, 1, 0]) | (15 << 16)
    : wayCode(light) | (nearest(clamp(own) * 15, 15) << 16);

/** Its ramp, its second one, and the share of marks that have turned to that. */
function rampWord({ row = 0, into, share = 0 }: Placed): number {
  const ramp = nearest(row, 63);
  if (into === undefined) return ramp | (ramp << 6);
  return ramp | (nearest(into, 63) << 6) | (toByte(clamp(share) * 255) << 12);
}

/** How thick a twig can be told beside colors, in meters. */
export const STEMS = [0, 0.03, 0.05, 0.08, 0.12, 0.18, 0.28, 0.45] as const;

/** The last bits of words 4 and 5: colors of its own, and how thick its twig is. */
function endsOf({ colors, stem = 0 }: Use): readonly [number, number] {
  if (colors === undefined) return [0, sizeCode(Math.max(0, stem)) << 20];
  const [first, second, share] = colors;
  const thick = stem > 0 ? Math.max(1, nearestIn(STEMS, stem)) : 0;
  return [
    nearest(share * 15, 15),
    (nearest(first, 15) << 20) |
      (nearest(second, 15) << 24) |
      (1 << 28) |
      (thick << 29),
  ];
}

/** The six words of a placement. */
function wordsOf(
  { at, part, mark, facts }: Known,
  low: Vec3,
  size: Vec3,
): readonly number[] {
  const { p, tone = 0, full = 1, sag = 0 } = at;
  const along = (a: 0 | 1 | 2): number =>
    nearest(((p[a] - low[a]) / size[a]) * 65_535, 65_535);
  const [share, ends] = endsOf(at);
  const hangs = Math.sqrt(clamp(sag, 0, SAG) / SAG);
  return [
    along(0) | (along(1) << 16),
    along(2) | (part << 16),
    turnWord(at.turn),
    partCode(at.size) |
      (partCode(mark * (facts.shrink ?? 1)) << 8) |
      (nearest(((tone + 0.64) / 1.28) * 255, 255) << 16) |
      (toByte(full * 255) << 24),
    sunWord(at) | (toByte(hangs * 255) << 20) | (share << 28),
    rampWord(at) | ends,
  ];
}

/** Spreads ten bits so that two more fit between each pair. */
function spread(v: number): number {
  let x = v;
  x = (x | (x << 16)) & 0x030000ff;
  x = (x | (x << 8)) & 0x0300f00f;
  x = (x | (x << 4)) & 0x030c30c3;
  return (x | (x << 2)) & 0x09249249;
}

/** Sorts the placements of a run so that neighbors in space lie next to each other. */
function sortByPlace(
  words: Uint32Array,
  { start, count }: Run,
  size: Vec3,
): void {
  const whole = Math.max(...size, 1e-6);
  const [kx, ky, kz] = size.map((v) => (1023 * v) / whole / 65_535) as [
    number,
    number,
    number,
  ];
  const word = (i: number, k: number): number =>
    words[(start + i) * WORDS + k] as number;
  const keys = Float64Array.from({ length: count }, (_, i) => {
    const [xy, z] = [word(i, 0), word(i, 1) & 65_535];
    const key =
      spread((xy & 65_535) * kx) |
      (spread((xy >>> 16) * ky) << 1) |
      (spread(z * kz) << 2);
    return key * 1_048_576 + i;
  }).toSorted();
  const from = start * WORDS;
  const was = words.slice(from, from + count * WORDS);
  for (const [i, key] of keys.entries()) {
    const old = (key - Math.floor(key / 1_048_576) * 1_048_576) * WORDS;
    words.set(was.subarray(old, old + WORDS), from + i * WORDS);
  }
}

/** Packs uses of parts. `factsFor` tells of the part that is used. Parts are numbered as they come, unless `known` numbers them all. */
export function packPlacements(
  placed: readonly Use[],
  factsFor: (at: Use) => PartFacts,
  how: Gathering,
  known?: ReadonlyMap<string, number>,
): Placements | undefined {
  const shown = placed.filter(({ full = 1 }) => full > 0.0001);
  if (shown.length === 0) return undefined;
  const box = new Box();
  for (const { p } of shown) box.hold(...p);
  const low = box.low.map((v) => v - 0.05) as unknown as Vec3;
  const size = box.high.map((v, a) =>
    Math.max(0.1, v - (box.low[a] as number) + 0.1),
  ) as unknown as Vec3;
  const numbers = new Map(known);
  const knownOf = (at: Use): Known => {
    const part = named(numbers.get(at.id) ?? numbers.size);
    numbers.set(at.id, part);
    return { at, part, facts: factsFor(at), mark: at.mark ?? at.size };
  };
  const bags = new Map<Bag, Use[]>();
  for (const at of shown) listIn(bags, at.bag).push(at);
  const ordered: Known[] = [];
  const runs: Run[] = [];
  for (const [bag, list] of bags) {
    for (const uses of gathered(list.map(knownOf), how)) {
      runs.push(runOf(uses, bag, ordered.length));
      ordered.push(...uses);
    }
  }
  const rows = Math.max(1, Math.ceil(ordered.length / ROW));
  const words = new Uint32Array(rows * ROW * WORDS);
  for (const [i, use] of ordered.entries()) {
    words.set(wordsOf(use, low, size), i * WORDS);
  }
  for (const run of runs) sortByPlace(words, run, size);
  return {
    count: ordered.length,
    words,
    low,
    size,
    runs,
    parts: [...numbers.keys()],
  };
}
