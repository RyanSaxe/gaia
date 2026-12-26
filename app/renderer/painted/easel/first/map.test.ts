import { sunAt } from "@gaia/sky";
import { describe, expect, it } from "vitest";
import { KINDS } from "../../arrive/seen.ts";
import { projection } from "../map/eye.ts";
import { HOUR } from "../map/viewpoint.ts";
import { COUNTRIES } from "./colors.ts";
import type { Laid } from "./laid.ts";
import { FINER } from "./land.ts";
import { type FirstMap, type MapThing, firstMap } from "./map.ts";

const SIZE = 240;
const FORM = 1.6;

type Raster = Laid["near"];
/** The land lies 4 m high, with a lake in it, and ends in the sea to the east. */
function rasterTo(far: number, step: number): Raster {
  const n = Math.ceil((2 * far) / step) + 1;
  const min = (-(n - 1) * step) / 2;
  const height = new Float32Array(n * n);
  const water = new Float32Array(n * n).fill(NaN);
  for (let k = 0; k < n * n; k++) {
    const [x, z] = [min + (k % n) * step, min + Math.floor(k / n) * step];
    const isLake = Math.hypot(x + 60, z - 40) < 20;
    const isSea = x > SIZE / 2 + 20;
    height[k] = isLake || isSea ? -3 : 4;
    if (isLake) water[k] = 3;
    if (isSea) water[k] = 0;
  }
  const garden = COUNTRIES.indexOf("garden");
  const palette = new Uint8Array(n * n).fill(garden);
  return { min, step, n, height, water, palette };
}

const placed = (
  [id, kind, x, z]: readonly [string, string, number, number],
  chosen: Readonly<Record<string, string>> = {},
): unknown => ({
  kind,
  x,
  z,
  scale: 1,
  turn: 0,
  reach: 4,
  region: 0,
  chosen,
  entity: { id, quality: 0.8 },
});

/** The north of the land is done first, then the south. */
function laidWith(things: readonly unknown[]): Laid {
  const plan = {
    size: SIZE,
    placed: things,
    regions: [{ lead: "dir:src", name: "src", importance: 1 }],
    ways: [
      {
        weight: 4,
        points: [
          [0, -60],
          [0, 0],
          [0, 60],
        ],
      },
    ],
    ground: {
      waters: [
        {
          at: [-60, 40],
          radius: 20,
          shore: [
            [-40, 40],
            [-60, 60],
            [-80, 40],
            [-60, 20],
          ],
        },
      ],
      streams: [
        {
          points: [
            [40, -40],
            [60, 60],
          ],
          half: [1, 1],
        },
      ],
    },
  };
  return {
    plan: plan as unknown as Laid["plan"],
    near: rasterTo(SIZE / 2, 4),
    far: rasterTo(SIZE * 3.5, 40),
    care: { min: -SIZE / 2, step: SIZE, n: 2, dryness: new Uint8Array(4) },
    built: {
      min: -SIZE / 4,
      step: SIZE / 2,
      n: 2,
      share: Uint8Array.from([51, 102, 153, 204]),
    },
  };
}

const THINGS = [
  placed(["dir:src", "landmark", 0, -80], { roof: "slate" }),
  placed(["file:a", "home", 70, -70], { tradition: "thatch" }),
  placed(["file:b", "home", -80, 80], { tradition: "halftimber" }),
  placed(["def:c", "tree", 50, 80], { species: "blossom" }),
  placed(["def:d", "rock", 10, 10]),
];
const laid = laidWith(THINGS);
const map = firstMap(laid, FORM) as FirstMap;
const see = projection(map.eye, FORM);

/** What the picture of the land holds at a place of the world. */
function landAt(
  x: number,
  y: number,
  z: number,
): { kind: string; when: number; isWater: boolean } {
  const { width, height, kinds, when, water } = map.land;
  const { u, v } = see(x, y, z);
  const at = Math.floor(v * height) * width + Math.floor(u * width);
  const fine =
    Math.floor(v * height * FINER) * width * FINER +
    Math.floor(u * width * FINER);
  return {
    kind: KINDS[kinds[at] as number] as string,
    when: when[at] as number,
    isWater: water[fine] === 1,
  };
}
const thingOf = (x: number, z: number): MapThing | undefined => {
  const { u, v } = see(x, 4, z);
  return map.things.find((t) => Math.hypot(t.x - u, t.y - v) < 0.01);
};

describe("the map of a land that isn't built yet", () => {
  it("shows the land without what stands on it", () => {
    expect(landAt(70, 4, -70).kind).toBe("ground");
    expect(landAt(-60, 3, 40)).toMatchObject({ kind: "air", isWater: true });
    expect(landAt(-30, 4, 40)).toMatchObject({ isWater: false });
  });

  it("lists houses, landmarks and trees where they stand, the farthest first", () => {
    expect(thingOf(0, -80)).toMatchObject({ is: "landmark", id: "dir:src" });
    expect(thingOf(70, -70)).toMatchObject({ is: "home", id: "file:a" });
    expect(thingOf(50, 80)?.is).toBe("tree");
    expect(map.things).toHaveLength(4);
    const sizes = map.things.map(({ meter }) => meter);
    expect(sizes).toEqual(sizes.toSorted((a, b) => a - b));
  });

  it("gives things the colors that the plan has chosen for them", () => {
    const thatch = thingOf(70, -70)?.dark;
    const tiles = thingOf(-80, 80)?.dark;
    expect(thatch).toBeDefined();
    expect(thatch).not.toEqual(tiles);
  });

  it("says of each part after which share of the work it is done", () => {
    expect(thingOf(70, -70)?.when).toBeCloseTo(0.4, 5);
    expect(thingOf(-80, 80)?.when).toBeCloseTo(0.6, 5);
    expect(landAt(70, 4, -70).when).toBeCloseTo(0.4, 5);
    // Water and hills need no work, so they can be painted at once.
    expect(landAt(-60, 3, 40).when).toBe(0);
  });

  it("lets a way wait for its last part, and a brook for nothing", () => {
    const [brook, way] = map.lines;
    expect(brook).toMatchObject({ is: "brook", when: 0 });
    expect(way?.is).toBe("way");
    expect(way?.when).toBeCloseTo(0.8, 5);
    const start = see(0, 4, -60);
    expect(way?.points[0]?.[0]).toBeCloseTo(start.u, 5);
    expect(way?.points[0]?.[1]).toBeCloseTo(start.v, 5);
  });

  it("writes a village's name once its landmark is done", () => {
    expect(map.names).toHaveLength(1);
    expect(map.names[0]).toMatchObject({ text: "src" });
    expect(map.names[0]?.when).toBeCloseTo(0.4, 5);
  });

  it("has the light of the finished map, and the air of the land's middle", () => {
    const [x, up, z] = map.sun;
    expect(Math.hypot(x, up, z)).toBeCloseTo(1, 5);
    expect(map.sun).toEqual(sunAt(HOUR));
    expect(map.air).toBe("garden");
  });

  it("isn't there for a world without buildings", () => {
    expect(firstMap(laidWith([]), FORM)).toBeUndefined();
  });
});
