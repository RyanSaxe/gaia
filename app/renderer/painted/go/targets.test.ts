import { describe, expect, it } from "vitest";
import type { LandRecord, ThingRecord } from "../../../builder/records.ts";
import { type Target, pick } from "./pick.ts";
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
