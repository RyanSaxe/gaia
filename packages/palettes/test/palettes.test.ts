import { type Colors, PALETTES, RAMPS, rampsAtNoon } from "@gaia/palettes";
import { describe, expect, it } from "vitest";

const COUNTRIES = Object.keys(PALETTES) as (keyof typeof PALETTES)[];

const brightness = (color: number): number =>
  0.3 * (color >> 16) + 0.59 * ((color >> 8) & 255) + 0.11 * (color & 255);

const isRising = (colors: Colors): boolean =>
  colors
    .map(brightness)
    .every((v, i, all) => i === 0 || v > (all[i - 1] as number));

describe("palettes", () => {
  it.each(COUNTRIES)(
    "grow lighter from shade to light in the %s",
    (country) => {
      const ramps = rampsAtNoon(country);
      const falling = RAMPS.filter((name) => !isRising(ramps[name]));
      expect(falling).toEqual([]);
    },
  );

  it.each(COUNTRIES)("have six colors for every ramp in the %s", (country) => {
    const counts = RAMPS.map((name) => PALETTES[country][name].length);
    expect(new Set(counts)).toEqual(new Set([6]));
  });
});
