import {
  Marks,
  PER_MARK,
  Paint,
  Parts,
  type Tuft,
  boxOf,
  curve,
  fork,
  held,
  ivy,
  limbOf,
  longOf,
  tubeOf,
} from "@gaia/forms";
import { type Vec3, distance, drawsFrom } from "@gaia/numbers";
import { describe, expect, it } from "vitest";

const TRUNK = curve(
  [
    [0, 0, 0],
    [0.2, 1.5, 0],
    [0, 3, 0.3],
  ],
  12,
);

describe("wood", () => {
  it("leaves its parent from inside the wood and reaches its end", () => {
    const end: Vec3 = [2, 3.5, 0.5];
    const line = fork(drawsFrom(3), TRUNK, 0.6, end);
    const [first] = line;
    const near = TRUNK.map((p) => distance(p, first as Vec3));
    expect(Math.min(...near)).toBeLessThan(longOf(TRUNK) / 12);
    expect(distance(line.at(-1) as Vec3, end)).toBeLessThan(1e-9);
  });

  it("keeps the rings of a swept limb and writes others out as triangles", () => {
    const { surface, rings } = limbOf(TRUNK, (t) => 0.2 - 0.1 * t);
    const { wood } = new Paint(new Parts());
    wood.sweep(surface, rings, 3);
    wood.add(boxOf(1, 1, 1), 4);
    expect(wood.sweeps.map(({ line }) => line)).toEqual([TRUNK]);
    expect(wood.sweeps[0]?.tone).toHaveLength(rings.count * rings.sides);
    // Six sides of two triangles.
    expect(wood.rows).toEqual(Array.from({ length: 36 }, () => 4));
  });
});

describe("a bag of marks", () => {
  it("covers for the marks it loses with those that stay", () => {
    const marks = new Marks();
    for (const x of [0, 1, 2, 3]) {
      marks.add({ p: [x, 0, 0], n: [0, 1, 0], w: 1, h: 2, mark: 0, row: 0 });
    }
    marks.thin((i) => i % 2 === 1, 1.5);
    const { numbers } = marks;
    const of = (k: number): number[] =>
      numbers.filter((_, i) => i % PER_MARK === k);
    expect(marks.count).toBe(2);
    expect([of(0), of(3), of(7)]).toEqual([
      [1, 3],
      [1.5, 1.5],
      [3, 3],
    ]);
  });
});

describe("climbers", () => {
  it("grow only where they cover their wall", () => {
    const leaves = new Marks();
    const wall = tubeOf(TRUNK, () => 0.4);
    ivy(leaves, wall, { cover: ([, y]) => (y < 1.5 ? 1 : 0), thick: 0 });
    const heights = leaves.numbers.filter((_, i) => i % PER_MARK === 1);
    expect(heights.length).toBeGreaterThan(100);
    expect(Math.max(...heights)).toBeLessThan(1.5);
  });

  it("lose a tuft that hangs far from all others", () => {
    const thick: Tuft[] = [0, 0.1, 0.2].map((x) => ({ p: [x, 0, 0], full: 1 }));
    const thin: Tuft = { p: [0.3, 0, 0], full: 0.2 };
    const lone: Tuft = { p: [5, 0, 0], full: 1 };
    expect(held([...thick, thin, lone], 0.25)).toEqual([
      true,
      true,
      true,
      true,
      false,
    ]);
  });
});
