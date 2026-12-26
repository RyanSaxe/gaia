import { expect, it } from "vitest";
import { freeNear } from "./free.ts";
import type { Ground } from "./ground.ts";

/** Level land with a house, a pond behind it, and its end 30 meters to the left. */
const LAND: Ground = {
  floor: (_, z) => (z > 8 ? -3 : 0),
  water: (_, z) => (z > 8 ? 0 : undefined),
  adrift: () => 0,
  beyond: (x) => -x - 30,
  clear: (x, z) =>
    Math.abs(x) < 5 && Math.abs(z) < 4
      ? { x: 5 * (Math.sign(x) || 1), z, lift: 0 }
      : { x, z, lift: 0 },
  wall: (x, z) => ({ x, z }),
  isWalled: () => false,
};

it("somebody stays where they are if nothing stands there now", () => {
  const here = { x: 12, z: -3 };
  expect(freeNear(LAND, here, 1)).toBe(here);
});

it("somebody in whose place a house stands now is out on the nearest free ground, along the way they were looking", () => {
  const free = freeNear(LAND, { x: 0, z: 1 }, 0);
  expect(free?.x).toBeCloseTo(0);
  expect(free?.z).toBeGreaterThanOrEqual(4);
  expect(free?.z).toBeLessThan(4.5);
});

it("nobody is set down in deep water", () => {
  const free = freeNear(LAND, { x: 0, z: 3.9 }, Math.PI / 2);
  expect(free?.z).toBeLessThan(8);
});

it("somebody is back on the land when it became smaller, and nowhere if it is too far away", () => {
  expect(freeNear(LAND, { x: -40, z: 0 }, 0)?.x).toBeGreaterThan(-32);
  expect(freeNear(LAND, { x: -200, z: 0 }, 0)).toBeUndefined();
});
