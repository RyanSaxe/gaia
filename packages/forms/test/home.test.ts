import {
  type Growth,
  type HomePlan,
  TRADITIONS,
  type Weight,
  planHome,
} from "@gaia/forms";
import { streamOf, totalOf } from "@gaia/numbers";
import { describe, expect, it } from "vitest";

const GROWTHS = [
  "gathered",
  "strung",
  "elbow",
  "climbed",
] as const satisfies readonly Growth[];
const WEIGHTS = [0, 1, 2, 3, 4] as const satisfies readonly Weight[];
const WAYS = Object.values(TRADITIONS).flatMap((tradition) =>
  GROWTHS.map((growth) => ({ tradition, growth })),
);

const plansOf = (seed: string): HomePlan[] =>
  WAYS.flatMap(({ tradition, growth }) =>
    WEIGHTS.map((weight) =>
      planHome(streamOf(seed), weight, growth, tradition),
    ),
  );

const isIndoors = ({ volumes }: HomePlan, x: number, z: number): boolean =>
  volumes.some((v) => v.covers(x, z));

/** The ground a home covers, in square meters. */
const groundOf = (plan: HomePlan): number => {
  const steps = Array.from({ length: 160 }, (_, i) => (i - 80) / 2);
  const covered = steps.map(
    (x) => steps.filter((z) => isIndoors(plan, x, z)).length,
  );
  return totalOf(covered) / 4;
};

describe("plans of homes", () => {
  it("open their door to the garden, under their porch", () => {
    for (const plan of ["one", "two", "three"].flatMap(plansOf)) {
      const { door, porch } = plan;
      expect(isIndoors(plan, door.x, door.z - 0.2)).toBe(true);
      expect(isIndoors(plan, door.x, door.z + 0.6)).toBe(false);
      if (porch === undefined) continue;
      expect(door.x).toBeGreaterThan(porch.x0);
      expect(door.x).toBeLessThan(porch.x1);
      expect(porch.front).toBeGreaterThan(door.z);
    }
  });

  it("cover more ground the more a home weighs", () => {
    for (const { tradition, growth } of WAYS) {
      const grounds = WEIGHTS.map((weight) =>
        groundOf(planHome(streamOf("a home"), weight, growth, tradition)),
      );
      expect([...new Set(grounds)].toSorted((a, b) => a - b)).toEqual(grounds);
    }
  });

  it("are the same whenever they are drawn", () => {
    expect(plansOf("a home")).toEqual(plansOf("a home"));
    expect(plansOf("another")).not.toEqual(plansOf("a home"));
  });
});
