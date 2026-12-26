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
/** What a click there means, where a hill may lie behind it. */
const over = (height: number, hill = 0): Target | undefined =>
  meant(toward(height), [CASTLE], (_, z) => (z < -60 ? hill : 0));

describe("a castle", () => {
  it("can be clicked up to the top of its tower, before the sky", () => {
    expect([4, 14, 22].map((height) => over(height)?.id)).toEqual([
      "dir:src",
      "dir:src",
      "dir:src",
    ]);
    expect(over(40)).toBeUndefined();
  });

  it("leaves the land behind it to whoever clicks that", () => {
    expect(over(14, 90)).toBeUndefined();
  });

  it("doesn't count as seen over the roof of a house before it", () => {
    // Whoever looks for a place before the castle asks with `pick`. The house ends for it at its walls, and its roof hides the tower all the same.
    const house = { ...CASTLE, id: "file:a.ts", kind: "home", z: 25 };
    expect(pick(toward(22), [house, CASTLE], () => 0)).toBeUndefined();
  });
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
