import type { Ramps } from "./country.ts";
import { FOREST } from "./forest.ts";
import { GARDEN } from "./garden.ts";
import { HILL } from "./hill.ts";
import { LAKE } from "./lake.ts";
import { MOOR } from "./moor.ts";
import { ORCHARD } from "./orchard.ts";

/** The six countries of a painted world. */
export const PALETTES = {
  garden: GARDEN,
  forest: FOREST,
  moor: MOOR,
  orchard: ORCHARD,
  lake: LAKE,
  hill: HILL,
} as const satisfies Readonly<Record<string, Ramps>>;
export type Country = keyof typeof PALETTES;

/** Every country in the order in which files and shaders count them. */
export const COUNTRIES = Object.keys(PALETTES) as readonly Country[];
