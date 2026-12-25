import { type Colors, tinted } from "./colors.ts";
import { RAMPS, type Ramp, type Ramps } from "./country.ts";
import { FOREST } from "./forest.ts";
import { GARDEN } from "./garden.ts";
import { HILL } from "./hill.ts";
import { LAKE } from "./lake.ts";
import { MOOR } from "./moor.ts";
import { ORCHARD } from "./orchard.ts";

export type { Colors, Ramp, Ramps };
export { RAMPS };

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

/** What the light at noon does to shades and to lights, by red, green and blue. */
const COOL = [1, 1, 1] as const;
const WARM = [1.03, 1, 0.94] as const;

/** The ramps of a country as they look at noon. */
export const rampsAtNoon = (country: Country): Ramps =>
  Object.fromEntries(
    RAMPS.map((name) => [name, tinted(PALETTES[country][name], COOL, WARM)]),
  ) as Ramps;
