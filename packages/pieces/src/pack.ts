// A painted thing as the page takes it, but for its surfaces, which whoever packs it
// shapes for the place where it will stand.

import { BAGS, type Bag, PER_MARK, type Paint } from "@gaia/forms";
import { Box } from "./box.ts";
import {
  type PackedMarks,
  type Strokes,
  packMarks,
  usualRadius,
} from "./marks.ts";
import { type Merging, merged } from "./merge.ts";
import {
  type Gathering,
  type PartFacts,
  type Placements,
  packPlacements,
} from "./placements.ts";
import { BUILT, type Skin, WOOD, skinsOf } from "./skins.ts";
import { type PackedSweeps, packSweeps } from "./sweeps/index.ts";

/** What a thing is, which decides how many marks it keeps from afar. */
export type Body = "tree" | "building" | "thing";

export interface Packing {
  readonly body: Body;
  /** Decides which of its soft marks lie on top. */
  readonly seed: number;
  readonly factsFor: (at: Paint["placed"][number]) => PartFacts;
  /** Whether it is only packed for near by, because what is seen of it from afar is packed with what stands round it. */
  readonly isNearOnly?: boolean;
  readonly gathering?: Gathering;
  /** Whether its surfaces are going to be joined with those of others, as those of a yard are. Its limbs are then triangles like the rest. */
  readonly isJoined?: boolean;
}

/** Marks of one bag for one range of distances. */
export interface MarkLevel {
  readonly marks: PackedMarks;
  /** How large a usual mark of the bag was painted, in meters. */
  readonly radius: number;
  /** Whether marks were put together for it. */
  readonly isMerged: boolean;
}

/** The marks of a bag, as painted and for afar. A bag of few marks has one level, which is for every distance. */
export interface PackedBag {
  readonly near?: MarkLevel;
  readonly middle?: MarkLevel;
  readonly far?: MarkLevel;
  /** The marks for farthest away before they were packed, to be joined with those of other things. */
  readonly farStrokes?: Strokes;
}

export interface Packed {
  readonly radius: number;
  readonly height: number;
  readonly low: Box["low"];
  readonly high: Box["high"];
  readonly skins: readonly Skin[];
  readonly sweeps: readonly {
    readonly patch: number;
    readonly rough: number;
    readonly packed: PackedSweeps;
  }[];
  readonly bags: Partial<Record<Bag, PackedBag>>;
  readonly placements?: Placements;
}

/** How many marks all bags together keep from the middle and from afar. */
const KEPT: Readonly<
  Record<Body, { readonly middle: number; readonly far: number }>
> = {
  tree: { middle: 6500, far: 1200 },
  building: { middle: 14_000, far: 2000 },
  thing: { middle: 900, far: 110 },
};
/** A tree of more marks than this keeps more of them. */
const DENSE = { marks: 40_000, middle: 9000 } as const;
/** What a crown keeps that is not a tree's own. */
const CROWN = { middle: 8500, far: 2600 } as const;
/** Marks are put together only where that saves more than a quarter. */
const WORTH = 1.35;

/** Bags whose marks are laid over each other softly. They are not seen from afar. */
const isSoft = (bag: Bag): boolean => bag === "stains" || bag === "beams";
const isCrown = (bag: Bag): boolean => bag === "canopy" || bag === "far";

/** All marks of a bag, one paint after another. */
function strokesOf(paints: readonly Paint[], bag: Bag): Strokes {
  const count = paints.reduce((n, { bags }) => n + bags[bag].count, 0);
  const numbers = new Float32Array(count * PER_MARK);
  let first = 0;
  for (const { bags } of paints) {
    numbers.set(bags[bag].numbers, first);
    first += bags[bag].numbers.length;
  }
  return { count, numbers };
}

function holdStrokes(box: Box, { count, numbers }: Strokes): void {
  for (let s = 0; s < count * PER_MARK; s += PER_MARK) {
    const of = (k: number): number => numbers[s + k] as number;
    box.hold(of(0), of(1), of(2), Math.max(of(3), of(7)));
  }
}

/** How many marks a bag keeps, by its share of all of them. */
function keptOf(
  bag: Bag,
  count: number,
  all: number,
  body: Body,
): { readonly middle: number; readonly far: number } {
  const isOther = isCrown(bag) && body !== "tree";
  const { middle, far } = isOther ? CROWN : KEPT[body];
  const share = isOther ? 1 : count / Math.max(1, all);
  const most = body === "tree" && all > DENSE.marks ? DENSE.middle : middle;
  return {
    middle: Math.max(160, Math.round(most * share)),
    far: Math.max(48, Math.round(far * share)),
  };
}

function packBag(
  strokes: Strokes,
  kept: { readonly middle: number; readonly far: number },
  how: Omit<Merging, "isFar">,
  { isNearOnly = false, gathering }: Packing,
): PackedBag {
  const radius = usualRadius(strokes);
  const level = (own: Strokes, isMerged: boolean): MarkLevel => ({
    marks: packMarks(own, { by: "reach" }),
    radius,
    isMerged,
  });
  if (isNearOnly) {
    const marks = packMarks(strokes, {
      by: "reach",
      isCover: gathering === "cover",
    });
    return { near: { marks, radius, isMerged: false } };
  }
  if (strokes.count <= kept.far * WORTH) {
    return { far: level(strokes, false), farStrokes: strokes };
  }
  const farStrokes = merged(strokes, kept.far, { ...how, isFar: true });
  const near = level(strokes, false);
  const far = level(farStrokes, true);
  if (strokes.count <= kept.middle * WORTH) return { near, far, farStrokes };
  const middle = merged(strokes, kept.middle, { ...how, isFar: false });
  return { near, middle: level(middle, true), far, farStrokes };
}

function packSweepsOf(paints: readonly Paint[]): Packed["sweeps"] {
  return (["wood", "built"] as const).flatMap((name) => {
    const own = paints.flatMap((paint) => paint[name].sweeps);
    if (own.length === 0) return [];
    const look = name === "wood" ? WOOD : BUILT;
    return [{ ...look, packed: packSweeps(own) }];
  });
}

const heightOf = ({ low, high }: Box): number =>
  Math.max(1, high[1] - Math.min(0, low[1]));

/** Packs every bag that has marks. */
function packBags(
  strokes: readonly (readonly [bag: Bag, own: Strokes])[],
  how: Pick<Merging, "hasSurface" | "height">,
  packing: Packing,
): Packed["bags"] {
  const all = strokes.reduce(
    (n, [bag, { count }]) => n + (isSoft(bag) ? 0 : count),
    0,
  );
  const packOne = (bag: Bag, own: Strokes, i: number): PackedBag => {
    if (isSoft(bag)) {
      const seed = packing.seed ^ ((i + 1) * 997);
      const marks = packMarks(own, { by: "chance", seed });
      return { near: { marks, radius: usualRadius(own), isMerged: false } };
    }
    const isTree = isCrown(bag);
    const hasSurface = !isTree && how.hasSurface;
    const kept = keptOf(bag, own.count, all, packing.body);
    return packBag(own, kept, { ...how, bag, isTree, hasSurface }, packing);
  };
  return Object.fromEntries(
    strokes.map(([bag, own], i) => [bag, packOne(bag, own, i)]),
  );
}

export function packed(paints: readonly Paint[], packing: Packing): Packed {
  const { body, factsFor, gathering = "thing", isJoined = false } = packing;
  const box = new Box();
  const skins = skinsOf(paints, isJoined ? "cut" : "left");
  const sweeps = isJoined ? [] : packSweepsOf(paints);
  for (const { low, high } of [...skins, ...sweeps.map((s) => s.packed)]) {
    box.hold(low[0], low[1], low[2]);
    box.hold(high[0], high[1], high[2]);
  }
  const strokes = BAGS.map((bag) => [bag, strokesOf(paints, bag)] as const);
  const filled = strokes.filter(([, { count }]) => count > 0);
  for (const [, own] of filled) holdStrokes(box, own);
  const hasSurface = skins.length + sweeps.length > 0 && body !== "tree";
  const how = { hasSurface, height: heightOf(box) };
  const bags = packBags(filled, how, packing);
  const placed = paints.flatMap((paint) => paint.placed);
  for (const { p, size } of placed) box.hold(...p, Math.max(0.25, size));
  const placements = packPlacements(placed, factsFor, gathering);
  const { low, high } = box;
  const across = (a: 0 | 2): number =>
    Math.max(Math.abs(low[a]), Math.abs(high[a]));
  return {
    radius: Math.max(1, Math.hypot(across(0), across(2))),
    height: heightOf(box),
    low,
    high,
    skins,
    sweeps,
    bags,
    ...(placements && { placements }),
  };
}
