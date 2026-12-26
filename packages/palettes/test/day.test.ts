import {
  type Air,
  COUNTRIES,
  DAY_SECONDS,
  Day,
  TIMES,
  airAt,
  airBetween,
  failingAir,
} from "@gaia/palettes";
import { describe, expect, it } from "vitest";

type Tree = number | readonly Tree[] | { readonly [name: string]: Tree };
const numbersIn = (of: Tree): number[] =>
  typeof of === "number" ? [of] : Object.values(of).flatMap(numbersIn);
const largestStep = (a: Air, b: Air): number => {
  const before = numbersIn(a as unknown as Tree);
  return Math.max(
    ...numbersIn(b as unknown as Tree).map((v, i) =>
      Math.abs(v - (before[i] as number)),
    ),
  );
};

const spread = ({ air }: Air): number => Math.max(...air) - Math.min(...air);

describe("the air of a country", () => {
  it.each(COUNTRIES)(
    "never steps from minute to minute in the %s",
    (country) => {
      let before = airAt(country, 0);
      for (let minute = 1; minute <= 24 * 60; minute++) {
        const now = airAt(country, minute / 60);
        expect(largestStep(before, now)).toBeLessThan(0.02);
        before = now;
      }
    },
  );

  it("is the same whichever of two neighbors is named first where they have equal shares", () => {
    const [a, b] = [
      airBetween(["moor", "hill", 0.5], 17),
      airBetween(["hill", "moor", 0.5], 17),
    ];
    expect(largestStep(a, b)).toBeLessThan(1e-12);
  });

  it("is thicker and grayer where the land has failed, and stays as it is on green land", () => {
    const air = airAt("forest", 12);
    expect(largestStep(air, failingAir(air, 0))).toBe(0);
    const failing = failingAir(air, 1);
    expect(failing.airK).toBeGreaterThan(air.airK);
    expect(spread(failing)).toBeLessThan(spread(air));
  });
});

describe("a day", () => {
  it("lights the lamps between dusk and dawn alone", () => {
    const lit = TIMES.filter(([clock]) => airAt("garden", clock).lamps === 1);
    expect(new Set(lit.map(([, hour]) => hour))).toEqual(
      new Set(["night", "blue", "dusk"]),
    );
  });

  it("comes round in its own length, and a pinned one stands still while the wind blows on", () => {
    const day = new Day(6);
    const pinned = new Day(18, { isPinned: true });
    for (let hour = 0; hour < 24; hour++) {
      day.advance(DAY_SECONDS / 24);
      pinned.advance(DAY_SECONDS / 24);
    }
    expect(day.clock).toBeCloseTo(6, 6);
    expect(pinned.clock).toBe(18);
    expect(pinned.seconds).toBe(DAY_SECONDS);
  });
});
