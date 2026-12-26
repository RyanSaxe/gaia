import { type Direction, lightAt } from "@gaia/sky";
import { describe, expect, it } from "vitest";

const alike = (a: Direction, b: Direction): number =>
  a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const EVERY_QUARTER_MINUTE = Array.from(
  { length: 24 * 240 + 1 },
  (_, i) => i / 240,
);

describe("the light of a day", () => {
  it("changes hands only while nothing casts a shadow", () => {
    const lights = EVERY_QUARTER_MINUTE.map(lightAt);
    const jumps = lights.filter((now, i) => {
      const before = lights[i - 1] ?? now;
      const isSeen = Math.max(now.cast, before.cast) > 0.02;
      return isSeen && alike(now.from, before.from) < 0.999;
    });
    expect(jumps).toEqual([]);
  });

  it("comes from where the sun or the moon is seen when it is strong", () => {
    const close = Math.cos((5 * Math.PI) / 180);
    for (const hour of EVERY_QUARTER_MINUTE) {
      const { from, sun, moon, sunlight, moonlight } = lightAt(hour);
      if (sunlight > 0.99) expect(alike(from, sun)).toBeGreaterThan(close);
      if (moonlight > 0.99) expect(alike(from, moon)).toBeGreaterThan(close);
    }
  });
});
