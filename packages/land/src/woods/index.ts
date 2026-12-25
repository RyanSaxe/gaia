// The country past the land's edge: hedges, groves and long grass in the first
// meadows, then forests to where the painted ranges take over. Nobody walks there.

import type { Paint, Parts } from "@gaia/forms";
import { drawsFrom } from "@gaia/numbers";
import type { Land } from "../relief/land.ts";
import { canopyOn, massOf } from "./canopy.ts";
import { Country } from "./country.ts";
import { hedgesOn, passagesOn } from "./fields.ts";
import { nurseryOf } from "./nursery.ts";
import { Planting } from "./planting.ts";
import { standsOn } from "./stands.ts";

/** Paints the woods and meadows on the hills past the land's edge. */
export function farWoodsOn(land: Land, parts: Parts): Paint {
  const { seed } = land.plan;
  const country = new Country(land);
  const mass = massOf(country);
  const draw = drawsFrom(seed + 5);
  const planting = new Planting(country, nurseryOf(seed), draw, parts);
  planting.paint.washes.push(mass);
  standsOn(planting);
  hedgesOn(planting);
  passagesOn(planting);
  canopyOn(planting);
  planting.done();
  return planting.paint;
}
