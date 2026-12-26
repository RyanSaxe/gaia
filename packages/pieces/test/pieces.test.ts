import {
  MARK,
  PER_MARK,
  Paint,
  Parts,
  boxOf,
  curve,
  gridOf,
  limbOf,
} from "@gaia/forms";
import { type Vec3, drawsFrom } from "@gaia/numbers";
import {
  type Blend,
  type Skin,
  type Strokes,
  colored,
  factsOf,
  merged,
  packLibrary,
  packMarks,
  packPlacements,
  packSweeps,
  packed,
  skinsOf,
} from "@gaia/pieces";
import { describe, expect, it } from "vitest";

/** Leaves strewn through a ball two meters wide, in two colors, darker below. */
function strewLeaves({ bags }: Paint, count: number): void {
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
}

function crownOf(count: number): Strokes {
  const paint = new Paint(new Parts());
  strewLeaves(paint, count);
  return { count, numbers: Float32Array.from(paint.bags.canopy.numbers) };
}

/** One limb and a crown of 4000 leaves. */
function treeOf(): Paint {
  const paint = new Paint(new Parts());
  const line = curve(
    [
      [0, -3, 0],
      [0, 0, 0],
    ],
    8,
  );
  const { surface, rings } = limbOf(line, () => 0.1);
  paint.wood.sweep(surface, rings, 3);
  strewLeaves(paint, 4000);
  return paint;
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
    const places = Array.from({ length: count }, (_, i) => {
      const step = words[i * 12 + a] as number;
      return (low[a] as number) + (step / 65_535) * (size[a] as number);
    });
    const painted = sorted(numbersOf(crown, a));
    const off = sorted(places).map((v, i) => Math.abs(v - (painted[i] ?? 9)));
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

  it("of a wide land are joined tile by tile", () => {
    const paint = new Paint(new Parts());
    for (const x of [10, 90, 150]) {
      const mesh = gridOf((u, v) => [x + v, 0, u], 1, 1);
      paint.washes.push({ mesh, row: 3, patch: 1, rough: 0.2 });
    }
    const skins = skinsOf([paint], { tile: 128 });
    expect(skins.map(({ low, high }) => [low[0], high[0]])).toEqual([
      [10, 91],
      [150, 151],
    ]);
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
    const placements = packPlacements(
      paint.placed,
      ({ id }) => factsOf(parts.all.get(id) ?? []),
      "thing",
    );
    expect(placements?.runs.map(({ bag, count }) => [bag, count])).toEqual([
      ["leaves", 20],
      ["bloom", 20],
    ]);
    const named = placements?.runs.map(({ start }) => {
      const part = (placements.words[start * 6 + 1] as number) >>> 16;
      return placements.parts[part];
    });
    expect(named).toEqual(["leaves|0", "bloom|0"]);
  });
});

describe("the library of parts", () => {
  it("keeps a part's colors in the few marks that stand for all", () => {
    const parts = new Parts();
    // Sixteen leaves in a row, the last four in another color.
    new Paint(parts).part(
      "twig",
      0,
      (marks) => {
        for (let i = 0; i < 16; i++) {
          const row = i < 12 ? 3 : 5;
          marks.add({ p: [i, 0, 0], n: [0, 1, 0], w: 0.4, mark: 2, row });
        }
      },
      { bag: "leaves", p: [0, 0, 0], turn: 0, size: 1 },
    );
    const { parts: packedParts, marks } = packLibrary(parts.all);
    expect(packedParts.get("twig|0")).toMatchObject({ levels: 2, marks: 16 });
    const rowsFrom = (first: number, count: number): number[] =>
      Array.from({ length: count }, (_, i) => {
        const word = marks[(first + i) * 4 + 3] as number;
        return (word >>> 4) & 63;
      });
    // One mark for all, then four, then the leaves.
    expect(rowsFrom(0, 1)).toEqual([3]);
    expect(rowsFrom(1, 4)).toEqual([3, 3, 3, 5]);
    expect(rowsFrom(5, 16).filter((row) => row === 5)).toHaveLength(4);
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

describe("a tree", () => {
  const how = {
    body: "tree",
    seed: 1,
    factsFor: () => factsOf([]),
  } as const;

  it("is packed with fewer leaves the farther it is seen from", () => {
    const { bags, low, high } = packed([treeOf()], how);
    const { near, far } = bags.canopy ?? {};
    expect(near?.count).toBe(4000);
    expect(far?.count).toBeLessThan(2000);
    expect(low[1]).toBeCloseTo(-3, 1);
    expect(high[1]).toBeCloseTo(1, 0);
  });

  it("gives its limb as triangles where it is joined with others", () => {
    const alone = packed([treeOf()], how);
    const joined = packed([treeOf()], { ...how, isJoined: true });
    const counts = [alone, joined].map((p) => [
      p.sweeps.length,
      p.skins.length,
    ]);
    expect(counts).toEqual([
      [1, 0],
      [0, 1],
    ]);
  });
});

/** A square of 48 meters, as it is walked on. */
function squareAt(blendAt: (x: number, z: number) => Blend): Skin {
  const paint = new Paint(new Parts());
  const mesh = gridOf((u, v) => [48 * v, 0, 48 * u], 12, 12);
  paint.washes.push({ mesh, row: 3, patch: 1, rough: 0.2 });
  return colored(skinsOf([paint])[0] as Skin, blendAt);
}
/** Each corner's place and how much it has of a country. */
function sharesIn(skin: Skin, country: number): readonly (readonly number[])[] {
  const { corners, count, stride, palette, mixes } = skin;
  const view = new DataView(corners.buffer, corners.byteOffset);
  return Array.from({ length: count }, (_, i) => {
    const own = palette ?? mixes?.subarray(i * 3, i * 3 + 3);
    const [first, second, share] = own as Float32Array;
    const has =
      (first === country ? 1 - (share as number) : 0) +
      (second === country ? (share as number) : 0);
    const at = (o: number): number => view.getFloat32(i * stride + o, true);
    return [at(0), at(8), has];
  });
}
/** How much of the land beyond a border lies at a place, where the border cuts off a corner. */
const cutOff = (x: number, z: number): number =>
  Math.min(1, Math.max(0, (18 - x - z) / 8));

describe("the land", () => {
  it("changes its colors where the border runs, even if that cuts off only a corner", () => {
    const skin = squareAt((x, z) => [2, 5, cutOff(x, z)]);
    for (const [x = 0, z = 0, share] of sharesIn(skin, 5)) {
      expect(share).toBeCloseTo(cutOff(x, z), 5);
    }
  });

  it("takes one mix for a surface that lies in one country", () => {
    expect(squareAt(() => [2, 5, 0]).palette).toEqual([2, 2, 0]);
  });
});
