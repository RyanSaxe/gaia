// The height of the world at any point, and what lies there. Everything else only
// draws what this says.
//
// Order: the bare land of the plan, floors under homes, ways, and water, which has
// the last word. Then every bank is laid back. What takes long to measure is measured
// once and shared by all threads.

import { type Vec3, clamp, fbm, smooth } from "@gaia/numbers";
import {
  type BareLand,
  type Cells,
  type LandRasters,
  type Landform,
  type Notes,
  NO_NOTES,
  type Plan,
  type Planned,
  type Reach,
  type Wild,
  type WildLines,
  bareLandOf,
  rastersFor,
} from "@gaia/plan";
import { type CalmMaps, calmIn, calmOf } from "./calm.ts";
import { type Floor, TURF, floorsOf, flooredOf } from "./floors.ts";
import type { Rough } from "./laid.ts";
import {
  type Between,
  type PaletteMix,
  type PaletteRasters,
  type PaletteShares,
  paletteRastersOf,
  regionsOf,
} from "./regions.ts";
import { allShared } from "./shared.ts";
import { type Settled, settledIn } from "../settled.ts";
import {
  type Found,
  type SquareMemory,
  Squares,
  squareMemoryFor,
} from "./squares.ts";
import { type Treads, treadsOf, troddenOn, walked } from "./treads.ts";

/** The plan as a thread needs it: once the land is measured nobody reads the raster of the plan. */
export type LandPlan = Omit<Plan, "ground"> & {
  readonly ground: Omit<Plan["ground"], "grid"> & { readonly grid: Cells };
};

/** What takes long to measure of the ground. Its large tables lie in shared memory, so it can be posted to any thread. */
export interface GroundTables {
  readonly rasters: LandRasters;
  readonly palettes: PaletteRasters;
  readonly calm: CalmMaps;
  readonly wild: WildLines;
  readonly floors: readonly Floor[];
  readonly treads: Treads;
  readonly squares: SquareMemory;
}

/** What was measured of a land, for a page that only shows it. */
export type LandTables = Omit<GroundTables, "squares">;

export interface WaterAt {
  readonly level: number;
  readonly depth: number;
}

export interface Land {
  readonly plan: LandPlan;
  /** Where it is noted what is read of all that was measured. */
  readonly notes: Notes;
  readonly brooks: readonly (readonly Reach[])[];
  /** Lakes and ponds at the heights one walks by them, the lake first. */
  readonly stills: BareLand["stills"];
  readonly wild: Wild;
  /** Meters past the land's edge, below zero inside. */
  readonly past: (x: number, z: number) => number;
  /** The ground as it is drawn. */
  readonly height: (x: number, z: number) => number;
  readonly normal: (x: number, z: number) => Vec3;
  /** The ground before its banks are laid back, for coarse surfaces. No square is worked out for it. */
  readonly rough: (x: number, z: number) => number;
  /** The heights of the square (i, j) with a point every `cell` meters and one row more on every side. */
  readonly grid: (i: number, j: number, cell: number) => Float32Array;
  /** The finest heights of a square, and its cliffs if it has any. */
  readonly laid: (i: number, j: number) => Found;
  /** How light the lawn is, about zero: slow swells of value that follow the form. */
  readonly tone: (x: number, z: number) => number;
  /** How trodden a point is, 0 to 1. */
  readonly worn: (x: number, z: number) => number;
  /** Meters to the waterline of the nearest brook, below zero in it. */
  readonly brook: (x: number, z: number) => number;
  /** Whether a brook's edge is gravel, 1 on the inside of a bend, or hanging turf, 0. */
  readonly gravel: (x: number, z: number) => number;
  /** Meters to the nearest shore of still water or the sea, below zero in the water and 40 at the most. */
  readonly shore: (x: number, z: number) => number;
  /** 1 at a waterline, falling to 0 three meters up the bank and rising to 2 under the water. By the sea it fades over 13 meters, and a spur is all wet. */
  readonly damp: (x: number, z: number) => number;
  /** The water over a point, if any. Whoever knows already how high the ground lies there can tell. */
  readonly water: (x: number, z: number, floor?: number) => WaterAt | undefined;
  /** How much a place is part of a cliff and not of a bank, 0 to 1. */
  readonly cliff: (x: number, z: number) => number;
  /** How much of a place is a face of rock, 0 to 1. The rock is drawn where this is above nothing. */
  readonly rock: (x: number, z: number) => number;
  /** The same as the ground's cover sees it, which keeps off a face and off its foot. */
  readonly stony: (x: number, z: number) => number;
  /** How far a place is bare rock by its shape alone, 0 to 1: a cliff, and steep right there. */
  readonly face: (x: number, z: number) => number;
  /** How close a place is to settled structures or ways where crags stay hushed, 0 to 1. */
  readonly calm: (x: number, z: number) => number;
  /** 1 on a beach, where nothing grows. */
  readonly sand: (x: number, z: number) => number;
  readonly regions: (x: number, z: number) => Between;
  readonly paletteMixAt: (x: number, z: number) => PaletteMix;
  readonly paletteSharesAt: (x: number, z: number) => PaletteShares;
}

const plannedOf = ({
  seed,
  size,
  drawn,
  outskirts,
  ground,
}: LandPlan): Planned => ({
  seed,
  size,
  ...(drawn === undefined ? {} : { drawn }),
  ...(outskirts === undefined ? {} : { outskirts }),
  n: ground.grid.n,
  step: ground.grid.step,
  min: ground.grid.min,
  waters: ground.waters,
  streams: ground.streams,
  crossings: ground.crossings,
});

/** Meters from still water within which what is built keeps off its shore. No floor stands higher over the bare land than turf climbs on that way. */
const SHORE = 14;

/** How high a bank stands over water at the least, `d` meters from it. */
const lip = (d: number): number => 0.2 * (1 - Math.exp(-2 * d));

const calmFor = (
  { near, feet }: CalmMaps,
  plan: Pick<LandPlan, "size" | "drawn">,
  notes: Notes,
): Parameters<typeof bareLandOf>[3] => ({
  near: calmIn(near, plan, notes),
  feet: calmIn(feet, plan, notes),
});

/** Measures the ground of a plan, all but its squares, which fill as they are asked for. `before` is what was measured of the same land last time. */
export function groundTables(plan: Plan, before?: Settled): GroundTables {
  const { regions, ways, placed, size, ground } = plan;
  const planned = plannedOf(plan);
  const keep = settledIn(plan, before);
  const rasters = keep.rasters(
    rastersFor(
      planned,
      ground.grid,
      regions.map((r) => r.chosen.landform as Landform),
    ),
  );
  const calm = keep.calm(calmOf(plan));
  const bare = bareLandOf(
    planned,
    rasters,
    NO_NOTES,
    calmFor(calm, plan, NO_NOTES),
  );
  const priorFloors =
    before?.drawn === (plan.drawn ?? size) ? before.floors : undefined;
  const floors = keep.floors(floorsOf(bare, ground.pads, placed, priorFloors));
  return {
    ...allShared({
      rasters,
      calm,
      floors,
      palettes: keep.palettes(
        paletteRastersOf(
          planned,
          rasters.region,
          regions.map((r) => r.palette),
          ground.pads,
        ),
      ),
      wild: bare.wild.lines,
      treads: keep.treads(
        treadsOf(
          bare,
          flooredOf(bare, floors, NO_NOTES),
          ways,
          ground.crossings,
        ),
      ),
    }),
    squares: squareMemoryFor(size),
  };
}

/** The land of a plan as any thread that is given its tables has it at once. What is read of them goes into `notes`. */
export function landFrom(
  plan: LandPlan,
  held: GroundTables,
  notes: Notes,
): Land {
  const { regions: areas } = plan;
  const planned = plannedOf(plan);
  const calmNear = calmIn(held.calm.near, plan, notes);
  const calmFeet = calmIn(held.calm.feet, plan, notes);
  const bare = bareLandOf(
    planned,
    held.rasters,
    notes,
    { near: calmNear, feet: calmFeet },
    held.wild,
  );
  const { waters, wild, edge, o, dry } = bare;
  const { run, shore: still, brinks } = waters;
  const floored = flooredOf(bare, held.floors, notes);
  const trodden = troddenOn(held.treads, notes);
  const isBuilt = (x: number, z: number): boolean =>
    floored.isOn(x, z) || trodden(x, z).bare > 0.5;
  /** Floors and ways lift the land far about them. By still water they may do so only as fast as a bank of turf climbs from its shore, or a home beside a pond would fill it up. */
  const offShore = (x: number, z: number, h: number): number => {
    const { water, d } = still(x, z);
    if (water === undefined || d > SHORE || isBuilt(x, z)) return h;
    const bed = waters.wetted(x, z, dry(x, z));
    return Math.min(h, bed + TURF * Math.max(0, d));
  };
  const rough = (x: number, z: number): number => {
    const way = trodden(x, z);
    const h = offShore(x, z, walked(floored.height(x, z), way));
    return waters.carved(x, z, h, way.ford);
  };
  const beside: Rough = {
    height: rough,
    isFirm: (x, z) =>
      run(x, z).d < 0.35 ||
      still(x, z).d < 0.35 ||
      isBuilt(x, z) ||
      brinks.isBeside(x, z),
    brim: (x, z): number => {
      const brook = run(x, z);
      const { water, d } = still(x, z);
      return Math.max(
        brook.d < 2.5
          ? Math.max(brook.level + lip(brook.d), brook.brim - 0.02)
          : -1e9,
        water !== undefined && d < 2.5 ? water.level + lip(d) : -1e9,
      );
    },
  };
  const squares = new Squares(held.squares, beside, notes);
  const height = (x: number, z: number): number => squares.height(x, z);
  const cliff = (x: number, z: number): number => squares.cliff(x, z);
  const face = (x: number, z: number): number => {
    const slope =
      Math.hypot(
        height(x + 1, z) - height(x - 1, z),
        height(x, z + 1) - height(x, z - 1),
      ) / 2;
    return slope < 0.55 ? 0 : smooth(0.55, 1.05, slope) * cliff(x, z);
  };
  const normal = (x: number, z: number): Vec3 => {
    const e = 0.6;
    const dx = height(x + e, z) - height(x - e, z);
    const dz = height(x, z + e) - height(x, z - e);
    const l = Math.hypot(dx, 2 * e, dz);
    return [-dx / l, (2 * e) / l, -dz / l];
  };
  const shore = (x: number, z: number): number =>
    Math.min(40, still(x, z).d, edge(x, z) > 0 ? wild.toSea(x, z) : 40);
  /** How damp the coast is, up to 24 meters from the sea. */
  const dampBySea = (x: number, z: number, d: number): number => {
    if (wild.spur(x, z)) return 0.98;
    return d > 0
      ? 0.24 * (1 - smooth(0, 13, d)) + 0.8 * (1 - smooth(0.2, 1.8, d))
      : 1.05 + Math.min(1, -d / 6);
  };
  const regions = regionsOf(
    planned,
    held.rasters,
    held.palettes,
    areas.map((r) => r.palette),
    o,
    notes,
  );
  return {
    plan,
    notes,
    brooks: bare.brooks,
    stills: bare.stills,
    wild,
    past: edge,
    height,
    normal,
    rough,
    grid: (i, j, cell) => squares.grid(i, j, cell),
    laid: (i, j) => squares.laid(i, j),
    tone: (x, z): number => {
      const w = 3;
      const hollow =
        (height(x + w, z) +
          height(x - w, z) +
          height(x, z + w) +
          height(x, z - w)) /
          4 -
        height(x, z);
      return (
        -0.06 +
        0.1 * (fbm(x / 26 + o, z / 19, 2) - 0.5) +
        0.06 * (fbm(x / 7 + 5, z / 5 + o, 2) - 0.5) -
        clamp(hollow * 0.35, -0.04, 0.06)
      );
    },
    worn: (x, z) =>
      Math.max(trodden(x, z).bare, edge(x, z) > 0 ? wild.beach(x, z) : 0),
    brook: (x, z) => run(x, z).d,
    gravel: (x, z) => run(x, z).gravel,
    shore,
    damp: (x, z): number => {
      const toSea = edge(x, z) > 0 ? wild.toSea(x, z) : Infinity;
      if (toSea < 24) return dampBySea(x, z, toSea);
      const d = Math.min(run(x, z).d, shore(x, z));
      return d > 0 ? 1 - smooth(0, 3, d) : 1 + Math.min(1, -d / 1.5);
    },
    water: (x, z, h = height(x, z)): WaterAt | undefined => {
      const over = (level: number): WaterAt | undefined =>
        level > h ? { level, depth: level - h } : undefined;
      const { water, d } = still(x, z);
      if (water !== undefined && d < 0) return over(water.level);
      const brook = run(x, z);
      if (brook.d < 0.3 && brook.level > h) return over(brook.level);
      return edge(x, z) > 0 && wild.toSea(x, z) < 0 ? over(0) : undefined;
    },
    cliff,
    face,
    calm: calmNear,
    rock: (x, z) =>
      face(x, z) *
      wild.rocky(x, z) *
      (1 - smooth(0.2, 0.6, trodden(x, z).bare)),
    stony: (x, z) =>
      normal(x, z)[1] < 0.85
        ? smooth(0.6, 0.95, face(x, z)) *
          smooth(2.5, 5, run(x, z).d) *
          wild.rocky(x, z)
        : 0,
    sand: (x, z) =>
      edge(x, z) > 0
        ? wild.beach(x, z) *
          (1 - smooth(0.4, 0.9, height(x, z) - 0.055 * wild.toSea(x, z)))
        : 0,
    regions: (x, z) => regions.at(x, z),
    paletteMixAt: (x, z) => regions.palettes(x, z),
    paletteSharesAt: (x, z) => regions.shares(x, z),
  };
}

/** The land of a plan for a single thread, which works out for itself the squares it asks for. */
export const landWith = (plan: LandPlan, tables: LandTables): Land =>
  landFrom(
    plan,
    { ...tables, squares: squareMemoryFor(plan.size, ArrayBuffer) },
    NO_NOTES,
  );
