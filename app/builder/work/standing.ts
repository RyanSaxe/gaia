// How a thing of the plan stands: turned, leaning, and in the colors of a country.

import { hashOf } from "@gaia/forms";
import type { Footing, Land, LandPlan } from "@gaia/land";
import { clamp, slopeOf } from "@gaia/numbers";
import type { Blend, Stand } from "@gaia/pieces";
import { type Placed, bornAs } from "@gaia/plan";
import { paletteNumber, regionPalette } from "./palettes.ts";

/** Plants are painted for light from one side, so none turns farther than this from it, in radians. */
const PLANTS = 0.6;
/** Two pi to seven places. The turns are chosen with this number, and a longer one would change them. */
const ROUND = 6.283_185_3;

/** Plants and what is as low as they are turn only a little. */
function yawOf({ kind, stature, turn }: Placed): number {
  const isPlant = stature === "low" || stature === "full" || kind === "tree";
  if (!isPlant) return turn;
  const share = (((turn / ROUND) % 1) + 1) % 1;
  return (share - 0.5) * 2 * PLANTS;
}

/** A house takes the colors of its region. What lies low blends like the ground, and a tree takes one side or the other. */
function colorsOf(
  land: Pick<Land, "paletteMixAt">,
  plan: LandPlan,
  { stature, region, entity, x, z }: Placed,
): Blend {
  const { a, b, weight } = land.paletteMixAt(x, z);
  const share = clamp(weight);
  if (stature === "walls") {
    const own = regionPalette(plan, region);
    return [own, own, 0];
  }
  if (stature !== "crown") return [paletteNumber(a), paletteNumber(b), share];
  const own = paletteNumber(hashOf(bornAs(entity)) / 2 ** 32 < share ? b : a);
  return [own, own, 0];
}

export const standOf = (
  land: Pick<Land, "paletteMixAt">,
  plan: LandPlan,
  thing: Placed,
  { y, lean }: Footing,
): Stand & { readonly colors: Blend } => ({
  at: [thing.x, y, thing.z],
  yaw: yawOf(thing),
  scale: thing.scale,
  lean: slopeOf(lean),
  colors: colorsOf(land, plan, thing),
});
