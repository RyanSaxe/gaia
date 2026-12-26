import { cameraOf } from "@gaia/draw";
import { expect, it } from "vitest";
import type { LandRecord, WorldRecord } from "../../../builder/records.ts";
import { BrokenWorld } from "./opening.ts";
import { World, type WorldOptions } from "./world.ts";

/** Only what the loading asks of a record. */
const record = (own: object): WorldRecord => own as WorldRecord;

/** A tree with a number that stands for all that is drawn of it. */
interface Tree {
  readonly drawn: number;
  readonly z: number;
}
type Trees = Readonly<Record<string, Tree>>;

const LOOK = { low: [0, 0, 0], high: [1, 1, 1], bags: {}, sweeps: [] } as const;

/** The land and the parts of a world of trees, each with its marks for close by. */
function firstOf(trees: Trees): readonly WorldRecord[] {
  const names = Object.keys(trees);
  const all = [...names, ...names.map((name) => `near ${name}`)];
  const land = {
    type: "land",
    plan: { size: 400 },
    tables: {},
    things: names.map((build) => ({
      id: build,
      build,
      stand: { at: [0, 0, trees[build]?.z], yaw: 0, scale: 1, lean: [0, 0] },
    })),
    index: {
      files: ["land.0.bin", "close.0.bin"],
      names: all,
      places: Uint32Array.from(
        all.flatMap((name, i) => {
          const { drawn } = trees[name.replace("near ", "")] as Tree;
          return [name.startsWith("near") ? 1 : 0, i, 1, 10, drawn, 0];
        }),
      ),
    },
  };
  const parts = {
    type: "parts",
    ids: [],
    marks: new Uint32Array(),
    heads: new Float32Array(),
  };
  return [record(land), record(parts)];
}

const filesOf = (world: string): string[] =>
  ["first.0.bin.gz", "land.0.bin", "close.0.bin"].map(
    (file) => `${world}/${file}`,
  );
const nameOf = (own: WorldRecord): string => {
  if (own.type === "thing") return own.build;
  return own.type === "near" ? `near ${own.build}` : own.type;
};

/** A folder with worlds, a drawer that notes what it holds, and which records were read. */
function folderWith(worlds: Readonly<Record<string, Trees>>): {
  readonly held: Map<string, number>;
  readonly touched: string[];
  readonly read: string[];
  readonly options: (world: string) => WorldOptions;
} {
  const held = new Map<string, number>();
  const [touched, read]: [string[], string[]] = [[], []];
  return {
    held,
    touched,
    read,
    options: (world) => ({
      files: filesOf(world),
      read: async (address, stretches): Promise<readonly WorldRecord[]> => {
        const [name = "", file = ""] = address.split("/");
        const trees = worlds[name];
        if (trees === undefined) throw new Error("It is gone.");
        const first = firstOf(trees);
        if (file.startsWith("first")) return first;
        const { index } = first[0] as LandRecord;
        return (stretches ?? []).map(({ from }) => {
          const own = index.names[from] as string;
          const build = own.replace("near ", "");
          read.push(`${name}: ${own}`);
          const drawn = trees[build]?.drawn;
          if (own !== build) return record({ type: "near", build, drawn });
          return record({
            type: "thing",
            build,
            kind: "tree",
            radius: 3,
            height: 8,
            front: 0,
            look: { ...LOOK, shapes: [], pools: [] },
            solids: [],
            lamps: [],
            drawn,
          });
        });
      },
      drawers: () => ({
        hold: (own): number => {
          touched.push(`+${nameOf(own)}`.replace(" ", "_"));
          const { drawn = 0 } = own as unknown as { readonly drawn?: number };
          return held.set(nameOf(own), drawn) && 10;
        },
        release: (name): void => {
          touched.push(`-${name}`.replace(" ", "_"));
          held.delete(name);
        },
        makeRoom: (): void => {},
        arrange: (): void => {},
      }),
      progress: (): void => {},
      broken: (): void => {},
      pace: {
        turn: 8,
        rest: () => new Promise((go) => void setTimeout(go)),
        clock: () => performance.now(),
      },
    }),
  };
}

const HERE = { x: 0, z: 0 };
const OLD: Trees = {
  oak: { drawn: 1, z: -20 },
  ash: { drawn: 2, z: -30 },
  elm: { drawn: 3, z: -40 },
};
/** The ash looks otherwise, the elm is gone and a fir has come. */
const NEW: Trees = {
  oak: { drawn: 1, z: -20 },
  ash: { drawn: 9, z: -30 },
  fir: { drawn: 4, z: -50 },
};

function turned(world: World, next: Awaited<ReturnType<World["next"]>>): World {
  const steps = world.turnTo(next);
  let step = steps.next();
  while (step.done !== true) step = steps.next();
  return step.value;
}

it("the next world only touches what differs, and what is the same stays where it lies", async () => {
  const { held, touched, read, options } = folderWith({
    old: OLD,
    new: NEW,
  });
  const world = await World.open(options("old"));
  await world.ready(HERE, 20);
  expect(held.get("near oak")).toBe(1);
  touched.length = read.length = 0;

  const next = await world.next(filesOf("new"));
  // Somebody still walks in the old one.
  expect(touched).toEqual([]);
  expect(read).toEqual(["new: ash", "new: fir"]);

  const after = turned(world, next);
  expect(new Set(touched)).toEqual(
    new Set("-ash -elm +parts +ash +fir -near_ash -near_elm".split(" ")),
  );
  expect(after.land.things.map(({ id }) => id)).toEqual(["oak", "ash", "fir"]);
  await after.ready(HERE, 20);
  held.delete("parts");
  expect(Object.fromEntries(held)).toEqual({
    oak: 1,
    ash: 9,
    fir: 4,
    "near oak": 1,
    "near ash": 9,
    "near fir": 4,
  });
});

it("looks like the next world to whoever looks, once it has changed", async () => {
  const { options } = folderWith({ old: OLD, new: NEW });
  const world = await World.open(options("old"));
  const after = turned(world, await world.next(filesOf("new")));
  const camera = cameraOf(
    { at: [0, 2, 0], yaw: 0, pitch: 0 },
    { upright: 0.6, near: 0.1, far: 1e4, width: 1600, height: 900, fine: 2 },
    true,
  );
  after.follow(camera, 2);
  const shells = [...after.shells].map((own) => "build" in own && own.build);
  expect(shells).toEqual(["oak", "ash", "fir"]);
});

it("a next world that can't be read leaves the one that is there as it is", async () => {
  const { held, touched, options } = folderWith({ old: OLD });
  const world = await World.open(options("old"));
  touched.length = 0;
  await expect(world.next(filesOf("gone"))).rejects.toThrow(BrokenWorld);
  expect(touched).toEqual([]);
  await world.ready(HERE, 20);
  expect(held.get("near elm")).toBe(3);
});
