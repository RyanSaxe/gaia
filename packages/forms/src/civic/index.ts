// Plot-scale civic structures: market stalls, gazebos, village fountains,
// covered bridges, ruined Gothic abbeys, sundial plinths, and aqueduct arches.

import type { Form } from "../form.ts";
import type { Parts } from "../paint/paint.ts";
import { type AbbeyAsked, abbey } from "./abbey.ts";
import { type AqueductArchAsked, aqueductArch } from "./aqueduct-arch.ts";
import { type CoveredBridgeAsked, coveredBridge } from "./covered-bridge.ts";
import { type FountainAsked, fountain } from "./fountain.ts";
import { type GazeboAsked, gazebo } from "./gazebo.ts";
import { type MarketStallAsked, marketStall } from "./market-stall.ts";
import type { CivicBaseAsked } from "./shared.ts";
import { type SundialAsked, sundial } from "./sundial.ts";

export {
  type AbbeyAsked,
  type AqueductArchAsked,
  type CivicBaseAsked,
  type CoveredBridgeAsked,
  type FountainAsked,
  type GazeboAsked,
  type MarketStallAsked,
  type SundialAsked,
  abbey,
  aqueductArch,
  coveredBridge,
  fountain,
  gazebo,
  marketStall,
  sundial,
};

const CIVIC_BUILDERS = {
  "market-stall": marketStall,
  gazebo,
  fountain,
  "covered-bridge": coveredBridge,
  abbey,
  sundial,
  "aqueduct-arch": aqueductArch,
} as const;

export const CIVIC_FORMS = Object.keys(
  CIVIC_BUILDERS,
) as readonly (keyof typeof CIVIC_BUILDERS)[];

export type CivicForm = keyof typeof CIVIC_BUILDERS;

export interface CivicAsked extends CivicBaseAsked {
  readonly form: CivicForm;
}

/** Dispatches any of the 7 plot-scale civic structures by form name. */
export function civic(asked: CivicAsked, parts: Parts): Form {
  return CIVIC_BUILDERS[asked.form](asked, parts);
}
