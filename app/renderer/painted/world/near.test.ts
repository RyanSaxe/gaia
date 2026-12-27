import { type Camera, cameraOf } from "@gaia/draw";
import { describe, expect, it } from "vitest";
import type { WorldRecord } from "../../../builder/records.ts";
import { type Item, Near } from "./near.ts";
import type { Place } from "./sight.ts";

const MB = 2 ** 20;

/** The marks of a tree that stands so many meters toward -z. */
const tree = (build: string, ...ahead: readonly number[]): Item => ({
  name: `near ${build}`,
  address: "",
  stretch: { from: 0, length: 1 },
  print: "",
  bytes: MB,
  places: ahead.map((z) => ({ x: 0, z: -z })),
  wide: 10,
  until: 110,
  needs: [],
});

const recordOf = (name: string): WorldRecord =>
  ({ type: "near", build: name.replace("near ", ""), bags: {} }) as const;

/** Somebody who stands so many meters toward -z and looks there, or back. */
const looking = (z: number, back = false): Camera =>
  cameraOf(
    { at: [0, 2, -z], yaw: back ? Math.PI : 0, pitch: 0 },
    { upright: 0.6, near: 0.1, far: 1e4, width: 1600, height: 900, fine: 2 },
    true,
  );
const placeOf = ({ eye: { at } }: Camera): Place => ({ x: at[0], z: at[2] });

interface Stage {
  readonly near: Near;
  /** The names of all that is on the chip, in the order in which it came. */
  readonly held: readonly string[];
  readonly lost: readonly string[];
  /** Those that can't be read, by their names. */
  readonly broken: Set<string>;
  /** Lets some pictures go by, with somebody who looks or with nobody. */
  readonly pass: (camera: Camera, isSeen?: boolean) => Promise<void>;
}

function stage(
  items: readonly Item[],
  most = 100 * MB,
  mostClumps?: number,
): Stage {
  const held: string[] = [];
  const lost: string[] = [];
  const broken = new Set<string>();
  const near = new Near(items, {
    most,
    ...(mostClumps !== undefined && { mostClumps }),
    read: async ({ name }): Promise<WorldRecord> => {
      if (broken.has(name)) throw new Error("cut short");
      return recordOf(name);
    },
    hold: (record): number => {
      held.push(record.type === "near" ? `near ${record.build}` : "");
      return MB;
    },
    release: (name): void => void held.splice(held.indexOf(name), 1),
    lost: (name): void => void lost.push(name),
    clock: (): number => 0,
  });
  const pass = async (camera: Camera, isSeen = true): Promise<void> => {
    for (let i = 0; i < 20; i++) {
      near.follow([placeOf(camera)], isSeen ? camera : undefined);
      near.take(1, isSeen ? camera : undefined);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    }
  };
  return { near, held, lost, broken, pass };
}

describe("what is near", () => {
  it("comes with the person and goes when they have left", async () => {
    const { held, pass } = stage([tree("oak", 100), tree("ash", 600)]);
    await pass(looking(0), false);
    expect(held).toEqual(["near oak"]);
    await pass(looking(500), false);
    expect(held).toEqual(["near ash"]);
  });

  it("stays while somebody walks to and fro at its edge", async () => {
    const { held, pass } = stage([tree("oak", 300)]);
    await pass(looking(165));
    await pass(looking(140));
    expect(held).toEqual(["near oak"]);
  });

  it("never changes before somebody's eyes", async () => {
    const { held, pass } = stage([tree("oak", 60)]);
    await pass(looking(0));
    expect(held).toEqual([]);
    await pass(looking(0, true));
    expect(held).toEqual(["near oak"]);
  });

  it("doesn't change a far tree before somebody's eyes either, until its cell is drawn in its place", async () => {
    const oak = tree("oak", 150);
    // The cell reaches from 100 to 164 meters.
    const places = [{ x: 0, z: -150, cell: { x: -32, z: -164 } }];
    const { held, pass } = stage([{ ...oak, places }]);
    await pass(looking(0));
    expect(held).toEqual([]);
    await pass(looking(-20));
    expect(held).toEqual(["near oak"]);
  });

  it("keeps to its limit, and has the nearest", async () => {
    const items = [tree("elm", 150), tree("oak", 50), tree("ash", 90)];
    const { near, held, pass } = stage(items, 2 * MB);
    await pass(looking(0), false);
    expect(held).toEqual(["near oak", "near ash"]);
    await pass(looking(140), false);
    expect(held.toSorted()).toEqual(["near ash", "near elm"]);
    expect(near.bytes).toBe(2 * MB);
  });

  it("has what others need before them, and until they have gone", async () => {
    const list = { ...tree("cell", 100), needs: ["near set"] };
    const { held, pass } = stage([{ ...tree("set"), places: [] }, list]);
    await pass(looking(0), false);
    expect(held).toEqual(["near set", "near cell"]);
    await pass(looking(900), false);
    expect(held).toEqual([]);
  });

  it("goes on without one that can't be read, and says so once", async () => {
    const { near, held, lost, broken, pass } = stage([
      tree("oak", 50),
      tree("ash", 90),
    ]);
    broken.add("near oak");
    await pass(looking(0), false);
    expect(held).toEqual(["near ash"]);
    expect(lost).toEqual(["near oak"]);
    expect(near.lacks({ x: 0, z: 0 })).toBe(false);
  });

  it("keeps clumps within their own room while still holding nearer marks", async () => {
    const clump = (build: string, z: number): Item => ({
      ...tree(build, z),
      isClump: true,
    });
    const items = [
      clump("oak", 50),
      clump("ash", 80),
      tree("birch", 90),
      clump("elm", 170),
    ];
    const { held, lost, pass } = stage(items, 3 * MB, MB);
    await pass(looking(0), false);
    expect(held.toSorted()).toEqual(["near birch", "near oak"]);
    expect(lost).toEqual([]);
    await pass(looking(160), false);
    expect(held).toContain("near elm");
    expect(held).not.toContain("near oak");
    expect(lost).toEqual([]);
  });
});
