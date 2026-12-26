import { describe, expect, it } from "vitest";
import { hangingIn } from "../arrive/room/form.ts";
import { before, between, boxAt, fitted, openingOf } from "./sights.ts";
import { wallFor } from "./walls.ts";

const WINDOW = { width: 1440, height: 900 };
const wall = wallFor(WINDOW, ["wide", "wide", "tall"]);

describe("going up to a painting", () => {
  it("ends with the picture where the painter's canvas hangs", () => {
    const { canvas } = hangingIn(WINDOW, "wide", 2);
    for (const own of [wall.paintings[1], wall.canvas]) {
      if (own === undefined) throw new Error("There are three paintings.");
      const box = boxAt(before(own, canvas, WINDOW), WINDOW, openingOf(own));
      expect(box.x).toBeCloseTo(canvas.x, 6);
      expect(box.width).toBeCloseTo(canvas.width, 6);
      // The maps are a hair flatter or higher than the canvas in its frame.
      expect(Math.abs(box.y - canvas.y)).toBeLessThan(canvas.height * 0.02);
    }
  });

  it("begins and ends at its two views and moves what it goes up to straight there", () => {
    const [own] = wall.paintings;
    if (own === undefined) throw new Error("There are three paintings.");
    const from = fitted(wall.sight, WINDOW);
    const to = before(own, hangingIn(WINDOW, "wide", 2).canvas, WINDOW);
    expect(between(from, to, 0)).toEqual(from);
    expect(between(from, to, 1).scale).toBeCloseTo(to.scale, 9);
    const middle = (share: number): readonly number[] => {
      const view = between(from, to, share);
      const { x, y, width, height } = boxAt(view, WINDOW, openingOf(own));
      return [x + width / 2, y + height / 2];
    };
    const [a, b, c] = [middle(0), middle(0.4), middle(1)] as [
      number[],
      number[],
      number[],
    ];
    const cross =
      ((b[0] ?? 0) - (a[0] ?? 0)) * ((c[1] ?? 0) - (a[1] ?? 0)) -
      ((b[1] ?? 0) - (a[1] ?? 0)) * ((c[0] ?? 0) - (a[0] ?? 0));
    expect(cross).toBeCloseTo(0, 4);
  });
});

describe("a sight", () => {
  it.each([
    [1280, 720],
    [2560, 1080],
    [900, 900],
    [560, 1000],
  ])("is seen whole in a window of %i by %i", (width, height) => {
    const { sight } = wallFor({ width, height }, ["wide"]);
    const view = fitted(sight, { width, height });
    const { x, y } = sight;
    const lower = { x: x - sight.width / 2, y: y - sight.height / 2 };
    const box = boxAt(view, { width, height }, { ...sight, ...lower });
    expect(box.x).toBeGreaterThan(-1e-6);
    expect(box.y).toBeGreaterThan(-1e-6);
    expect(box.x + box.width).toBeLessThan(width + 1e-6);
    expect(box.y + box.height).toBeLessThan(height + 1e-6);
  });
});
