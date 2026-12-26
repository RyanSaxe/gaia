import { type Camera, Scene, cameraOf } from "@gaia/draw";
import { expect, it } from "vitest";
import type { LandRecord } from "../../builder/records.ts";
import type { PaintedWorld } from "../../world-service/protocol.ts";
import { Change } from "./change.ts";
import type { NextLand, Painter } from "./painter.ts";
import { BrokenWorld } from "./world/opening.ts";

const SIZE = { kind: "home", radius: 4, height: 6, front: 0 } as const;

/** The maps of a land of 800 meters whose colors have another value at one point. */
const mapsWith = (point = -1): Pick<LandRecord, "countries" | "dry"> => {
  const map = { n: 80, span: 800 };
  const data = new Uint8Array(80 * 80);
  data[point] = 9;
  return {
    dry: { ...map, data },
    countries: { ...map, shares: new Uint8Array(80 * 80 * 4) },
  };
};

/** A land with one house, so many meters toward -z, as a change asks about it. */
function landWith(
  z: number,
  tinted?: number,
): Pick<Painter["world"], "land" | "scene"> {
  const stand = { at: [0, 0, z], yaw: 0, scale: 1, lean: [0, 0] } as const;
  const things = [{ id: "house", build: "house", stand }];
  const scene = new Scene({
    size: 800,
    cell: 64,
    height: (): number => 0,
    things,
    builds: [
      { ...SIZE, name: "house", hasSurfaces: true, hasSoft: false, walls: [] },
    ],
    pieces: [],
    cells: [],
  });
  const land = { things, ...mapsWith(tinted) };
  return { land, scene } as unknown as Painter["world"];
}

const worldOf = (world: string): PaintedWorld => ({
  name: "code",
  world,
  files: { sky: "", land: [world] },
  pictures: {},
});

const looking = (back = false): Camera =>
  cameraOf(
    { at: [0, 2, 0], yaw: back ? Math.PI : 0, pitch: 0 },
    { upright: 0.6, near: 0.1, far: 1e4, width: 1600, height: 900, fine: 2 },
    true,
  );

/** Lets go on what is being read. */
const pass = (): Promise<void> => new Promise((go) => void setTimeout(go));

/** A page in the world "a", whose house stands 200 meters off. In "b" it has moved on, "cut" can't be read. */
function pageIn(): {
  readonly change: Change;
  readonly log: string[];
  /** Hides the window. */
  readonly hide: () => void;
} {
  const log: string[] = [];
  let world = landWith(-200);
  const painter = {
    get world() {
      return {
        ...world,
        mend: (): void => void log.push("mended"),
        ready: async (): Promise<boolean> => true,
      };
    },
    next: async ([name]: readonly string[]): Promise<NextLand> => {
      await Promise.resolve();
      if (name === "cut") throw new BrokenWorld("cut/land.0", "cut");
      // In "pale" only a spot of the ground has another color, 300 meters toward +z.
      const next = {
        ...(name === "pale" ? landWith(-200, 70 * 80 + 40) : landWith(-230)),
        name,
      };
      const names = { leaving: new Set(), coming: new Set() };
      return { world: { ...next, ...names } } as unknown as NextLand;
    },
    *turnTo({ world: next }: NextLand): Generator<void, void> {
      log.push(`begins ${(next as unknown as { name: string }).name}`);
      yield;
      world = next;
    },
  } as unknown as Painter;
  let time = 0;
  let isHidden = false;
  const hide = (): void => {
    isHidden = true;
  };
  const change = new Change("a", {
    painter,
    ready: async (): Promise<{ settle: () => void }> => ({
      settle: (): void => void log.push("settled"),
    }),
    broken: ({ file }): void => void log.push(`broken ${file}`),
    shown: (name): void => void log.push(`shown ${name}`),
    here: (): { x: number; z: number } => ({ x: 0, z: 0 }),
    isHidden: (): boolean => isHidden,
    clock: (): number => time++,
    rest: async (): Promise<void> => {},
  });
  return { change, log, hide };
}

it("the next world comes little by little where nobody sees the land, and then the service hears of it", async () => {
  const { change, log } = pageIn();
  change.offer(worldOf("b"));
  expect(change.goOn(1)).toBe(true);
  expect(log).toEqual([]);
  await pass();
  expect(change.goOn(1)).toBe(false);
  expect(log).toEqual(["begins b"]);
  // The land is about to be drawn.
  change.finish();
  expect(log).toEqual(["begins b", "settled", "shown b"]);
  expect(change.goOn(1)).toBe(true);
});

it("behind an open page it waits while a difference is in view", async () => {
  const { change } = pageIn();
  expect(change.isSeenBy(looking())).toBe(false);
  change.offer(worldOf("b"));
  await pass();
  expect(change.isSeenBy(looking())).toBe(true);
  expect(change.isSeenBy(looking(true))).toBe(false);
});

it("behind an open page another color of the ground only counts where it is in view", async () => {
  const { change } = pageIn();
  change.offer(worldOf("pale"));
  await pass();
  expect(change.isSeenBy(looking(true))).toBe(true);
  expect(change.isSeenBy(looking())).toBe(false);
});

it("the newest world counts, and the one that is shown was only mended", async () => {
  const { change, log } = pageIn();
  change.offer(worldOf("b"));
  change.offer(worldOf("c"));
  await pass();
  change.unseen();
  expect(log).toEqual(["begins c", "settled", "shown c"]);
  change.offer(worldOf("c"));
  expect(log.at(-1)).toBe("mended");
});

it("in a window that is hidden already it comes as soon as it is read", async () => {
  const { change, log, hide } = pageIn();
  hide();
  change.offer(worldOf("b"));
  await pass();
  expect(log).toEqual(["begins b", "settled", "shown b"]);
});

it("a world that can't be read is reported, and one walks on in the old one", async () => {
  const { change, log } = pageIn();
  change.offer(worldOf("cut"));
  await pass();
  change.unseen();
  expect(log).toEqual(["broken cut/land.0"]);
});
