// What is measured of a painted land once, for all threads.

import type { Plan } from "@gaia/plan";
import {
  type GroundTables,
  type Land,
  type LandPlan,
  groundTables,
  landFrom,
} from "./relief/land.ts";
import { allShared } from "./relief/shared.ts";
import { type Waterside, watersideOf } from "./relief/waterside.ts";

/** Everything that is measured once. Its large tables lie in shared memory, so it can be posted to any thread. */
export interface Measured extends GroundTables {
  /** What stands at the edges of the water. */
  readonly waterside: Waterside;
}

/** A land with all that was measured of it. */
export interface MeasuredLand extends Land {
  readonly held: Measured;
}

/** Measures the land of a plan. One thread does this, and hands it to all others. */
export function measured(plan: Plan): Measured {
  const tables = groundTables(plan);
  const land = landFrom(plan, tables);
  return { ...tables, waterside: allShared(watersideOf(land)) };
}

/** The land of a plan, as any thread has it at once. */
export const landOf = (plan: LandPlan, held: Measured): MeasuredLand => ({
  ...landFrom(plan, held),
  held,
});
