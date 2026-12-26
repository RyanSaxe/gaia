// Clumps: up to 64 marks that stand together, with fewer and larger ones over
// them, four to one, as the marks of a shared part have (parts/nest.ts). So the
// page draws a clump as it draws a part.

import { type Bag, PER_MARK } from "@gaia/forms";
import type { Vec3 } from "@gaia/numbers";
import { Box } from "../box.ts";
import type { Blend } from "../countries.ts";
import { listIn } from "../lists.ts";
import { DEEP, levelsOf } from "../parts/nest.ts";
import { type Company, count } from "./marks.ts";
import { allOf, apart, groupsOf, halves } from "./halves.ts";
import {
  type Few,
  type Joining,
  type Marks,
  type Sort,
  joiningOf,
  largestOf,
  parentOf,
} from "./parents.ts";

/** How many marks a clump has at most. */
const MOST = 4 ** DEEP;

/** The marks of a clump, coarsest level first. A mark's four children lie in a row. */
export interface Nested {
  readonly levels: number;
  /** How many marks the finest level has, and how many lie above it. */
  readonly leaves: number;
  readonly coarse: number;
  readonly marks: Marks;
  /** Which mark of the level above stands for each one of the finest. */
  readonly parents: Uint8Array;
  /** Places above the finest where no mark is. */
  readonly empty: Uint8Array;
  /** The number by which the page tells each mark when to give way, if it isn't its place. */
  readonly turns?: readonly number[];
  /** Where each mark of the finest stood before finer ones were left out. */
  readonly kept?: readonly number[];
}

/** A clump and the box its marks lie in. */
export interface Clump {
  readonly nested: Nested;
  readonly low: Vec3;
  readonly box: Vec3;
  readonly middle: Vec3;
  readonly size: number;
  /** The size by which it chooses its level: that of its finest marks. */
  readonly typical: number;
  readonly least: number;
  readonly largest: number;
  readonly hash: number;
}

/** Where a clump stands: its bag and its colors. */
interface Rooted {
  readonly bag: Bag;
  readonly colors?: Blend | undefined;
  readonly clump: Clump;
}

export interface Clumps {
  readonly sort: Sort;
  readonly list: readonly Rooted[];
}

const above = (levels: number): number => (4 ** levels - 1) / 3;

/** Shares marks out to so many places, halving them again and again. */
function shared(by: Marks, few: Few, places: number, flat: number): Few[] {
  if (places === 1) return [few];
  const [a, b] =
    few.length > 1 ? halves(by, few, flat) : [few, few.subarray(0, 0)];
  return [
    ...shared(by, a, places / 2, flat),
    ...shared(by, b, places / 2, flat),
  ];
}

interface Made {
  readonly nested: Nested;
  /** The place of each mark of the finest level among all that level could have. */
  readonly slots: readonly number[];
  /** The share of the marks above that stand for strewn ones. */
  readonly strewn: number;
}

/** Puts marks over some others. They are parted by where `by` says they stand, and lie in the order of their places afterward. */
function nestOf(d: Marks, few: Few, how: Joining, by = d): Made {
  const levels = levelsOf(few.length);
  const places = 4 ** levels;
  const groups = shared(by, few, places, how.flat);
  const coarse = above(levels);
  const marks = new Float32Array((coarse + few.length) * PER_MARK);
  const parents = new Uint8Array(coarse + few.length);
  const empty = new Uint8Array(coarse);
  const slots = groups.flatMap((group, place) =>
    Array.from(group, () => place),
  );
  const starts = [0];
  for (const group of groups) {
    starts.push((starts.at(-1) as number) + group.length);
  }
  for (const [k, i] of few.entries()) {
    const own = d.subarray(i * PER_MARK, (i + 1) * PER_MARK);
    marks.set(own, (coarse + k) * PER_MARK);
    parents[coarse + k] = (slots[k] as number) >> 2;
  }
  let [strewn, made] = [0, 0];
  for (let level = 0; level < levels; level++) {
    const each = places / 4 ** level;
    for (let k = 0; k < 4 ** level; k++) {
      const place = above(level) + k;
      const own = few.subarray(starts[k * each], starts[(k + 1) * each]);
      if (own.length === 0) {
        empty[place] = 1;
        continue;
      }
      const isClose = parentOf(d, own, how, marks, place * PER_MARK);
      made++;
      if (!isClose) strewn++;
      if (how.joins(isClose)) continue;
      largestOf(d, own, how.isWhole, marks, place * PER_MARK);
    }
  }
  return {
    nested: { levels, leaves: few.length, coarse, marks, parents, empty },
    slots,
    strewn: strewn / Math.max(1, made),
  };
}

const golden = (i: number): number => (i * 0.6180339887) % 1;

function boxed(
  nested: Nested,
  about: Pick<Clump, "typical" | "least" | "largest" | "hash">,
): Clump {
  const { marks, coarse, empty } = nested;
  const box = new Box();
  for (let k = 0; k < marks.length / PER_MARK; k++) {
    if (k < coarse && empty[k] === 1) continue;
    const o = k * PER_MARK;
    box.holdAll(marks.subarray(o, o + 3));
  }
  const { low, high } = box;
  const [x, y, z] = low.map(
    (v, a) => (v + (high[a] as number)) / 2,
  ) as unknown as Vec3;
  const [w, h, d] = box.size(-Infinity);
  return {
    nested,
    middle: [x, y, z],
    low: [low[0] - x - 0.01, low[1] - y - 0.01, low[2] - z - 0.01],
    box: [
      Math.max(0.02, w + 0.02),
      Math.max(0.02, h + 0.02),
      Math.max(0.02, d + 0.02),
    ],
    size: Math.max(0.1, Math.hypot(w, h, d) / 2 + about.largest),
    ...about,
  };
}

/** Turns marks that lie close, and together are no larger than one for afar, into one. */
class Blunting {
  readonly #d: Marks;
  readonly #how: Joining;
  readonly #out: Marks[] = [];
  readonly #one = new Float32Array(PER_MARK);

  constructor(d: Marks, how: Joining) {
    this.#d = d;
    this.#how = how;
  }

  #isSlim(few: Few): boolean {
    const box = new Box();
    for (const i of few) {
      const o = i * PER_MARK;
      box.hold(this.#d[o] as number, 0, this.#d[o + 2] as number);
    }
    const [wide, , deep] = box.size(0);
    return Math.max(wide, deep) <= 1.5 * this.#how.mark;
  }

  /** Whether marks are small enough for one. Where stems count they must also lie so close that they are one stem, and may then be four times as much, for a stem is tall. */
  #isSmall(few: Few, isSlim: boolean): boolean {
    const { flat, mark } = this.#how;
    let area = 0;
    for (const i of few) {
      const o = i * PER_MARK;
      area += (this.#d[o + 3] as number) * (this.#d[o + 7] as number);
    }
    if (flat >= 1) return area <= mark * mark;
    return isSlim && area <= 4 * mark * mark;
  }

  #go(few: Few): void {
    const first = (few[0] as number) * PER_MARK;
    if (few.length === 1) {
      this.#out.push(this.#d.slice(first, first + PER_MARK));
      return;
    }
    const { flat, mark } = this.#how;
    const isSlim = this.#isSlim(few);
    const how = { mark, isWhole: false };
    if (this.#isSmall(few, isSlim) && parentOf(this.#d, few, how, this.#one)) {
      this.#out.push(this.#one.slice());
      return;
    }
    // A slim stem that is too heavy for one mark is cut across.
    const isBed = flat < 1 && !isSlim;
    const parts = isBed
      ? apart(this.#d, few)
      : halves(this.#d, few, flat < 1 ? 9 : flat);
    for (const part of parts) this.#go(part);
  }

  done(): Marks {
    if (this.#d.length > 0) this.#go(allOf(this.#d.length / PER_MARK));
    const all = new Float32Array(this.#out.length * PER_MARK);
    for (const [i, own] of this.#out.entries()) all.set(own, i * PER_MARK);
    return all;
  }
}

const middleOf = (sorted: readonly number[]): number =>
  sorted[sorted.length >> 1] ?? 0;
const sorted = (numbers: readonly number[]): number[] =>
  numbers.toSorted((a, b) => a - b);

/** How far neighbors lie apart: the middle value of how far four of them, which would become one, lie from their middle. */
function gapOf(d: Marks, few: Few, slots: readonly number[]): number {
  const fours = new Map<number, number[]>();
  for (const [k, i] of few.entries()) {
    listIn(fours, (slots[k] as number) >> 2).push(i * PER_MARK);
  }
  const gaps = [...fours.values()]
    .filter((four) => four.length > 1)
    .map((four) => {
      const middle = [0, 1, 2].map(
        (a) =>
          four.reduce((sum, o) => sum + (d[o + a] as number), 0) / four.length,
      );
      const off = (o: number, a: number): number =>
        (d[o + a] as number) - (middle[a] as number);
      return Math.max(
        ...four.map((o) => Math.hypot(off(o, 0), off(o, 1), off(o, 2))),
      );
    });
  return middleOf(sorted(gaps));
}

/** The size by which the clumps of the rest begin to join at the earliest, a little beyond where they take over from their own parts. Flowers on a roof would be white spots, joined as early. */
const REST = 0.17;

/** The size by which a clump chooses its level. */
function typicalOf(
  {
    sort,
    bag,
    id,
  }: {
    readonly sort: Sort;
    readonly bag: Bag;
    readonly id: number;
  },
  half: number,
  { flat }: Joining,
  strewn: number,
  gap: () => number,
): number {
  // Stems stay four times as far, for joined with the next they are no stems any more. So do strewn marks, of which most would be gone, and single stones.
  if (sort === "crown") {
    return half * (bag === "leaves" || strewn > 0.5 ? 3 : 1);
  }
  const stays = flat < 1 || bag === "solids" || strewn > 0.2;
  const own = half * (stays ? 4 : 1);
  if (sort === "bed") return own;
  // Nothing joins where these take over, so they show the marks their parts did, and then one clump after the other does, so that no front changes at once.
  const isBloom = bag === "bloom";
  const later = 1 + 0.25 * ((id * 0.7548776662) % 1);
  const least = REST * (isBloom ? 3 : 1) * later;
  // Of flowers that stand apart three of four would vanish, so they stay until nobody sees the gaps.
  return Math.max(own, least, isBloom ? gap() : 0);
}

/** Cuts the marks of one thing, or of all that stands in a cell, into clumps. `mark` is half the size of the finest that are to be left. */
export function clumpsOf(
  companies: readonly Company[],
  mark: number,
  sort: Sort,
): Clumps {
  const list: Rooted[] = [];
  for (const { bag, colors, marks } of companies) {
    const how = joiningOf(sort, bag, mark);
    // Slim plants in a row would become one flat streak.
    const d = sort === "rest" ? marks : new Blunting(marks, how).done();
    const all = allOf(count({ marks: d }));
    for (const few of groupsOf(d, all, how.flat, MOST)) {
      const { nested, slots, strewn } = nestOf(d, few, how);
      const sizes = sorted(
        Array.from(few, (i) => {
          const o = i * PER_MARK;
          return Math.max(d[o + 3] as number, d[o + 7] as number);
        }),
      );
      const id = list.length;
      const gap = (): number => gapOf(d, few, slots);
      const clump = boxed(nested, {
        typical: typicalOf(
          { sort, bag, id },
          middleOf(sizes),
          how,
          strewn,
          gap,
        ),
        least: sizes[0] as number,
        largest: sizes.at(-1) as number,
        hash: golden(id),
      });
      list.push({ bag, colors, clump });
    }
  }
  return { sort, list };
}

/** The same clump without its finest levels. */
function without(nested: Nested, finest: number): Nested {
  if (finest === 0) return nested;
  const levels = nested.levels - finest;
  const coarse = above(levels);
  const kept = [...Array(4 ** levels).keys()]
    .map((k) => coarse + k)
    .filter((k) => nested.empty[k] === 0);
  const marks = new Float32Array((coarse + kept.length) * PER_MARK);
  const parents = new Uint8Array(coarse + kept.length);
  marks.set(nested.marks.subarray(0, coarse * PER_MARK));
  for (const [i, k] of kept.entries()) {
    const own = nested.marks.subarray(k * PER_MARK, (k + 1) * PER_MARK);
    marks.set(own, (coarse + i) * PER_MARK);
    parents[coarse + i] = (k - coarse) >> 2;
  }
  const empty = nested.empty.subarray(0, coarse);
  return { levels, leaves: kept.length, coarse, marks, parents, empty, kept };
}

/** Meters that clumps which face apart count as further apart. A crown has a light side and a dark one, so what faces another way is joined last. */
const ASIDE = 3;

/** The number of a mark that gives way when one with `seed` does, in a clump with `hash`. */
function turnAt(seed: number, hash: number): number {
  let [best, least] = [0, 1];
  for (let k = 0; k < MOST; k++) {
    const d = Math.abs(((k * 0.6180339887 + hash) % 1) - seed);
    const off = Math.min(d, 1 - d);
    if (off >= least) continue;
    least = off;
    best = k;
  }
  return best;
}

/** A clump without its finest levels, and the whole one. */
interface Cut {
  readonly rooted: Rooted;
  readonly nested: Nested;
}

/** Marks put together from several clumps. */
class Stack {
  readonly #levels: number;
  readonly #coarse: number;
  readonly #marks: Marks;
  readonly #parents: Uint8Array;
  readonly #empty: Uint8Array;
  readonly #turns: number[];
  readonly #hash: number;
  #end: number;

  constructor(levels: number, leaves: number, hash: number) {
    this.#levels = levels;
    this.#hash = hash;
    this.#coarse = above(levels);
    this.#end = this.#coarse;
    const all = this.#coarse + leaves;
    this.#marks = new Float32Array(all * PER_MARK);
    this.#parents = new Uint8Array(all);
    this.#empty = new Uint8Array(this.#coarse).fill(1);
    this.#turns = Array.from({ length: all }, () => 0);
  }

  #put(place: number, from: Nested, k: number, turn: number): void {
    const own = from.marks.subarray(k * PER_MARK, (k + 1) * PER_MARK);
    this.#marks.set(own, place * PER_MARK);
    this.#turns[place] = turn;
    if (place < this.#coarse) this.#empty[place] = 0;
  }

  /** The marks on top, but for the finest, which are the coarsest of the clumps below. */
  crown(top: Nested): void {
    for (let k = 0; k < top.coarse; k++) {
      if (top.empty[k] === 0) this.#put(k, top, k, k & 63);
    }
  }

  /** A clump under the mark at `slot` of level `from`. */
  root({ nested: own, rooted }: Cut, slot: number, from: number): void {
    const turnOf = (k: number): number => {
      const seed = ((k & 63) * 0.6180339887 + rooted.clump.hash) % 1;
      return turnAt(seed, this.#hash);
    };
    const { levels } = own;
    for (let level = 0; level < levels; level++) {
      const base = above(from + level) + slot * 4 ** level;
      for (let k = 0; k < 4 ** level; k++) {
        const mark = above(level) + k;
        if (own.empty[mark] === 0) {
          this.#put(base + k, own, mark, turnOf(mark));
        }
      }
    }
    for (let k = 0; k < own.leaves; k++) {
      const mark = own.coarse + k;
      const parent = own.parents[mark] as number;
      this.#parents[this.#end] =
        levels === 0 ? slot >> 2 : slot * 4 ** (levels - 1) + parent;
      this.#put(this.#end++, own, mark, turnOf(own.kept?.[k] ?? mark));
    }
  }

  done(): Nested {
    return {
      levels: this.#levels,
      leaves: this.#end - this.#coarse,
      coarse: this.#coarse,
      marks: this.#marks,
      parents: this.#parents,
      empty: this.#empty,
      turns: this.#turns,
    };
  }
}

/** Puts clumps under the marks that stand for them. The coarsest mark of each is one of the finest of `top`. */
function stacked(
  { nested: top, slots }: Made,
  below: readonly Cut[],
  hash: number,
): Nested {
  const deep = (below[0] as Cut).nested.levels;
  const leaves = below.reduce((n, { nested }) => n + nested.leaves, 0);
  const stack = new Stack(top.levels + deep, leaves, hash);
  stack.crown(top);
  for (const [i, cut] of below.entries()) {
    stack.root(cut, slots[i] as number, top.levels);
  }
  return stack.done();
}

/**
 * Clumps for a cell of the land that is seen from `shown` on, as half the size in
 * meters that a mark has to have there. Each is without the marks that are drawn as
 * their parents from there on, and up to 64 neighbors are joined to one, with
 * coarser levels on top: a tree has some 200 clumps, and one mark for each would
 * still be ten times what is seen of it from the other end of the world.
 */
export function joined(
  { sort, list }: Clumps,
  shown: number,
  hasLeaves: boolean,
): Clumps {
  const groups = new Map<string, Cut[]>();
  for (const rooted of list) {
    const { bag, colors, clump } = rooted;
    if (!hasLeaves && sort === "crown" && bag === "leaves") continue;
    const fine = Math.floor(Math.log2(shown / clump.typical));
    const { levels } = clump.nested;
    const finest = Math.min(levels, Math.max(0, fine));
    const nested = without(clump.nested, finest);
    const key = `${bag}|${colors?.join()}|${nested.levels}`;
    listIn(groups, key).push({ rooted, nested });
  }
  const out: Rooted[] = [];
  for (const cuts of groups.values()) {
    const { bag } = (cuts[0] as Cut).rooted;
    joinLike(cuts, joiningOf(sort, bag, shown / 2), out);
  }
  return { sort, list: out };
}

/** Joins clumps of one bag, one color and as many levels, and adds what they become to `out`. */
function joinLike(cuts: readonly Cut[], how: Joining, out: Rooted[]): void {
  const { rooted, nested } = cuts[0] as Cut;
  const { bag, colors } = rooted;
  const roots = new Float32Array(cuts.length * PER_MARK);
  for (const [k, cut] of cuts.entries()) {
    roots.set(cut.nested.marks.subarray(0, PER_MARK), k * PER_MARK);
  }
  const by = roots.slice();
  for (let o = 0; o < by.length; o += PER_MARK) {
    for (const a of [0, 1, 2]) {
      by[o + a] = (by[o + a] as number) + (roots[o + 4 + a] as number) * ASIDE;
    }
  }
  const most = 4 ** (DEEP - nested.levels);
  for (const few of groupsOf(by, allOf(cuts.length), how.flat, most)) {
    const top = nestOf(roots, few, how, by);
    const below = Array.from(few, (k) => cuts[k] as Cut);
    const own = below.map((cut) => cut.rooted.clump);
    const hash = golden(out.length);
    const sizes = own.map(
      (one) => one.typical * 2 ** (one.nested.levels - nested.levels),
    );
    const clump = boxed(stacked(top, below, hash), {
      typical: middleOf(sorted(sizes)),
      least: Math.min(...own.map((one) => one.least)),
      largest: Math.max(...own.map((one) => one.largest)),
      hash,
    });
    out.push({ bag, colors, clump });
  }
}
