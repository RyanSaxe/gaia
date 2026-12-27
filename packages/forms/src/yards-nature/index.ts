// Yard craft and richer nature fixtures: vine pergola, stone dovecote, brick
// oven with oak barrels, golden haystack & handcart, orchard trellis row,
// bamboo grove, mossy fallen hollow log, sunflower patch & scarecrow, cypress
// windbreak row, fairy mushroom ring, and stratified chalk outcrop.

import type { Stream } from "@gaia/numbers";
import type { Age, Form, Weight } from "../form.ts";
import type { Parts } from "../paint/paint.ts";
import { type BambooGroveAsked, bambooGrove } from "./bamboo-grove.ts";
import { type BrickOvenAsked, brickOven } from "./brick-oven.ts";
import { type ChalkOutcropAsked, chalkOutcrop } from "./chalk-outcrop.ts";
import { type CypressRowAsked, cypressRow } from "./cypress-row.ts";
import { type DovecoteAsked, dovecote } from "./dovecote.ts";
import { type HaystackAsked, haystack } from "./haystack.ts";
import { type HollowLogAsked, hollowLog } from "./hollow-log.ts";
import { type MushroomRingAsked, mushroomRing } from "./mushroom-ring.ts";
import { type PergolaAsked, pergola } from "./pergola.ts";
import {
  type SunflowerScarecrowAsked,
  sunflowerScarecrow,
} from "./sunflower-scarecrow.ts";
import { type TrellisRowAsked, trellisRow } from "./trellis-row.ts";

export {
  type BambooGroveAsked,
  type BrickOvenAsked,
  type ChalkOutcropAsked,
  type CypressRowAsked,
  type DovecoteAsked,
  type HaystackAsked,
  type HollowLogAsked,
  type MushroomRingAsked,
  type PergolaAsked,
  type SunflowerScarecrowAsked,
  type TrellisRowAsked,
  bambooGrove,
  brickOven,
  chalkOutcrop,
  cypressRow,
  dovecote,
  haystack,
  hollowLog,
  mushroomRing,
  pergola,
  sunflowerScarecrow,
  trellisRow,
};

const YARDS_NATURE = {
  pergola,
  dovecote,
  "brick-oven": brickOven,
  haystack,
  "trellis-row": trellisRow,
  "bamboo-grove": bambooGrove,
  "hollow-log": hollowLog,
  "sunflower-scarecrow": sunflowerScarecrow,
  "cypress-row": cypressRow,
  "mushroom-ring": mushroomRing,
  "chalk-outcrop": chalkOutcrop,
} as const;

export type YardNatureKind = keyof typeof YARDS_NATURE;

export interface YardNatureAsked {
  readonly form: YardNatureKind;
  readonly weight: Weight;
  readonly age: Age;
  readonly rand: Stream;
}

/** Dispatches any yard-craft or richer-nature fixture by kind. */
export function yardNature(asked: YardNatureAsked, parts: Parts): Form {
  return YARDS_NATURE[asked.form](asked, parts);
}
