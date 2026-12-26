// The color of the lakes and brooks. All of them share the palette of one region, the one
// under the middle of all water. A new pond moves that middle, so the palette is
// remembered with the land, or a blue lake would turn green one day.

import type { WaterKept } from "@gaia/plan";
import { PALETTE_NAMES } from "./work/palettes.ts";

/** The palette that the waters keep, by its name, if they don't choose. For the plan they chose it by they would choose it again, and that world must not get another name. */
export function keptWater(
  had: WaterKept | undefined,
  plan: string,
): { readonly water?: string } {
  if (had === undefined || had.plan === plan) return {};
  return PALETTE_NAMES.includes(had.palette) ? { water: had.palette } : {};
}

/** What to remember once a world is painted. `palette` is that of its waters, if it was painted now and has any, and `plan` the name of its plan. */
export function waterAfter(
  had: WaterKept | undefined,
  palette?: string,
  plan = "",
): { readonly water?: WaterKept } {
  if (palette === undefined || palette === had?.palette) {
    return had === undefined ? {} : { water: had };
  }
  return { water: { palette, plan } };
}
