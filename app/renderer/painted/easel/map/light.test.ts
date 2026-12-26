import { describe, expect, it } from "vitest";
import { nearWater, warmDryLand } from "./dryland.ts";
import { type Eye, projection } from "./eye.ts";
import type { Coarse, Pixels } from "./pixels.ts";
import { type Crown, calmWoods, floorShade, layShade } from "./shade.ts";
import { balanceLight, liftHaze } from "./tones.ts";

type Color = readonly [number, number, number];
const flat = (): number => 0;
const SUN = [0, 0.6, 0.8] as const;

/** A picture by the color of each of its pixels. */
function pictureOf(
  width: number,
  height: number,
  colorAt: (x: number, y: number) => Color,
): Pixels {
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let i = 0; i < width * height; i++) {
    data.set(colorAt(i % width, Math.floor(i / width)), i * 4);
  }
  return { width, height, data };
}
const colorOf = ({ data, width }: Pixels, x: number, y: number): number[] => [
  ...data.subarray((y * width + x) * 4, (y * width + x) * 4 + 3),
];
const redOf = (picture: Pixels, x: number, y: number): number =>
  colorOf(picture, x, y)[0] as number;

const shadeAt = (shade: Coarse, from: Eye, x: number, z: number): number => {
  const { u, v } = projection(from, 1.6)(x, 0, z);
  const row = Math.floor(v * shade.height);
  const at = row * shade.width + Math.floor(u * shade.width);
  return shade.values[at] as number;
};

const isFlower = (x: number, y: number): boolean =>
  x > 20 && x < 28 && y > 40 && y < 48;

describe("the shade of the woods", () => {
  const eye: Eye = { x: 0, y: 200, z: 200, yaw: 0, pitch: -0.7, lens: 0.7 };
  const frame = { eye, form: 1.6, columns: 160, rows: 100 };
  it("is dark between the crowns of a wood, and not on the meadow", () => {
    const wood = Array.from({ length: 25 }, (_, i): Crown => ({
      x: ((i % 5) - 2) * 9,
      z: (Math.floor(i / 5) - 2) * 9,
      radius: 7,
      tall: 9,
    }));
    const shade = floorShade(wood, flat, SUN, frame);
    expect(shadeAt(shade, eye, 4.5, 4.5)).toBeGreaterThan(0.6);
    expect(shadeAt(shade, eye, 50, 0)).toBeLessThan(0.02);
  });

  it("stays at the foot of a tree that stands alone", () => {
    const tree = { x: 0, z: 0, radius: 6, tall: 12 };
    const shade = floorShade([tree], flat, SUN, frame);
    expect(shadeAt(shade, eye, 0, 0)).toBeGreaterThan(0.4);
    expect(shadeAt(shade, eye, 0, 14)).toBeLessThan(0.02);
  });

  it("has no gaps, however near the eye is", () => {
    const near = { ...eye, y: 60, z: 60 };
    const tree = { x: 0, z: 0, radius: 20, tall: 10 };
    const close = { ...frame, eye: near, columns: 600, rows: 375 };
    const shade = floorShade([tree], flat, SUN, close);
    const { u, v } = projection(near, 1.6)(0, 0, 0);
    const middle = Math.floor(v * 375) * 600 + Math.floor(u * 600);
    for (let j = -15; j <= 15; j++) {
      const row = shade.values.subarray(
        middle + j * 600 - 15,
        middle + j * 600 + 16,
      );
      expect(Math.min(...row)).toBeGreaterThan(0.5);
    }
  });

  it("darkens open ground only, no leaves and no roofs", () => {
    const [grass, leaf, roof] = [
      [90, 150, 80],
      [92, 162, 80],
      [170, 90, 60],
    ] as const satisfies readonly Color[];
    const picture = pictureOf(3, 3, (x) => [grass, leaf, roof][x] as Color);
    const bare = pictureOf(3, 3, (x) => [grass, grass, roof][x] as Color);
    const dark = { width: 3, height: 3, values: new Float32Array(9).fill(1) };
    layShade(picture, bare, dark, (x) => (x === 2 ? 1 : 0));
    expect(colorOf(picture, 0, 0)[1]).toBeLessThan(0.8 * grass[1]);
    expect(colorOf(picture, 1, 0)).toEqual(leaf);
    expect(colorOf(picture, 2, 0)).toEqual(roof);
  });

  it("calms the stripes of a wood, but no tree in flower and no meadow", () => {
    const [width, height] = [120, 90];
    const striped = (): Pixels =>
      pictureOf(width, height, (x, y) => {
        const v = isFlower(x, y)
          ? 235
          : 100 + 12 * Math.sin((y * Math.PI) / 10);
        return [v, v, v];
      });
    const swing = (picture: Pixels, x: number): number => {
      const column = Array.from({ length: 30 }, (_, k) =>
        redOf(picture, x, 30 + k),
      );
      return Math.max(...column) - Math.min(...column);
    };
    const values = Float32Array.from({ length: width * height }, (_, i) =>
      i % width < 80 ? 1 : 0,
    );
    const [before, after] = [striped(), striped()];
    calmWoods(after, { width, height, values }, 8);
    expect(swing(after, 50)).toBeLessThan(0.65 * swing(before, 50));
    expect(swing(after, 115)).toBe(swing(before, 115));
    expect(redOf(after, 24, 44)).toBeGreaterThan(215);
  });
});

describe("dry land on the map", () => {
  const above: Eye = {
    x: 0,
    y: 200,
    z: 0,
    yaw: 0,
    pitch: -Math.PI / 2 + 0.01,
    lens: 0.7,
  };
  /** Green in the west, a dry summer in the east with a lake in it. */
  const land = {
    height: flat,
    dryness: (x: number): number => (x < 0 ? 0 : 0.5),
    isWet: (x: number, z: number): boolean => Math.hypot(x - 80, z) < 12,
  };
  const painted = (color: Color): Pixels => {
    const picture = pictureOf(60, 30, () => color);
    warmDryLand(picture, above, land);
    return picture;
  };

  it("loses its green and blue light, and green land keeps it", () => {
    const green = [70, 150, 110] as const;
    const picture = painted(green);
    expect(colorOf(picture, 4, 15)).toEqual(green);
    const [r = 0, , b = 0] = colorOf(picture, 40, 15);
    expect(r).toBeGreaterThan(b + 30);
  });

  it("leaves water and roofs as they are", () => {
    const [lake, roof] = [
      [40, 110, 200],
      [190, 90, 60],
    ] as const satisfies readonly Color[];
    expect(colorOf(painted(lake), 55, 15)).toEqual(lake);
    colorOf(painted(roof), 40, 15).forEach((v, c) => {
      expect(Math.abs(v - (roof[c] as number))).toBeLessThan(14);
    });
  });

  it("knows the lakes and brooks of a plan and their banks", () => {
    const isWet = nearWater({
      waters: [{ at: [80, 0], radius: 10, level: 1, shore: [] }],
      streams: [
        {
          points: [
            [0, 0],
            [0, 5],
          ],
          half: [2, 2],
        },
      ],
    } as unknown as Parameters<typeof nearWater>[0]);
    expect(isWet(91, 0)).toBe(true);
    expect(isWet(4, 5)).toBe(true);
    expect(isWet(40, 0)).toBe(false);
  });
});

/** How light all pixels are, the darkest first. */
const lights = ({ data, width, height }: Pixels): number[] =>
  Array.from({ length: width * height }, (_, i) => {
    const [r = 0, g = 0, b = 0] = data.subarray(i * 4, i * 4 + 3);
    return (0.3 * r + 0.59 * g + 0.11 * b) / 255;
  }).toSorted((a, b) => a - b);
const land = (from: number, to: number): Pixels =>
  pictureOf(64, 64, (x, y) => {
    const v = from + ((to - from) * (y * 64 + x)) / 4096;
    return [0.8 * v, 1.1 * v, 0.9 * v];
  });

const range = (all: readonly number[]): number =>
  (all.at(-1) as number) - (all[0] as number);

describe("the light and dark of the map", () => {
  it.each([
    ["murky", 20, 90],
    ["pale", 140, 220],
  ])("is that of a good painting, however %s a world is", (_, from, to) => {
    const picture = land(from, to);
    balanceLight(picture);
    const all = lights(picture);
    [
      [0.05, 0.34],
      [0.5, 0.52],
      [0.95, 0.785],
    ].forEach(([share = 0, goal = 0]) => {
      expect(all[Math.floor(share * all.length)]).toBeCloseTo(goal, 1);
    });
  });

  it("is clearer without the haze", () => {
    const picture = land(90, 190);
    const before = range(lights(picture));
    liftHaze(picture);
    expect(range(lights(picture))).toBeGreaterThan(1.1 * before);
  });
});
