// What stands in a cell of the land, joined for afar.

import { type Bag, PER_MARK } from "@gaia/forms";
import type { Vec3 } from "@gaia/numbers";
import {
  Box,
  type CellClumps,
  type Clumps,
  type Grove,
  Move,
  type Root,
  type Skin,
  type Sort,
  type Stand,
  type Strokes,
  type Use,
  cellColors,
  clumpsOf,
  joined,
  marksOf,
  outside,
  packMarks,
  packPlacements,
  packSet,
  packUses,
  rootsOf,
  shaped,
  together as joinedSkins,
} from "@gaia/pieces";
import {
  CELL,
  type CellRecord,
  type ClumpsRecord,
  RANGES,
  type Range,
} from "../records.ts";
import { type ClosePiece, closeRecord } from "../close.ts";
import type { WithClose } from "../keep.ts";
import { type LaidRecord, laid, printOf } from "../laid.ts";
import type { ZippedRecord } from "../stretches.ts";
import { shared, sharedBytes } from "./memory.ts";
import type { NewPart, Site } from "./site.ts";

/** The clumps that one build has for each range. */
type Roots = Readonly<Record<Range, readonly Root[]>>;

/** The least box round some places. */
type Reach = Pick<Box, "low" | "high">;

function reachOf(uses: readonly Use[]): Reach {
  const box = new Box();
  for (const { p } of uses) box.hold(...p);
  return { low: box.low, high: box.high };
}

const cornersOf = ({ low, high }: Reach): readonly Vec3[] =>
  Array.from({ length: 8 }, (_, k): Vec3 => [
    (k % 2 === 0 ? low : high)[0],
    (k % 4 < 2 ? low : high)[1],
    (k < 4 ? low : high)[2],
  ]);

/** What the cells need of a thing that stands in them. */
export interface Afar {
  /** Which way its front looks. It is painted so and stands so that the front looks where the plan turns it. */
  readonly front: number;
  /** The height up to which it leans with its slope, if it doesn't do so as a whole. */
  readonly drape?: number;
  /** Its marks for farthest away. */
  readonly strokes: readonly (readonly [bag: Bag, strokes: Strokes])[];
  /** Its wood with fewer corners, if it is a tree. The coarser shapes of all other things belong to themselves. */
  readonly wood?: readonly Skin[];
  /** Its clumps, if it is a tree or a bed, which have clumps of their own. */
  readonly roots?: Roots;
  /** What the parts of such a one lie in. */
  readonly reach?: Reach;
  /** The parts it uses, if it is anything else. */
  readonly uses?: readonly Use[];
}

/** Soft marks are not seen from afar. */
export const farUses = (uses: readonly Use[]): readonly Use[] =>
  uses.filter(({ bag }) => bag !== "stains" && bag !== "beams");

/** Half the size of the finest marks kept, in meters: of a tree or bed that is drawn by its clumps, and of all other things in a cell. */
const FINEST = { own: 0.1, rest: 0.15 } as const;
/** The size a mark for afar has to have, in pixels, and the pixels that one meter has at a distance of one. */
const PIXELS = 3.2;
const METER = 1766;

/** Cuts uses of parts into clumps. */
function cut(uses: readonly Use[], site: Site, sort: Sort): Clumps {
  const { library, factsFor, numbers } = site.libraryFor(uses);
  const packed = packPlacements(uses, factsFor, "far", numbers);
  if (packed === undefined) return { sort, list: [] };
  const mark = FINEST[sort === "rest" ? "rest" : "own"];
  const seen = outside(marksOf(packed, library, mark), mark, sort === "rest");
  return clumpsOf(seen, mark, sort);
}

const forRange = (clumps: Clumps, range: Range): Clumps =>
  joined(clumps, (PIXELS * RANGES[range]) / METER, range === "fine");

/** The clumps of a tree or a bed, once for all cells it stands in. A tree also has some that it is drawn by itself. */
export function ownClumps(
  build: string,
  uses: readonly Use[],
  site: Site,
  sort: Sort,
): {
  /** The coarse ones are read before the page opens. */
  readonly records: readonly LaidRecord[];
  readonly close: readonly ZippedRecord[];
  readonly own: Required<Pick<Afar, "roots" | "reach">>;
} {
  const clumps = cut(uses, site, sort);
  const fine = forRange(clumps, "fine");
  const coarse = forRange(clumps, "coarse");
  const closeOf = (
    range: "own" | "fine",
    own: Clumps,
    more?: Pick<ClumpsRecord, "uses">,
  ): ZippedRecord =>
    closeRecord({
      type: "clumps",
      build,
      range,
      ...packSet(own),
      ...more,
    });
  const alone = packUses([{ roots: rootsOf(clumps) }]);
  return {
    records: [
      laid({ type: "clumps", build, range: "coarse", ...packSet(coarse) }),
    ],
    close: [
      ...(sort === "crown" && alone
        ? [closeOf("own", clumps, { uses: alone })]
        : []),
      closeOf("fine", fine),
    ],
    own: {
      roots: { fine: rootsOf(fine), coarse: rootsOf(coarse) },
      reach: reachOf(uses),
    },
  };
}

/** The same in memory that all threads share, since it is handed to every cell where the thing stands. */
export const inShared = ({ strokes, wood, ...afar }: Afar): Afar => ({
  ...afar,
  strokes: strokes.map(([bag, { count, numbers }]) => [
    bag,
    { count, numbers: shared(numbers) },
  ]),
  ...(wood && {
    wood: wood.map((skin) => ({
      ...skin,
      corners: sharedBytes(skin.corners),
    })),
  }),
});

/** One thing in a cell. */
interface Standing {
  readonly build: string;
  readonly stand: Stand;
  readonly afar: Afar;
}

export interface CellOrder {
  readonly type: "cell";
  readonly i: number;
  readonly j: number;
  readonly things: readonly Standing[];
  /** The parts that lie on the ground there, in the world's own meters. */
  readonly ground: readonly Use[];
  /** Every part that is used, as painted. */
  readonly parts: readonly NewPart[];
}

/** Where a thing stands, as it was painted. */
const standFor = (stand: Stand, { front, drape }: Afar): Stand => ({
  ...stand,
  yaw: stand.yaw - front,
  ...(drape !== undefined && { drape }),
});

/** The move of a thing to where it stands. */
const moveOf = ({ stand, afar }: Standing): Move =>
  new Move(standFor(stand, afar));

/** The world itself, for what already stands where it belongs. */
const HERE: Stand = { at: [0, 0, 0], yaw: 0, scale: 1, lean: [0, 0] };

function together(list: readonly Strokes[]): Strokes {
  const count = list.reduce((sum, own) => sum + own.count, 0);
  const numbers = new Float32Array(count * PER_MARK);
  let first = 0;
  for (const own of list) {
    numbers.set(own.numbers, first);
    first += own.numbers.length;
  }
  return { count, numbers };
}

/** The marks of a cell that belong to no part. */
function strokesOf(
  things: readonly Standing[],
): ReadonlyMap<Bag, readonly Strokes[]> {
  const bags = new Map<Bag, Strokes[]>();
  for (const thing of things) {
    const move = moveOf(thing);
    for (const [bag, strokes] of thing.afar.strokes) {
      const own = bags.get(bag) ?? [];
      bags.set(bag, own);
      own.push(move.strokes(strokes));
    }
  }
  return bags;
}

/** The wood of all trees in a cell. */
const woodOf = (things: readonly Standing[]): readonly Skin[] =>
  things.flatMap((thing) => {
    const move = moveOf(thing);
    return (thing.afar.wood ?? []).map((skin) => move.skin(skin));
  });

/** The trees and beds of a cell, each build with all places it stands at. */
function grovesOf(
  things: readonly Standing[],
): ReadonlyMap<string, readonly [Roots, Stand[]]> {
  const groves = new Map<string, readonly [Roots, Stand[]]>();
  for (const { build, stand, afar } of things) {
    if (afar.roots === undefined) continue;
    const had = groves.get(build);
    const turned = standFor(stand, afar);
    if (had === undefined) groves.set(build, [afar.roots, [turned]]);
    else had[1].push(turned);
  }
  return groves;
}

/** The box of all that is in a cell. The parts of a tree or a bed lie in theirs, which is turned with it. */
function boxOf(cell: {
  readonly things: readonly Standing[];
  readonly uses: readonly Use[];
  readonly strokes: Iterable<Strokes>;
  readonly wood: readonly Skin[];
}): Box {
  const box = new Box();
  for (const { p } of cell.uses) box.hold(...p);
  for (const { numbers } of cell.strokes) {
    for (let o = 0; o < numbers.length; o += PER_MARK) {
      box.holdAll(numbers.subarray(o, o + 3));
    }
  }
  for (const { low, high } of cell.wood) {
    box.hold(...low);
    box.hold(...high);
  }
  for (const thing of cell.things) {
    const { reach } = thing.afar;
    if (reach === undefined) continue;
    const move = moveOf(thing);
    for (const corner of cornersOf(reach)) box.hold(...move.place(corner));
  }
  return box;
}

const middle = (at: number): number => (at + 0.5) * CELL;

export interface CellMade {
  /** None where nothing of the cell is seen from afar. */
  readonly records: readonly LaidRecord[];
  /** Its finer clumps. */
  readonly close?: ClosePiece;
}

/** All of a cell but its colors, which are the ground's. */
type Joined = Omit<CellRecord, "type" | "i" | "j" | "colors">;

function joinedFor(
  { i, j, things, ground, parts }: CellOrder,
  site: Site,
): WithClose<Joined> {
  site.learn(parts);
  const here = new Move(HERE);
  const uses = [
    ...things.flatMap((thing) => {
      const move = moveOf(thing);
      return (thing.afar.uses ?? []).map((use) => move.use(use));
    }),
    ...ground.map((use) => here.use(use)),
  ];
  const strokes = strokesOf(things);
  const wood = woodOf(things);
  const { low, high } = boxOf({
    things,
    uses,
    strokes: [...strokes.values()].flat(),
    wood,
  });
  const groves = grovesOf(things);
  const rest = uses.length > 0 ? cut(uses, site, "rest") : undefined;
  const listFor = (range: Range): CellClumps | undefined => {
    const own = rest && forRange(rest, range);
    const all: Grove[] = [...groves.values()].map(([roots, stands]) => ({
      roots: roots[range],
      stands,
    }));
    if (own !== undefined) all.push({ roots: rootsOf(own), follows: true });
    const used = packUses(all);
    return (
      used && {
        ...used,
        builds: [...groves.keys()],
        ...(own && { own: packSet(own) }),
      }
    );
  };
  const [fine, coarse] = [listFor("fine"), listFor("coarse")];
  return {
    made: {
      low,
      high,
      bags: Object.fromEntries(
        [...strokes].map(([bag, list]) => [
          bag,
          packMarks(together(list), { by: "reach" }),
        ]),
      ),
      wood: shaped(joinedSkins(wood), { isStill: true }),
      ...(coarse && { clumps: coarse }),
    },
    close: fine ? [closeRecord({ type: "fine", i, j, clumps: fine })] : [],
  };
}

export function makeCell(order: CellOrder, site: Site): CellMade {
  const { i, j, things, ground } = order;
  if (things.length + ground.length === 0) return { records: [] };
  const { close, ...own } = site.keep.withClose(
    ["cell", i, j, things, ground],
    () => joinedFor(order, site),
  );
  const colors = cellColors(middle(i), middle(j), CELL, site.blendAt);
  const cell = laid({ type: "cell", i, j, colors, ...own });
  // Whoever has the same cell has the same finer clumps.
  const prints = close.records.map(({ print }) => print);
  return {
    records: [{ ...cell, print: printOf([cell.print, prints]) }],
    close,
  };
}
