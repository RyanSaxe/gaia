import type { LandPlan } from "@gaia/land";
import { PALETTES } from "@gaia/palettes";

const NUMBERS = new Map(Object.keys(PALETTES).map((name, i) => [name, i]));

/** The number by which all files name a palette. */
export function paletteNumber(name: string): number {
  const number = NUMBERS.get(name);
  if (number === undefined) throw new Error(`There is no palette ${name}.`);
  return number;
}

export function regionPalette(
  { regions }: Pick<LandPlan, "regions">,
  region: number,
): number {
  const own = regions[region];
  if (own === undefined) throw new Error(`There is no region ${region}.`);
  return paletteNumber(own.palette);
}
