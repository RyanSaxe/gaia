// The light that things are painted for. The sun stands on the same side all day,
// because parts paint their lit sides once, so an hour may change without building
// anything again.

import { type Vec3, dot, smooth } from "@gaia/numbers";
import { normalized } from "./turns.ts";

/** The way to the sun at noon. */
export const SUN = normalized([-0.58, 0.64, 0.52]);

/** Where a rounded mass of leaves turns its lit side. */
export const SUNUP = normalized([SUN[0], SUN[1] + 0.55, SUN[2]]);

/** The names of the ramps every palette fills with colors of its own. A mark keeps its ramp by number, which is its place in this list. */
const RAMPS = [
  "leaf",
  "deep",
  "blue",
  "ivy",
  "moss",
  "crown",
  "oak",
  "birch",
  "woods",
  "mist",
  "lawn",
  "canna",
  "soil",
  "ochre",
  "cream",
  "rosy",
  "earth",
  "clay",
  "slate",
  "timber",
  "white",
  "bark",
  "stone",
  "glass",
  "dark",
  "rose",
  "coral",
  "sun",
  "gold",
  "lily",
  "daisy",
  "violet",
  "sky",
  "water",
  "foam",
  "straw",
  "wild",
  "rust",
  "lichen",
  "bone",
  "blossom",
  "lamp",
  "lead",
  "thatch",
  "room",
  "glassHigh",
  "glassLow",
  "poppy",
] as const;
type Ramp = (typeof RAMPS)[number];

/** Every ramp's number, by its name. */
export const R = Object.fromEntries(
  RAMPS.map((name, i) => [name, i]),
) as Readonly<Record<Ramp, number>>;

/** How much of the full sun a face takes that looks `to` it, and whether it is lit at all. */
export const fullness = (to: number): number =>
  0.73 * Math.min(1, Math.max(0, to * 0.66 + 0.34));
export const litness = (to: number): number => smooth(-0.04, 0.12, to);

/** What reaches a face from the sky alone. */
export const skylight = (n: Vec3): number => 0.27 * (0.72 + 0.28 * n[1]);

/** How much of the light at noon a face takes, before its openness. */
export function taken(n: Vec3): number {
  const to = dot(n, SUN);
  return skylight(n) + fullness(to) * (0.06 + 0.94 * litness(to));
}
