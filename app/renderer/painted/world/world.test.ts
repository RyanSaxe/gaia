import { type Camera, cameraOf } from "@gaia/draw";
import { describe, expect, it } from "vitest";
import type { LandRecord, WorldRecord } from "../../../builder/records.ts";
import { nameOfRecord } from "./names.ts";
import { BrokenWorld } from "./opening.ts";
import { World, type WorldOptions } from "./world.ts";

const at = (x: number, z: number): LandRecord["things"][number]["stand"] => ({
  at: [x, 0, z],
  yaw: 0,
  scale: 1,
  lean: [0, 0],
});

/** Only what the loading asks of a record. */
const record = (own: object): WorldRecord => own as WorldRecord;

const thing = (build: string): WorldRecord =>
  record({
    type: "thing",
    build,
    kind: "tree",
    radius: 3,
    height: 8,
    front: 0,
    isSoftNear: false,
    look: { bags: {}, sweeps: [], shapes: [] },
    solids: [],
    lamps: [],
  });

const FILES: Readonly<Record<string, readonly WorldRecord[]>> = {
  "world/a/land.0.bin": [thing("oak")],
  "world/a/land.1.bin": [thing("ash")],
  "world/a/first.0.bin.gz": [
    record({
      type: "land",
      plan: { size: 800 },
      things: [
        { id: "a", build: "oak", stand: at(0, -50) },
        { id: "b", build: "ash", stand: at(0, 390) },
      ],
      index: {
        files: ["land.0.bin", "land.1.bin", "close.0.bin", "close.1.bin"],
        names: ["oak", "ash", "near oak", "near ash"],
        places: Uint32Array.from(
          [0, 1, 2, 3].flatMap((file) => [file, 0, 9, 10, 0, 0]),
        ),
      },
    }),
    record({ type: "parts" }),
  ],
  "world/a/close.0.bin": [record({ type: "near", build: "oak", bags: {} })],
  "world/a/close.1.bin": [record({ type: "near", build: "ash", bags: {} })],
};

const eyeAt = (z: number): Camera =>
  cameraOf(
    { at: [0, 2, z], yaw: 0, pitch: 0 },
    { upright: 0.6, near: 0.1, far: 1e4, width: 1600, height: 900, fine: 2 },
    true,
  );

interface Stage {
  readonly held: string[];
  readonly shares: number[];
  readonly broken: string[];
  readonly options: WorldOptions;
}

/** `cut` names files that can't be read. */
function stage(cut: readonly string[] = []): Stage {
  const [held, shares, broken]: [string[], number[], string[]] = [[], [], []];
  const options: WorldOptions = {
    files: Object.keys(FILES),
    read: async (address): Promise<readonly WorldRecord[]> => {
      if (cut.some((name) => address.includes(name))) throw new Error("cut");
      return FILES[address] ?? [];
    },
    drawers: () => ({
      hold: (own): number => held.push(nameOfRecord(own)) && 1,
      release: (name): void => void held.splice(held.indexOf(name), 1),
      makeRoom: (): void => {},
      arrange: (): void => {},
    }),
    progress: (share): void => void shares.push(share),
    broken: ({ file }): void => void broken.push(file),
    pace: {
      turn: 8,
      rest: () => new Promise((go) => void setTimeout(go)),
      clock: () => performance.now(),
    },
  };
  return { held, shares, broken, options };
}

describe("a world", () => {
  it("opens with the land and the shared parts first, and tells how far it is", async () => {
    const { held, shares, options } = stage();
    const { land, bytes } = await World.open(options);
    expect(held).toEqual(["parts", "oak", "ash"]);
    expect(shares).toEqual([0.5, 1]);
    expect(land.things).toHaveLength(2);
    expect(bytes).toBe(2);
  });

  it("does not open when a file can't be read, and names it", async () => {
    const opening = World.open(stage(["land.1"]).options);
    await expect(opening).rejects.toThrow(BrokenWorld);
    await expect(opening).rejects.toMatchObject({
      file: "world/a/land.1.bin",
    });
  });

  it("is ready at a place once all is there that shows near it", async () => {
    const { held, options } = stage();
    const world = await World.open(options);
    expect(await world.ready({ x: 0, z: 0 }, 2)).toBe(true);
    expect(held).toContain("near oak");
    expect(held).not.toContain("near ash");
  });

  it("goes on when a file breaks while somebody walks, and says so once", async () => {
    const { broken, options } = stage(["close."]);
    const world = await World.open(options);
    expect(await world.ready({ x: 0, z: 0 }, 2)).toBe(true);
    expect(await world.ready({ x: 0, z: 380 }, 2)).toBe(true);
    expect(broken).toEqual(["world/a/close.0.bin"]);
  });

  it("has what it lacked once its files are mended", async () => {
    const cut = ["close.0"];
    const { held, broken, options } = stage(cut);
    const world = await World.open(options);
    const ready = (): Promise<boolean> => world.ready({ x: 0, z: 0 }, 2);
    await ready();
    expect(held).not.toContain("near oak");
    world.mend();
    await ready();
    expect(broken).toHaveLength(2);
    cut.length = 0;
    world.mend();
    await ready();
    expect(held).toContain("near oak");
  });

  it("keeps the place where somebody goes ready until they are there", async () => {
    const { held, options } = stage();
    const world = await World.open(options);
    const standAt = (z: number): void => world.follow(eyeAt(z), 2);
    standAt(-380);
    await world.ready({ x: 0, z: 380 }, 2);
    standAt(-380);
    expect(held).toContain("near ash");
  });
});
