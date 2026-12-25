import { type Marks, PER_MARK, Parts, crowns } from "@gaia/forms";
import type { Vec3 } from "@gaia/numbers";
import { describe, expect, it } from "vitest";

const GROUND = {
  height: (x: number): number => 2 + 0.1 * x,
  normal: (): Vec3 => [0, 1, 0],
  tone: (): number => -0.1,
  onPath: (): number => 0,
};
const AT = { x: 4, z: -3 };

/** Every third number, from the second on: heights, of places or of marks. */
const heights = (of: ArrayLike<number>, step = 3): number[] =>
  Array.from(of).filter((_, i) => i % step === 1);
const low = (of: readonly number[]): number =>
  of.reduce((a, b) => Math.min(a, b));
const high = (of: readonly number[]): number =>
  of.reduce((a, b) => Math.max(a, b));
const tops = (bag: Marks): number[] => heights(bag.numbers, PER_MARK);

/** How much wood a family of birches has. */
const grown = (stems: number): number =>
  crowns.birches(5, GROUND, { ...AT, h: 9, stems, leaves: 500 }, new Parts())
    .wood.rows.length;

describe("whole trees", () => {
  it.each(["oak", "lime", "poplar"] as const)(
    "root %s in its ground and hold its crown above a person",
    (kind) => {
      const asked = { ...AT, kind, leaves: 3000 };
      const [small, large] = [0.6, 1.2].map((scale) => {
        const { wood, bags } = crowns.crownTree(
          5,
          GROUND,
          { ...asked, scale },
          new Parts(),
        );
        const foot = GROUND.height(AT.x);
        expect(low(heights(wood.positions))).toBeLessThan(foot);
        expect(low(tops(bags.canopy))).toBeGreaterThan(foot + 1.5 * scale);
        return high(tops(bags.canopy)) - foot;
      }) as [number, number];
      expect(large / small).toBeCloseTo(2, 0);
    },
  );

  it("grow as many birches from one foot as were asked for", () => {
    expect(grown(3)).toBeGreaterThan(grown(1) * 2.5);
  });
});
