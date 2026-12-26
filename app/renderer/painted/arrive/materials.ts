// What a house is made of, by the ramps that its builder painted it from.

import type { Dyes } from "@gaia/draw";
import type { Ramp } from "@gaia/palettes";
import { MATERIALS, type Material } from "./seen.ts";

const PAINTED: Readonly<Record<Exclude<Material, "other">, readonly Ramp[]>> = {
  wall: ["ochre", "cream", "rosy"],
  red: ["clay", "slate", "thatch"],
  wood: ["timber"],
  glass: ["glass", "glassHigh", "glassLow", "dark", "room", "lead"],
  white: ["white", "bone"],
  stone: ["stone", "lichen"],
  bright: [
    "rose",
    "coral",
    "sun",
    "gold",
    "lily",
    "daisy",
    "violet",
    "blossom",
    "poppy",
  ],
};

/** The dye of each ramp is the number of its material in `MATERIALS`. */
export const MATERIAL_DYES: Dyes = Object.fromEntries(
  MATERIALS.flatMap((material, dye) =>
    material === "other" ? [] : PAINTED[material].map((ramp) => [ramp, dye]),
  ),
);
