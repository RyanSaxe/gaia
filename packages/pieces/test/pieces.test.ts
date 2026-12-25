import {
  MARK,
  PER_MARK,
  Paint,
  Parts,
  boxOf,
  curve,
  limbOf,
} from "@gaia/forms";
import { type Vec3, drawsFrom } from "@gaia/numbers";
import {
  type Strokes,
  factsOf,
  merged,
  packMarks,
  packPlacements,
  packSweeps,
  skinsOf,
} from "@gaia/pieces";
import { describe, expect, it } from "vitest";

/** Leaves strewn through a ball two meters wide, in two colors, darker below. */
function crownOf(count: number): Strokes {
  const { bags } = new Paint(new Parts());
  const draw = drawsFrom(5);
  while (bags.canopy.count < count) {
    const p: Vec3 = [draw() * 2 - 1, draw() * 2 - 1, draw() * 2 - 1];
    if (Math.hypot(...p) > 1) continue;
    bags.canopy.add({
      p,
      n: p,
      w: 0.05,
      mark: MARK.leaves,
      row: p[0] > 0 ? 3 : 4,
      tone: 0.2 + p[1] * 0.3,
      seed: draw(),
    });
  }
  return { count, numbers: Float32Array.from(bags.canopy.numbers) };
}

const numbersOf = ({ numbers }: Strokes, k: number): number[] =>
  [...numbers].filter((_, i) => i % PER_MARK === k);
const sorted = (of: readonly number[]): number[] =>
  of.toSorted((a, b) => a - b);
const meanOf = (of: readonly number[]): number =>
  of.reduce((sum, v) => sum + v, 0) / of.length;

describe("marks", () => {
  it.each([0, 1, 2])("keep their places to a millimeter along axis %i", (a) => {
    const crown = crownOf(300);
    const { count, words, low, size } = packMarks(crown, { by: "reach" });
    const packed = Array.from({ length: count }, (_, i) => {
      const step = words[i * 12 + a] as number;
      return (low[a] as number) + (step / 65_535) * (size[a] as number);
    });
    const painted = sorted(numbersOf(crown, a));
    const off = sorted(packed).map((v, i) => Math.abs(v - (painted[i] ?? 9)));
    expect(Math.max(...off)).toBeLessThan(1e-3);
  });

  it("begin with those that are seen from farthest away", () => {
    const { reach = [] } = packMarks(crownOf(300), { by: "reach" });
    expect(reach).toHaveLength(64);
    expect([...reach].toSorted((a, b) => b - a)).toEqual([...reach]);
  });

  it("become fewer for afar and keep outline, colors and value", () => {
    const crown = crownOf(4000);
    const far = merged(crown, 200, {
      bag: "canopy",
      isTree: true,
      hasSurface: false,
      isFar: true,
      height: 6,
    });
    expect(far.count).toBeGreaterThan(100);
    expect(far.count).toBeLessThan(400);
    // How far it reaches to one side, with its marks.
    const reachOf = (s: Strokes, axis: number): number => {
      const half = numbersOf(s, 3);
      return Math.max(...numbersOf(s, axis).map((v, i) => v + (half[i] ?? 0)));
    };
    for (const axis of [0, 1, 2]) {
      const off = Math.abs(reachOf(far, axis) - reachOf(crown, axis));
      expect(off).toBeLessThan(0.1);
    }
    expect(new Set(numbersOf(far, 13))).toEqual(new Set([3, 4]));
    const [before, after] = [crown, far].map((s) => meanOf(numbersOf(s, 14)));
    expect(after).toBeCloseTo(before as number, 1);
  });
});

describe("surfaces", () => {
  it("that look alike become one run, and others stay apart", () => {
    const paint = new Paint(new Parts());
    const mesh = boxOf(1, 1, 1);
    const wash = { mesh, row: 3, patch: 1, rough: 0.2 };
    paint.washes.push(wash, { ...wash, patch: 2 }, { ...wash, row: 5 });
    const skins = skinsOf([paint]);
    expect(skins.map(({ count }) => count)).toEqual([48, 24]);
    expect(skins.map(({ style }) => style.patch)).toEqual([1, 2]);
  });
});

describe("placements", () => {
  it("name their parts and lie in runs by bag", () => {
    const parts = new Parts();
    const paint = new Paint(parts);
    for (let i = 0; i < 40; i++) {
      const bag = i % 2 === 0 ? "leaves" : "bloom";
      paint.part(
        bag,
        0,
        (marks) =>
          marks.add({ p: [0, 0, 0], n: [0, 1, 0], w: 0.1, mark: 0, row: 1 }),
        { bag, p: [i, 0, 0], turn: 0, size: 1 },
      );
    }
    const packed = packPlacements(
      paint.placed,
      ({ id }) => factsOf(parts.all.get(id) ?? []),
      "thing",
    );
    expect(packed?.runs.map(({ bag, count }) => [bag, count])).toEqual([
      ["leaves", 20],
      ["bloom", 20],
    ]);
    const named = packed?.runs.map(({ start }) => {
      const part = (packed.words[start * 6 + 1] as number) >>> 16;
      return packed.parts[part];
    });
    expect(named).toEqual(["leaves|0", "bloom|0"]);
  });
});

describe("sweeps", () => {
  it("cut a vine that has more rings than one can count", () => {
    const vine = curve(
      [
        [0, 0, 0],
        [1, 4, 0],
        [0, 8, 2],
      ],
      150,
    );
    const paint = new Paint(new Parts());
    const { surface, rings } = limbOf(vine, () => 0.02);
    paint.wood.sweep(surface, rings, 3);
    const { pieces, words, low, high } = packSweeps(paint.wood.sweeps);
    expect(pieces).toBeGreaterThanOrEqual(3);
    expect(high[1] - low[1]).toBeCloseTo(8, 1);
    // Less than the places of its corners alone.
    expect(words.byteLength).toBeLessThan(rings.count * rings.sides * 12);
  });
});
