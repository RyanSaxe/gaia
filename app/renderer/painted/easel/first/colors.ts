// The colors of a land that nobody has built yet. The plan says how every house, tree
// and landmark will be made, and these are the ramps that their makers will take.

import { clamp, smooth } from "@gaia/numbers";
import type { Placed } from "@gaia/plan";
import { PALETTES, type Ramp } from "@gaia/palettes";
import { lightnessOf } from "../map/pixels.ts";

export type Country = keyof typeof PALETTES;
/** Every country, in the order in which the builder counts them. */
export const COUNTRIES = Object.keys(PALETTES) as readonly Country[];

/** Red, green and blue from 0 to 1. */
export type Color = readonly [r: number, g: number, b: number];

/** A ramp's color from shade, 0, to light, 1. */
export function colorIn(country: Country, ramp: Ramp, tone: number): Color {
  const colors: readonly number[] = PALETTES[country][ramp];
  const at = Math.max(0, Math.min(1, tone)) * (colors.length - 1);
  const i = Math.min(colors.length - 2, Math.floor(at));
  const part = (shift: number): number => {
    const from = ((colors[i] as number) >> shift) & 255;
    const to = ((colors[i + 1] as number) >> shift) & 255;
    return (from + (to - from) * (at - i)) / 255;
  };
  return [part(16), part(8), part(0)];
}

export const mixed = (from: Color, to: Color, share: number): Color => [
  from[0] + (to[0] - from[0]) * share,
  from[1] + (to[1] - from[1]) * share,
  from[2] + (to[2] - from[2]) * share,
];

/** How much richer the green of meadows and woods is from the air. */
const RICH = 1.35;
/** From the air meadows and woods are greener than their blades and leaves: many shades run into one. */
export function fresh([r, g, b]: Color): Color {
  const light = lightnessOf(r, g, b);
  const more = (v: number): number => clamp(light + (v - light) * RICH);
  return [more(r) * 0.92, more(g), more(b)];
}

/** The sun warms what is light. */
export function sunny([r, g, b]: Color, tone: number): Color {
  const warm = 0.07 * smooth(0.45, 0.85, tone);
  return [clamp(r + warm), g, clamp(b - warm)];
}

interface Coat {
  readonly dark: Ramp;
  readonly light: Ramp;
}
const HOMES: Readonly<Record<string, Coat>> = {
  thatch: { dark: "thatch", light: "white" },
  halftimber: { dark: "clay", light: "cream" },
  shingle: { dark: "timber", light: "cream" },
  slate: { dark: "slate", light: "stone" },
  turf: { dark: "lawn", light: "bark" },
  villa: { dark: "clay", light: "ochre" },
};
const ROOFS: Readonly<Record<string, Ramp>> = {
  slate: "lead",
  tile: "clay",
  thatch: "thatch",
};
const STONES: Readonly<Record<string, Ramp>> = {
  honey: "ochre",
  silver: "lead",
  chalk: "white",
  rose: "rosy",
};
const LEAVES: Readonly<Record<string, Ramp>> = {
  birch: "birch",
  lime: "crown",
  thorn: "crown",
  maple: "moss",
  beech: "leaf",
  blossom: "blossom",
  elder: "leaf",
  pine: "blue",
  cedar: "blue",
  fir: "blue",
};

const WORKING: Readonly<Record<string, Coat>> = {
  watermill: { dark: "slate", light: "stone" },
  greenhouse: { dark: "blue", light: "white" },
  lighthouse: { dark: "clay", light: "white" },
  observatory: { dark: "lead", light: "cream" },
  workshop: { dark: "clay", light: "timber" },
  granary: { dark: "thatch", light: "ochre" },
  windmill: { dark: "slate", light: "white" },
  "bell-tower": { dark: "slate", light: "ochre" },
  archive: { dark: "lead", light: "cream" },
};
const CIVIC: Readonly<Record<string, Coat>> = {
  "market-stall": { dark: "clay", light: "cream" },
  gazebo: { dark: "timber", light: "white" },
  fountain: { dark: "stone", light: "white" },
  "covered-bridge": { dark: "timber", light: "stone" },
  abbey: { dark: "lead", light: "stone" },
  sundial: { dark: "ochre", light: "cream" },
  "aqueduct-arch": { dark: "stone", light: "ochre" },
};

const USUAL: Coat = { dark: "clay", light: "cream" };

/** What a table says of an answer, if there is one. */
const told = <Told>(
  table: Readonly<Record<string, Told>>,
  answer: string | undefined,
): Told | undefined => (answer === undefined ? undefined : table[answer]);

const BY_KIND: Readonly<Record<string, Readonly<Record<string, Coat>>>> = {
  working: WORKING,
  civic: CIVIC,
};

/** The ramps of a thing: of a roof and a lit wall, or of a crown. */
function coatOf({ kind, chosen }: Pick<Placed, "kind" | "chosen">): Coat {
  if (kind === "home") return told(HOMES, chosen.tradition) ?? USUAL;
  const named = BY_KIND[kind];
  if (named !== undefined) return told(named, chosen.kind) ?? USUAL;
  if (kind === "landmark") {
    return {
      dark: told(ROOFS, chosen.roof) ?? USUAL.dark,
      light: told(STONES, chosen.stone) ?? USUAL.light,
    };
  }
  const leaves = told(LEAVES, chosen.species) ?? "oak";
  return { dark: leaves, light: leaves };
}

/** Where on its ramp each color lies: a roof and a lit wall, or a crown's shade and its light. */
const TONES = {
  built: { dark: 0.52, light: 0.74 },
  tree: { dark: 0.52, light: 0.82 },
} as const;

/** The two colors of a thing: its roof and its lit wall, or the shade and the light of its crown. */
export function colorsOf(
  thing: Pick<Placed, "kind" | "chosen">,
  country: Country,
): { readonly dark: Color; readonly light: Color } {
  const { dark, light } = coatOf(thing);
  const isTree = thing.kind === "tree";
  const tones = TONES[isTree ? "tree" : "built"];
  const shade = colorIn(country, dark, tones.dark);
  const lit = colorIn(country, light, tones.light);
  if (!isTree) return { dark: shade, light: lit };
  return { dark: fresh(shade), light: sunny(fresh(lit), tones.light) };
}
