import type { Stand } from "@gaia/pieces";
import { describe, expect, it } from "vitest";
import {
  type BuildFacts,
  type Camera,
  type CellFacts,
  Film,
  Lookout,
  PER_STAND,
  Pyramid,
  Scene,
  type SceneFacts,
  type Sight,
  Sunward,
  cameraOf,
  planesOf,
} from "@gaia/draw";
import { PaperChip } from "./chip.ts";

const build = (name: string, own: Partial<BuildFacts> = {}): BuildFacts => ({
  name,
  kind: "tree",
  radius: 3,
  height: 8,
  front: 0,
  hasSurfaces: false,
  hasSoft: false,
  walls: [],
  ...own,
});
const at = (x: number, y: number, z: number): Stand => ({
  at: [x, y, z],
  yaw: 0,
  scale: 1,
  lean: [0, 0],
});

const OAK = build("oak", { limbs: { radius: 2, height: 5 } });
const HOUSE = build("house", {
  kind: "home",
  hasSurfaces: true,
  walls: [{ at: [0, 5, 0], half: [12, 5, 4], turn: 0 }],
});
const DAISIES = build("daisies", { kind: "flowers", radius: 1, height: 0.4 });

/** Land with a hill all across, 60 to 120 meters ahead. */
const hill = (_: number, z: number): number => (z < -60 && z > -120 ? 10 : 0);
/** Land without a hill. */
const level = (): number => 0;

function lookoutOver(facts: Partial<SceneFacts>): Lookout {
  return new Lookout(
    new Scene({
      size: 800,
      cell: 64,
      height: level,
      things: [],
      builds: [OAK, HOUSE, DAISIES],
      pieces: [],
      cells: [],
      ...facts,
    }),
  );
}

/** A person at the middle of the land who looks toward -z. */
const looking = (yaw = 0, height = 1.7): Camera =>
  cameraOf(
    { at: [0, height, 0], yaw, pitch: 0 },
    {
      upright: 0.6,
      near: 0.1,
      far: 20_000,
      width: 1600,
      height: 900,
      fine: 2,
    },
    true,
  );
const names = (groups: Sight["near"]): string[] =>
  groups.map((group) => group.build);

describe("what is seen", () => {
  it("is what stands before the eye, build by build, with the nearest first", () => {
    const seen = lookoutOver({
      things: [
        { build: "oak", stand: at(0, 0, -90) },
        { build: "house", stand: at(5, 0, -40) },
        { build: "oak", stand: at(0, 0, 90) },
        { build: "oak", stand: at(-20, 0, -80) },
      ],
    }).see(looking());
    expect(names(seen.near)).toEqual(["house", "oak"]);
    const oaks = seen.near[1];
    expect(oaks?.count).toBe(2);
    expect(oaks?.nearest).toBeCloseTo(Math.hypot(20, 1.7, 80));
    expect(oaks?.farthest).toBeCloseTo(Math.hypot(1.7, 90));
  });

  it("is only what lies in the picture, also of things beside each other at its edge", () => {
    const seen = lookoutOver({
      things: [26, 37].map((x) => ({ build: "daisies", stand: at(x, 0, -60) })),
    }).see(looking());
    expect(seen.near.map(({ count }) => count)).toEqual([1]);
    expect(seen.stands[0]).toBe(26);
  });

  it("has the place of each thing where its group says", () => {
    const seen = lookoutOver({
      things: [
        { build: "oak", stand: at(3, 0, -60) },
        { build: "house", stand: at(-7, 1, -40) },
      ],
    }).see(looking());
    const placeOf = ({ first }: Sight["near"][number]): number[] =>
      Array.from(seen.stands.slice(first * PER_STAND, first * PER_STAND + 3));
    expect(seen.near.map(placeOf)).toEqual([
      [-7, 1, -40],
      [3, 0, -60],
    ]);
  });

  it("is not what a hill hides, unless it is higher than the hill", () => {
    const over = lookoutOver({
      height: hill,
      things: [
        { build: "oak", stand: at(0, 0, -200) },
        { build: "house", stand: at(0, 45, -210) },
      ],
    });
    expect(names(over.see(looking()).near)).toEqual(["house"]);
    expect(names(over.see(looking(0, 30)).near)).toEqual(["oak", "house"]);
  });

  it("keeps its form when others of its build are hidden", () => {
    const oaks = [-150, -200, -260].map((z) => ({
      build: "oak",
      stand: { ...at(0, z === -260 ? 60 : 0, z), scale: z === -200 ? 2 : 1 },
    }));
    const asked = { things: oaks, builds: [OAK] };
    const [all] = lookoutOver(asked).see(looking()).near;
    const [seen] = lookoutOver({ ...asked, height: hill }).see(looking()).near;
    expect([all?.count, seen?.count]).toEqual([3, 1]);
    expect(seen?.nearest).toBe(all?.nearest);
    expect(seen?.farthest).toBe(all?.farthest);
    expect(seen?.largest).toBe(all?.largest);
  });

  it("is not what a house hides, unless it stands to its side", () => {
    const seen = lookoutOver({
      things: [
        { build: "house", stand: at(0, 0, -40) },
        { build: "oak", stand: at(0, 0, -150) },
        { build: "daisies", stand: at(24, 0, -60) },
      ],
    }).see(looking());
    expect(names(seen.near)).toEqual(["house", "daisies"]);
  });

  it("is no flower that is less than a pixel high, but every tree", () => {
    const seen = lookoutOver({
      things: [
        { build: "daisies", stand: at(0, 0, -600) },
        { build: "oak", stand: at(10, 0, -600) },
      ],
      size: 1600,
    }).see(looking());
    expect(names(seen.near)).toEqual(["oak"]);
  });
});

describe("a cell of the land", () => {
  /** The cell from 192 to 256 meters ahead, and the one from 64 to 128. */
  const cells = [-4, -2].map((j): CellFacts => ({
    i: 0,
    j,
    bounds: {
      low: [0, 0, j * 64],
      high: [64, 12, (j + 1) * 64],
    },
    hasRest: true,
  }));

  it("stands for its trees once it is far off, and leaves what it has not to the things", () => {
    const seen = lookoutOver({
      cells,
      things: [
        { build: "oak", stand: at(10, 0, -230) },
        { build: "house", stand: at(40, 0, -230) },
        { build: "oak", stand: at(10, 0, -100) },
      ],
    }).see(looking());
    expect(seen.cells.map(({ j, isEarly }) => [j, isEarly])).toEqual([
      [-4, false],
      [-2, true],
    ]);
    expect(names(seen.near)).toEqual(["oak"]);
    expect(names(seen.far)).toEqual(["house"]);
    expect(names(seen.limbs)).toEqual(["oak"]);
  });

  it("shares what lies in it with the piece itself", () => {
    const bounds = {
      low: [0, 0, -100],
      high: [32, 2, -70],
    } as const;
    const seen = lookoutOver({
      cells,
      pieces: [
        { name: "square 0,-3", kind: "square", bounds, cell: { i: 0, j: -2 } },
        { name: "tile 0,-2", kind: "tile", bounds },
      ],
    }).see(looking());
    // The tile lies on the ground, so it comes first.
    expect(seen.pieces.map(({ name, isShared }) => [name, isShared])).toEqual([
      ["tile 0,-2", false],
      ["square 0,-3", true],
    ]);
  });
});

it("a cell stands for the leaves of its houses that are far below the eye", () => {
  const cells: CellFacts[] = [
    {
      i: 0,
      j: -1,
      bounds: { low: [0, 0, -20], high: [20, 9, 0] },
      hasRest: true,
    },
  ];
  const lookout = lookoutOver({
    cells,
    things: [{ build: "house", stand: at(10, 0, -10) }],
  });
  const over = (height: number): Sight => {
    const { eye, lens } = looking(0, height);
    return lookout.see(cameraOf({ ...eye, pitch: -1.2 }, lens, true));
  };
  expect(over(20).cells).toHaveLength(0);
  expect(over(200).cells).toHaveLength(1);
});

it("two eyes on one scene don't disturb each other", () => {
  const scene = new Scene({
    size: 800,
    cell: 64,
    height: level,
    things: [
      { build: "oak", stand: at(0, 0, -50) },
      { build: "house", stand: at(0, 0, 50) },
    ],
    builds: [OAK, HOUSE],
    pieces: [],
    cells: [],
  });
  const ahead = new Lookout(scene).see(looking());
  const behind = new Lookout(scene).see(looking(Math.PI));
  expect(names(ahead.near)).toEqual(["oak"]);
  expect(names(behind.near)).toEqual(["house"]);
});

it("what throws a shadow into a map goes by the map alone", () => {
  const scene = new Scene({
    size: 800,
    cell: 64,
    height: level,
    things: [
      { build: "oak", stand: { ...at(20, 0, 10), lean: [0.2, 0] } },
      { build: "daisies", stand: at(5, 0, 5) },
      { build: "house", stand: at(300, 0, 0) },
    ],
    builds: [OAK, HOUSE, DAISIES],
    pieces: [],
    cells: [],
  });
  /** The sun stands straight above a map that reaches 50 meters each way. */
  const columns = [
    [1 / 50, 0, 0, 0],
    [0, 0, -1 / 200, 0],
    [0, 1 / 50, 0, 0],
    [0, 0, 0, 1],
  ];
  const { near, stands } = new Sunward(scene).see(planesOf(columns.flat()));
  // Flowers are too low for a shadow of their own.
  expect(names(near)).toEqual(["oak"]);
  // It stands upright in the map.
  expect(Array.from(stands.slice(0, 3))).toEqual([20, 0, 10]);
  expect(stands[6]).toBe(0);
});

describe("what hides others", () => {
  it("is drawn so finely that a gap of a few pixels in it stays open", () => {
    const chip = new PaperChip();
    // It draws depths as colors, which needs an extension.
    const gl = new Proxy(chip.gl, {
      get: (own, name): unknown =>
        name === "getExtension"
          ? (): object => ({})
          : (own as never)[name as never],
    });
    const pyramid = new Pyramid(gl, new Film(gl));
    for (const [width, height] of [
      [3024, 1890],
      [1470, 956],
      [780, 1688],
    ] as const) {
      pyramid.fit(width, height);
      let size = chip.size;
      pyramid.make(() => void (size = chip.size));
      // A gap of three pixels holds the middle of a texel wherever it lies.
      expect(width / size[0]).toBeLessThan(3);
      expect(height / size[1]).toBeLessThan(3);
    }
  });
});
