import { Paint, Parts, Surface, boxOf } from "@gaia/forms";
import { shaped, skinsOf } from "@gaia/pieces";
import { describe, expect, it } from "vitest";
import type { LandRecord, ThingRecord } from "../../../builder/records.ts";
import { type Target, freeShare, meant, pick } from "./pick.ts";
import { Targets } from "./targets.ts";

/** A house at the middle, and the board with its name 14 meters south of it, facing south. */
const LAND = {
  plan: {
    placed: [
      {
        entity: { id: "file:a.ts" },
        kind: "home",
        stature: "walls",
        x: 0,
        z: 0,
        turn: 0,
        scale: 1,
      },
    ],
  },
  things: [{ build: "a house" }],
  yards: [
    {
      id: "file:a.ts",
      signs: {
        board: { x: 3, z: 14, turn: 0, half: 0.5, text: "a.ts", big: 0 },
        post: { x: -6, z: 16, arms: [{ text: "b", turn: 0 }] },
      },
    },
  ],
} as unknown as LandRecord;
const HOUSE = {
  type: "thing",
  build: "a house",
  radius: 5,
  height: 8,
  solids: [{ at: [0, 3, 0], half: [4, 3, 3], turn: 0 }],
} as unknown as ThingRecord;

const targets = new Targets();
targets.take(HOUSE);
const all = targets.all(LAND);

/** What somebody meets who looks straight north at the height of a board. */
const ahead = (x: number, z: number): Target | undefined =>
  pick({ from: [x, 1.4, z], along: [0, 0, -1] }, all, () => 0);

/** A castle whose walls are 6 meters high, with a tower of 24 over their middle. */
const CASTLE = {
  id: "dir:src",
  kind: "landmark",
  stature: "walls",
  x: 0,
  z: 0,
  turn: 0,
  scale: 1,
  radius: 16,
  height: 24,
  solids: [{ at: [0, 3, 0], half: [10, 3, 10], turn: 0 }],
} satisfies Target;
/** The look of somebody 55 meters south of it at a height over its middle. */
const toward = (height: number): Parameters<typeof pick>[0] => {
  const far = Math.hypot(55, height - 1.7);
  return { from: [0, 1.7, 55], along: [0, (height - 1.7) / far, -55 / far] };
};

/** The same castle as it is drawn: walls 20 meters long and 6 high, and a tower over their middle. */
function drawnCastle(): Target {
  const paint = new Paint(new Parts());
  for (const [wide, foot, high] of [
    [20, 0, 6],
    [4, 6, 18],
  ] as const) {
    const box = boxOf(wide, high, wide);
    const positions = box.positions.map((at, i) =>
      i % 3 === 1 ? at + foot + high / 2 : at,
    );
    const mesh = new Surface(positions, box.normals, box.index);
    paint.washes.push({ row: 3, patch: 1, rough: 0.2, mesh });
  }
  const look = {
    ...shaped(skinsOf([paint])),
    low: [-10, 0, -10],
    high: [10, 24, 10],
    bags: {},
    sweeps: [],
  };
  const { radius, height, solids } = CASTLE;
  const build = "a castle";
  const drawn = new Targets();
  const thing = { type: "thing", build, kind: "landmark" };
  drawn.take({
    ...thing,
    radius,
    height,
    solids,
    look,
  } as unknown as ThingRecord);
  const entity = { id: "dir:src" };
  const plan = { placed: [{ ...CASTLE, entity }] };
  const land = { plan, things: [{ build }], yards: [] };
  return drawn.all(land as unknown as LandRecord)[0] as Target;
}

describe("a click at a castle", () => {
  const castle = drawnCastle();
  /** What it means so many meters beside its middle and over its foot, where a hill may lie behind it. */
  const at = (
    aside: number,
    height: number,
    { hill = 0, others = [] as readonly Target[] } = {},
  ): string | undefined => {
    const { from, along } = toward(height);
    const far = Math.hypot(1, (along[2] * aside) / 55);
    const ray = {
      from,
      along: [(-along[2] * aside) / 55 / far, along[1] / far, along[2] / far],
    } as const;
    const ground = (_: number, z: number): number => (z < -60 ? hill : 0);
    return meant(ray, [castle, ...others], ground)?.id;
  };

  it("means it up to the top of its tower, before the sky and before a hill", () => {
    const up = [4, 14, 22].map((height) => at(0, height));
    expect(up).toEqual(["dir:src", "dir:src", "dir:src"]);
    expect(at(0, 14, { hill: 90 })).toBe("dir:src");
  });

  it("means nothing in the sky over its walls, but for a finger's width beside the tower", () => {
    expect(at(2.7, 14)).toBe("dir:src");
    expect([at(5, 14), at(-8, 10), at(0, 40)]).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
  });

  it("means a house where one sees a house, however near the tower is", () => {
    const solids = [{ at: [0, 9, 0], half: [2, 9, 2], turn: 0 }] as const;
    const house = { ...CASTLE, id: "file:a.ts", kind: "home", solids };
    const beside = {
      others: [{ ...house, x: 4.6, z: -10, radius: 3, height: 18 }],
    };
    expect(at(2.7, 14, beside)).toBe("file:a.ts");
    expect(at(1.5, 14, beside)).toBe("dir:src");
  });
});

it("a castle doesn't count as seen over the roof of a house before it", () => {
  // Whoever looks for a place before the castle asks with `pick`. The house ends for it at its walls, and its roof hides the tower all the same.
  const house = { ...CASTLE, id: "file:a.ts", kind: "home", z: 25 };
  expect(pick(toward(22), [house, CASTLE], () => 0)).toBeUndefined();
});

describe("how much one sees of a castle", () => {
  const from = [0, 1.7, 55] as const;
  const share = (...others: readonly Target[]): number =>
    freeShare(from, CASTLE, [CASTLE, ...others], () => 0);
  /** A house 20 meters before it, with walls of 4 meters and a roof up to 7. */
  const house = {
    ...CASTLE,
    id: "file:a.ts",
    kind: "home",
    z: 20,
    radius: 9,
    height: 7,
    solids: [{ at: [0, 2, 0], half: [8, 2, 4], turn: 0 }],
  } satisfies Target;

  it("is all of it if nothing stands before it", () => {
    expect(share()).toBe(1);
    expect(share({ ...house, z: -40 }, { ...house, x: 40 })).toBe(1);
  });

  it("is less behind a house, whose roof hides as well, and behind trees", () => {
    const roofless = { ...house, height: 4 };
    expect(share(roofless)).toBeGreaterThan(0.2);
    expect(share(house)).toBeLessThan(share(roofless) - 0.2);
    const tree = {
      ...house,
      stature: "crown",
      height: 14,
      solids: [],
    } as const;
    expect(share(tree)).toBeLessThan(0.7);
  });

  it("isn't changed by flowers, however close they are", () => {
    expect(share({ ...house, stature: "low", solids: [] })).toBe(1);
  });
});

describe("what can be clicked", () => {
  it("is a board with the name of a house, which stands for that house alone", () => {
    const board = ahead(3, 20);
    expect(board?.names?.id).toBe("file:a.ts");
    // Whoever looks for the house by its entity finds the house.
    const own = all.filter(({ id }) => id === "file:a.ts");
    expect(own.map(({ kind }) => kind)).toEqual(["home"]);
  });

  it("is the house itself beside its board", () => {
    expect(ahead(0, 20)?.id).toBe("file:a.ts");
  });

  it("is a post where ways part, which stands for no code", () => {
    const post = ahead(-6, 22);
    expect(post?.kind).toBe("sign");
    expect(post?.id ?? post?.names).toBeUndefined();
  });
});
