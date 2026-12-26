// Clumps as they are packed. A set of clumps lies like the library of parts does
// (parts/library.ts): marks of four words, and heads of twelve numbers that count
// marks from the start of the set. A thing keeps its sets, and every clump is in one
// set only.
//
// A cell of the land holds uses of clumps, packed as those of parts are
// (placements.ts). It names the sets it uses. The number of a clump in its uses
// counts through all those sets, one after another, and then through the cell's own.

import { type Bag, PER_MARK } from "@gaia/forms";
import type { Vec3 } from "@gaia/numbers";
import type { Blend } from "../countries.ts";
import { HEAD, wordsOf } from "../parts/library.ts";
import {
  type PartFacts,
  type Placements,
  type Use,
  packPlacements,
} from "../placements.ts";
import { Move, type Stand } from "../stands.ts";
import type { Clump, Clumps } from "./clump.ts";

/** A clump as a use of it knows it. */
export interface Root {
  readonly bag: Bag;
  readonly colors?: Blend;
  readonly middle: Vec3;
  readonly size: number;
  readonly facts: PartFacts;
}

export interface ClumpSet {
  readonly count: number;
  readonly marks: Uint32Array;
  readonly heads: Float32Array;
}

const WORDS = 4;

function writeMarks(
  { nested, middle, size }: Clump,
  low: Vec3,
  box: Vec3,
  into: Uint32Array,
): void {
  const { marks, coarse, empty, parents, turns } = nested;
  for (let k = 0; k < marks.length / PER_MARK; k++) {
    if (k < coarse && empty[k] === 1) continue;
    const numbers = marks.slice(k * PER_MARK, (k + 1) * PER_MARK);
    for (const a of [0, 1, 2] as const) {
      numbers[a] = ((numbers[a] as number) - middle[a]) / size;
    }
    const from = turns?.[k] ?? k & 63;
    const code = parents[k] as number;
    into.set(wordsOf({ numbers, from, code }, low, box), k * WORDS);
  }
}

/** Packs clumps into a set. */
export function packSet({ list }: Clumps): ClumpSet {
  const sizes = list.map(({ clump }) => clump.nested.marks.length / PER_MARK);
  const total = sizes.reduce((sum, size) => sum + size, 0);
  const marks = new Uint32Array(total * WORDS);
  const heads = new Float32Array(list.length * HEAD);
  let first = 0;
  for (const [i, { clump }] of list.entries()) {
    const { nested, low, box, size, typical, least, hash } = clump;
    const { levels, leaves } = nested;
    // The page turns the box by the size of a use, and the marks by that of its marks.
    const start = low.map((v) => v / size) as unknown as Vec3;
    const span = box.map((v) => v / size) as unknown as Vec3;
    heads.set(
      [...start, first, ...span, levels, typical, leaves, hash, least],
      i * HEAD,
    );
    writeMarks(clump, start, span, marks.subarray(first * WORDS));
    first += sizes[i] as number;
  }
  return { count: list.length, marks, heads };
}

/** The clumps of a set as their uses know them. */
export const rootsOf = ({ list }: Clumps): Root[] =>
  list.map(({ bag, colors, clump }) => ({
    bag,
    ...(colors && { colors }),
    middle: clump.middle,
    size: clump.size,
    facts: {
      marks: clump.nested.leaves,
      levels: clump.nested.levels,
      radius: clump.typical,
      blade: clump.least,
    },
  }));

/** A set of clumps and where the thing they belong to stands. */
export interface Grove {
  readonly roots: readonly Root[];
  /** Left out, the clumps lie where they were cut. */
  readonly stands?: readonly Stand[];
  /** Whether they take over from parts that were seen nearer by, by distance and not by their size. */
  readonly follows?: boolean;
}

export interface UsedClumps {
  readonly placements: Placements;
  /** For every run of the placements, whether its clumps take over from parts. */
  readonly follows: readonly boolean[];
}

/** What clumps are put together by. */
interface Told extends Use {
  readonly told: string;
  readonly follows: boolean;
}

const told = (use: Use): string => (use as Told).told;

function usesOf(grove: Grove, first: number): Told[] {
  const { roots, stands, follows = false } = grove;
  const uses = roots.map(({ bag, middle, size, colors }, i) => ({
    id: String(first + i),
    marks: 0,
    bag,
    p: middle,
    turn: 0,
    size,
    mark: 1,
    ...(colors && { colors }),
  }));
  const moved =
    stands === undefined
      ? uses
      : stands.flatMap((stand) => {
          const move = new Move(stand);
          return uses.map((use) => move.use(use));
        });
  return moved.map((use, i) => {
    const { facts } = roots[i % roots.length] as Root;
    const size = facts.radius * (use.mark ?? 1);
    // Clumps of like marks go together, so that one level suits all of a run.
    const like = Math.round(2 * Math.log2(size));
    return { ...use, told: `${follows}${like}`, follows };
  });
}

/** For each run, in the order in which they are packed, whether its clumps take over from parts. */
function followsOf(uses: readonly Told[]): boolean[] {
  const bags = new Map<Bag, Map<string, boolean>>();
  for (const { bag, told: key, follows } of uses) {
    const runs = bags.get(bag) ?? new Map<string, boolean>();
    bags.set(bag, runs);
    if (!runs.has(key)) runs.set(key, follows);
  }
  return [...bags.values()].flatMap((runs) => [...runs.values()]);
}

/** Packs the uses of clumps. Their numbers count through the sets in the order in which they come. */
export function packUses(groves: readonly Grove[]): UsedClumps | undefined {
  const roots = groves.flatMap((grove) => grove.roots);
  let first = 0;
  const uses = groves.flatMap((grove) => {
    const own = usesOf(grove, first);
    first += grove.roots.length;
    return own;
  });
  const placements = packPlacements(
    uses,
    ({ id }) => (roots[Number(id)] as Root).facts,
    told,
    new Map(roots.map((_, i) => [String(i), i])),
  );
  return placements && { placements, follows: followsOf(uses) };
}
