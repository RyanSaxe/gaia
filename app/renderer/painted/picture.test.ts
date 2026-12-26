import { describe, expect, it } from "vitest";
import { partsOf } from "./picture.ts";

/** How often each spot of a coarse grid lies in a part. */
function covered(width: number, height: number, step: number): Set<number> {
  const parts = partsOf({ width, height });
  const often = new Set<number>();
  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      const isIn = parts.filter(
        (part) =>
          x >= part.x &&
          x < part.x + part.width &&
          y >= part.y &&
          y < part.y + part.height,
      );
      often.add(isIn.length);
    }
  }
  return often;
}

describe("the parts of a large picture", () => {
  it.each([
    [4800, 2700],
    [2560, 2676],
    [641, 361],
  ])("cover all of %i by %i once, each from an even pixel", (width, height) => {
    expect([...covered(width, height, 19)]).toEqual([1]);
    const parts = partsOf({ width, height });
    const areas = parts.map((part) => part.width * part.height);
    expect(areas.reduce((sum, area) => sum + area)).toBe(width * height);
    for (const { x, y, height: high } of parts) {
      expect([x % 2, (height - y - high) % 2]).toEqual([0, 0]);
    }
  });
});
