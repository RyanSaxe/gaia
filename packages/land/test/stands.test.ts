import { footingOf, groundUnder } from "@gaia/land";
import { slopeOf } from "@gaia/numbers";
import type { Placed } from "@gaia/plan";
import { describe, expect, it } from "vitest";

/** A slope that rises by a fifth toward x, from height 10 at the middle. */
const SLOPE = {
  height: (x: number): number => 10 + x * 0.2,
  normal: (): [number, number, number] => [-0.2, 1, 0],
};

const thing = (own: Partial<Placed>): Placed =>
  ({
    kind: "rock",
    seat: "company",
    stature: "hard",
    foot: 1,
    x: 5,
    z: 0,
    turn: 0,
    scale: 1,
    ...own,
  }) as Placed;

describe("things on a slope", () => {
  it("lean with it, all but houses", () => {
    const { y, lean } = footingOf(SLOPE, thing({}));
    expect(y).toBeCloseTo(11);
    expect(slopeOf(lean)[0]).toBeCloseTo(0.2, 2);
    expect(slopeOf(lean)[1]).toBeCloseTo(0, 2);
    expect(footingOf(SLOPE, thing({ stature: "walls" })).lean).toBe(0);
  });

  it("that are stiff lie so low that no end hangs in the air", () => {
    const bumpy = {
      ...SLOPE,
      height: (x: number): number => 10 + (Math.abs(x - 5) < 0.4 ? 0.3 : 0),
    };
    const { y } = footingOf(bumpy, thing({ seat: "garden" }));
    expect(y).toBeCloseTo(10);
  });

  it("seats terraced beds and towers level atop their retaining plinth on a slope", () => {
    for (const sample of [
      thing({ kind: "yardcraft", chosen: { kind: "dovecote" }, foot: 1.8 }),
      thing({
        kind: "wilding",
        stature: "full",
        chosen: { kind: "sunflower-scarecrow" },
        foot: 2.2,
      }),
      thing({ kind: "vegetables", seat: "garden", foot: 1.7 }),
    ]) {
      const { y, lean } = footingOf(SLOPE, sample);
      expect(lean).toBe(0);
      const lowEdge = SLOPE.height(sample.x - sample.foot * 0.72);
      expect(y - lowEdge).toBeGreaterThanOrEqual(0);
      expect(y - lowEdge).toBeLessThanOrEqual(0.85);
    }
  });

  it("know the ground from their own middle, turned as they are", () => {
    const house = thing({ stature: "walls", turn: Math.PI / 2, scale: 2 });
    const footing = footingOf(SLOPE, house);
    const { height } = groundUnder(SLOPE, house, footing);
    // Two meters of the house along z are four of the world along x.
    expect(height(0, 2) - height(0, 0)).toBeCloseTo((4 * 0.2) / 2);
    expect(height(0, 0) * 2 + footing.y).toBeCloseTo(11);
  });
});
