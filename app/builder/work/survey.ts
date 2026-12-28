// The first look at a world: it is laid out from the code, and then its land is
// measured and everything finds its foot.

import { Parts } from "@gaia/forms";
import {
  type LandMaps,
  type LandPlan,
  type Measured,
  type MeasuredLand,
  type YardPlace,
  bayCells,
  footingOf,
  type Start,
  landMaps,
  startOf,
  landOf,
  measured,
  paintsOf,
} from "@gaia/land";
import {
  CATALOG,
  type Composed,
  type Plan,
  compose,
  judgeBy,
} from "@gaia/plan";
import { rememberedGround } from "../ground.ts";
import type { WorldOrder } from "../protocol.ts";
import type { Stood } from "../world.ts";
import { COVER } from "../records.ts";
import type { CoverCell } from "./cover.ts";
import { type View, viewOf } from "./overview.ts";
import { PALETTE_NAMES } from "./palettes.ts";
import { standOf } from "./standing.ts";

export interface PlanOrder extends Pick<
  WorldOrder,
  "graph" | "says" | "memory" | "brief"
> {
  readonly type: "plan";
}

export const planned = ({ graph, says, memory, brief }: PlanOrder): Composed =>
  compose(graph, CATALOG, judgeBy(graph, says), memory, brief);

export interface SurveyOrder {
  readonly type: "survey";
  readonly plan: Plan;
  /** The file with the ground of the project's last land, if this one follows from it (`ground.ts`). */
  readonly ground?: string;
}

export interface Surveyed {
  /** The plan as all threads need it. */
  readonly plan: LandPlan;
  readonly held: Measured;
  readonly stood: readonly Stood[];
  /** The squares that have earth in them, and how many waters there are. */
  readonly squares: readonly (readonly [i: number, j: number])[];
  readonly waters: number;
  readonly cover: readonly CoverCell[];
  readonly yards: readonly YardPlace[];
  readonly maps: LandMaps;
  readonly start: Start;
  readonly view: View;
}

/** The plan without the raster that nobody reads once the land is measured. */
function lighter({ ground, ...plan }: Plan): LandPlan {
  const { n, step, min } = ground.grid;
  return { ...plan, ground: { ...ground, grid: { n, step, min } } };
}

/** The cells of ground cover: a square of them over the land, and those of a beach that a person can walk down to. They are counted from the middle, so that the same grass grows on a land that has become wider. */
function coverCells(land: MeasuredLand): CoverCell[] {
  const { size } = land.plan;
  const most = Math.ceil(size / 2 / COVER);
  const n = 2 * most;
  const inner = Array.from({ length: n * n }, (_, k): CoverCell => {
    const [i, j] = [(k % n) - most, Math.floor(k / n) - most];
    return { i, j, x: (i + 0.5) * COVER, z: (j + 0.5) * COVER };
  });
  const bays = bayCells(land, COVER);
  return [
    ...inner,
    ...bays.map(({ gx, gz, x, z }) => ({ i: gx, j: gz, x, z })),
  ];
}

export function survey({ plan, ground }: SurveyOrder): Surveyed {
  const held = measured(plan, ground ? rememberedGround(ground) : undefined);
  const light = lighter(plan);
  const land = landOf(light, held);
  const { squares, waters } = paintsOf(land, new Parts());
  return {
    plan: light,
    held,
    stood: plan.placed.map((thing) => {
      const footing = footingOf(land, thing);
      return { thing, footing, stand: standOf(land, light, thing, footing) };
    }),
    squares,
    waters: waters.length,
    cover: coverCells(land),
    yards: held.yards.places,
    maps: landMaps(land, PALETTE_NAMES),
    start: startOf(land),
    view: viewOf(land),
  };
}
