import { expect, it } from "vitest";
import { remembered } from "./heights.ts";

const hill = (x: number, z: number): number =>
  9 * Math.sin(x / 40) * Math.cos(z / 55);

it("gives the heights of the land and of the hills round it", () => {
  const height = remembered(hill, 300);
  for (const [x, z] of [
    [0, 0],
    [-131.3, 77.7],
    [150, -150],
  ] as const) {
    expect(height(x, z)).toBeCloseTo(hill(x, z), 1);
  }
  expect(Math.abs(height(900, -2100) - hill(900, -2100))).toBeLessThan(1);
});

it("works each height out only once", () => {
  let asked = 0;
  const height = remembered((x, z) => {
    asked++;
    return hill(x, z);
  }, 300);
  for (let i = 0; i < 100_000; i++) height((i % 100) / 5, (i % 77) / 5);
  expect(asked).toBeLessThan(200);
});
