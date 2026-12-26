import {
  type LandNode,
  LAND_WARP,
  divideLand,
  divideWithin,
  nearestRung,
  nearestSite,
  pastTheEdge,
  rung,
  warpPoint,
} from "@gaia/plan/ground";
import { describe, expect, it } from "vitest";

const isEast = (x: number): boolean => x > 0;
const LAND = { size: 200, aspect: 1.25 };

const leaf = (id: string, ground: number): LandNode => ({
  id,
  ground,
  children: [],
});
const tree = (ground: number): LandNode => ({
  id: "root",
  ground: 0,
  children: [
    { id: "app", ground: 0, children: [leaf("a", 900), leaf("b", ground)] },
    leaf("c", 3000),
  ],
});

describe("the ground", () => {
  it("ends where the outline says", () => {
    expect(pastTheEdge(LAND, 100, 0)).toBeCloseTo(0);
    expect(pastTheEdge(LAND, 0, 80)).toBeCloseTo(0);
    expect(pastTheEdge(LAND, 0, 0)).toBeLessThan(0);
    // The corners are round.
    expect(pastTheEdge(LAND, 99, 79)).toBeGreaterThan(0);
  });

  it("belongs to the nearest site, less how far that one reaches", () => {
    const [west, east] = [
      { x: -30, z: 0 },
      { x: 30, z: 0 },
    ];
    expect(nearestSite([west, east], -1, 0)).toBe(0);
    expect(nearestSite([west, { ...east, reach: 10 }], -1, 0)).toBe(1);
    // Far outside of all that is looked up quickly.
    expect(nearestSite([west, east], 5000, 0)).toBe(1);
  });

  it("is bent a little, and always the same way", () => {
    const most = LAND_WARP.amount + LAND_WARP.fine;
    for (const [x, z] of [
      [0, 0],
      [57, -31],
    ] as const) {
      const [wx, wz] = warpPoint(x, z);
      expect(warpPoint(x, z)).toEqual([wx, wz]);
      expect(Math.hypot(wx - x, wz - z)).toBeLessThan(1.5 * most);
    }
  });

  it("is divided by how much each needs, and what grows within its step moves nothing", () => {
    const { leaves } = divideLand(tree(900), LAND);
    const [a = 0, b = 0, c = 0] = leaves.map(({ ground }) => ground);
    expect(a / b).toBeCloseTo(1, 0);
    expect(c).toBeGreaterThan(a + b);
    expect(rung(900)).toBe(rung(930));
    expect(divideLand(tree(930), LAND).leaves).toEqual(leaves);
    expect(divideLand(tree(1800), LAND).leaves).not.toEqual(leaves);
  });

  it("is divided within a part of it as well", () => {
    const parts = divideWithin(tree(900), LAND, { step: 5, n: 40 }, isEast);
    expect(parts.map(({ id }) => id).toSorted()).toEqual(["a", "b", "c"]);
    for (const { sites } of parts) expect(sites.length).toBeGreaterThan(0);
  });

  it("goes by steps of a quarter", () => {
    expect(rung(0)).toBe(0);
    expect(rung(100)).toBeGreaterThanOrEqual(100);
    expect(rung(100)).toBeLessThan(125);
    expect(nearestRung(100) / 100).toBeGreaterThan(0.89);
    expect(nearestRung(100) / 100).toBeLessThan(1.12);
  });
});
