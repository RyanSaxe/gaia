import {
  COUNTRIES,
  type Colors,
  PALETTES,
  RAMPS,
  STATES,
  TABLE_BYTES,
  type State,
  rampsAt,
  writeRamps,
} from "@gaia/palettes";
import { describe, expect, it } from "vitest";

const partsOf = (color: number): number[] => [
  color >> 16,
  (color >> 8) & 255,
  color & 255,
];
const brightness = (color: number): number => {
  const [r = 0, g = 0, b = 0] = partsOf(color);
  return 0.3 * r + 0.59 * g + 0.11 * b;
};
const vividness = (color: number): number =>
  Math.max(...partsOf(color)) - Math.min(...partsOf(color));

const isRising = (colors: Colors): boolean =>
  colors
    .map(brightness)
    .every((v, i, all) => i === 0 || v > (all[i - 1] as number));

/** The mean over the middle of a ramp, where most paint is. */
const middle = (colors: Colors, of: (color: number) => number): number =>
  colors.slice(1, 5).reduce((sum, color) => sum + of(color), 0) / 4;

describe.each(COUNTRIES)("the palette of the %s", (country) => {
  it("grows lighter from shade to light, with six colors for every ramp", () => {
    const ramps = rampsAt(country, "noon");
    expect(RAMPS.filter((name) => !isRising(ramps[name]))).toEqual([]);
    const counts = RAMPS.map((name) => PALETTES[country][name].length);
    expect(new Set(counts)).toEqual(new Set([6]));
  });

  it("keeps timber darker than roof and roof darker than wall where a house is neglected", () => {
    for (const state of ["dry", "failed"] satisfies State[]) {
      const ramps = rampsAt(country, "noon", state);
      const [timber, cream] = [ramps.timber, ramps.cream].map((colors) =>
        middle(colors, brightness),
      );
      for (const roof of [ramps.clay, ramps.thatch]) {
        expect(middle(roof, brightness)).toBeGreaterThan(timber as number);
        expect(middle(roof, brightness)).toBeLessThan(cream as number);
      }
    }
  });

  it("is pale and gray where land has failed, and nothing there turns black", () => {
    const green = rampsAt(country, "noon");
    const failed = rampsAt(country, "noon", "failed");
    expect(middle(failed.lawn, vividness)).toBeLessThan(
      0.5 * middle(green.lawn, vividness),
    );
    const dark = RAMPS.filter(
      (name) =>
        middle(failed[name], brightness) <
        0.8 * middle(green[name], brightness),
    );
    expect(dark).toEqual([]);
  });

  it("passes through a day without a step that an eye could see", () => {
    for (const state of STATES) {
      const [before, now] = [0, 0].map(() => new Uint8Array(TABLE_BYTES)) as [
        Uint8Array,
        Uint8Array,
      ];
      writeRamps(before, country, state, 0);
      let most = 0;
      for (let minute = 1; minute <= 24 * 60; minute += 1) {
        writeRamps(now, country, state, minute / 60);
        for (let i = 0; i < now.length; i += 97) {
          const step = Math.abs((now[i] as number) - (before[i] as number));
          most = Math.max(most, step);
        }
        before.set(now);
      }
      expect(most).toBeLessThanOrEqual(3);
    }
  });
});
