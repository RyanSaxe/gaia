import { type HousePart as Part, PARTS } from "@gaia/draw";
import { describe, expect, it } from "vitest";
import type { Point } from "../hand/lines.ts";
import { sumOf } from "../hand/mask.ts";
import {
  type Look,
  crownIn,
  openingsIn,
  planesIn,
  shapeIn,
  vinesIn,
} from "./planes.ts";
import { sweepsOver } from "./sweeps.ts";

const GRID = { width: 80, height: 60 };
const COUNT = GRID.width * GRID.height;
const LEAST = 40;

interface Spot {
  readonly part: Part;
  readonly way: readonly [number, number, number];
  readonly light: number;
}
/** A picture of what `at` says of every spot. */
function lookOf(at: (x: number, y: number) => Spot | undefined): Look {
  const colors = new Float32Array(COUNT * 3);
  const faces = new Uint8Array(COUNT * 4);
  for (let i = 0; i < COUNT; i++) {
    const spot = at(i % GRID.width, Math.floor(i / GRID.width));
    if (spot === undefined) continue;
    const { part, way, light } = spot;
    colors.set([light, light * 0.7, light * 0.5], i * 3);
    const ways = way.map((v) => Math.round((v + 1) * 127.5));
    faces.set([PARTS.indexOf(part), ...ways], i * 4);
  }
  return { ...GRID, colors, faces };
}
const shapeOf = (look: Look): Uint8Array =>
  shapeIn(
    Uint8Array.from({ length: COUNT }, (_, i) =>
      look.faces[i * 4] === 0 ? 0 : 1,
    ),
    look,
  );
const planesOf = (look: Look): ReturnType<typeof planesIn> =>
  planesIn(look, shapeOf(look), LEAST);

const isIn = (
  x: number,
  y: number,
  [from, to]: readonly [Point, Point],
): boolean => x >= from[0] && x < to[0] && y >= from[1] && y < to[1];
const ROOF = [
  [10, 10],
  [70, 30],
] as const;
const FRONT = [
  [10, 30],
  [45, 50],
] as const;
const SIDE = [
  [45, 30],
  [70, 50],
] as const;
const WINDOW = [
  [20, 36],
  [24, 42],
] as const;
/** Two walls in one light that meet at a corner, a roof over them in nearly the same color, and a window. */
const house = lookOf((x, y) => {
  if (isIn(x, y, ROOF)) {
    return { part: "roof", way: [0, 0.8, 0.6], light: 0.78 };
  }
  if (isIn(x, y, WINDOW)) return { part: "window", way: [0, 0, 1], light: 0.3 };
  if (isIn(x, y, FRONT)) return { part: "wall", way: [0, 0, 1], light: 0.8 };
  if (isIn(x, y, SIDE)) return { part: "wall", way: [1, 0, 0], light: 0.8 };
  return undefined;
});
/** A wall that is green for so many spots of its width. */
const grown = (wide: number): Look =>
  lookOf((x, y) => {
    if (
      !isIn(x, y, [
        [10, 10],
        [70, 50],
      ])
    ) {
      return undefined;
    }
    const part = isIn(x, y, [
      [10, 10],
      [10 + wide, 30],
    ])
      ? "leaves"
      : "wall";
    return { part, way: [0, 0, 1], light: 0.6 };
  });
const vinesOn = (look: Look): number =>
  vinesIn(look, planesOf(look), LEAST).length;
/** The trunk of a tree. */
const isTrunk = (x: number, y: number): boolean => x > 34 && x < 46 && y > 25;
/** A tree, or a hut under its leaves. */
const treeOr = (under: Part): Look =>
  lookOf((x, y) =>
    isIn(x, y, [
      [10, 10],
      [70, 50],
    ])
      ? {
          part: isTrunk(x, y) ? under : "leaves",
          way: [0, 1, 0],
          light: 0.5,
        }
      : undefined,
  );
/** How much blue there is beside the red. */
const blueOf = (color: readonly number[] = []): number =>
  (color[2] ?? 0) / (color[0] || 0.01);
/** How far a line is from being level or upright. */
const slant = ([x, y]: Point, [u, v]: Point): number =>
  Math.min(Math.abs(u - x), Math.abs(v - y));

describe("the planes of a house", () => {
  it("are what is one part and faces one way, though all colors are alike", () => {
    const parts = planesOf(house).map(({ part }) => part);
    expect(parts.toSorted()).toEqual(["roof", "wall", "wall"]);
  });
  it("take every spot of its shape just once", () => {
    const spots = planesOf(house).flatMap((plane) => plane.spots);
    const size = sumOf(shapeOf(house));
    expect(spots).toHaveLength(size);
    expect(new Set(spots).size).toBe(size);
  });
  it("have the window in their wall, to be painted on it later", () => {
    const [window, ...more] = openingsIn(house, shapeOf(house));
    expect(more).toEqual([]);
    expect(window).toHaveLength(4 * 6);
  });
  it("have a light and a dark side where the house is round", () => {
    const tower = lookOf((x, y) => {
      const u = (x - 40) / 20;
      if (Math.abs(u) > 0.98 || y < 10 || y > 50) return undefined;
      const deep = Math.sqrt(1 - u * u);
      return { part: "wall", way: [u, 0, deep], light: 0.6 + 0.3 * u };
    });
    const [one, other, ...more] = planesOf(tower);
    expect(more).toEqual([]);
    const lights = [one?.color[0] ?? 0, other?.color[0] ?? 0];
    expect(Math.abs((lights[0] ?? 0) - (lights[1] ?? 0))).toBeGreaterThan(0.1);
  });
  it("stay walls under their ivy, which is a patch on them if there is much", () => {
    for (const wide of [3, 20]) {
      expect(planesOf(grown(wide)).map(({ part }) => part)).toEqual(["wall"]);
    }
    expect(vinesOn(grown(3))).toBe(0);
    expect(vinesOn(grown(20))).toBe(1);
  });
  it("stay a roof that is all grown over, and need no patch then", () => {
    const roof = lookOf((x, y) =>
      isIn(x, y, [
        [10, 10],
        [70, 50],
      ])
        ? { part: "leaves", way: [0, 0.7, 0.7], light: 0.4 }
        : undefined,
    );
    expect(planesOf(roof).map(({ part }) => part)).toEqual(["roof"]);
    expect(vinesOn(roof)).toBe(0);
  });
  it("are less blue than the air makes them, but a blue roof stays blue", () => {
    const air = lookOf((x, y) => {
      if (isIn(x, y, ROOF)) {
        return { part: "roof", way: [0, 0.8, 0.6], light: 0.3 };
      }
      const isWall = isIn(x, y, FRONT);
      return isWall ? { part: "wall", way: [0, 0, 1], light: 0.7 } : undefined;
    });
    for (let i = 0; i < COUNT; i++) {
      const light = air.colors[i * 3] ?? 0;
      air.colors.set(
        light < 0.5 ? [0.15 * light, light, 3 * light] : [0.6, 0.7, 0.85],
        i * 3,
      );
    }
    const [roof, wall] = planesOf(air).toSorted((a, b) =>
      a.part.localeCompare(b.part),
    );
    expect(blueOf(wall?.color)).toBeLessThan(1.15);
    expect(blueOf(roof?.color)).toBeGreaterThan(2);
  });
  it("are none on a giant tree, which has a crown instead", () => {
    const [tree, hut] = [treeOr("wood"), treeOr("roof")];
    expect(crownIn(tree, shapeOf(tree))).toBeDefined();
    expect(crownIn(hut, shapeOf(hut))).toBeUndefined();
  });
  it("take no notice of ropes and beams", () => {
    const roped = lookOf((x, y) => {
      if (
        !isIn(x, y, [
          [10, 10],
          [70, 50],
        ])
      ) {
        return undefined;
      }
      return { part: x === 40 ? "roof" : "wall", way: [0, 0, 1], light: 0.6 };
    });
    expect(planesOf(roped)).toHaveLength(1);
  });
});

describe("the strokes over a plane", () => {
  it("have straight sides where the house has some", () => {
    const wall = planesOf(house).find(({ part }) => part === "wall");
    const [sweep, ...more] = wall === undefined ? [] : sweepsOver(wall, GRID);
    expect(more).toEqual([]);
    const way = sweep?.way ?? [];
    // Four sides, and corners that are at most cut off a little.
    expect(way.length).toBeLessThan(9);
    const slants = way.map((point, i) =>
      slant(point, way[(i + 1) % way.length] as Point),
    );
    expect(Math.max(...slants)).toBeLessThanOrEqual(2);
  });
});
