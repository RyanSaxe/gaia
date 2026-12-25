import { Parts } from "@gaia/forms";
import { type Skin, landOf, measured, reliefOn } from "@gaia/land";
import { type OutputFile, build } from "esbuild";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import { Worker } from "node:worker_threads";
import { describe, expect, it } from "vitest";
import { type Square, readOf } from "./reading.ts";
import { planOf } from "./world.ts";

/** Laying out a world and its ground takes some seconds, and many times that on a busy machine. */
const SLOW = 120_000;

const plan = planOf(60);
const held = measured(plan);
const land = landOf(plan, held);
const homes = plan.placed.filter(
  (p) => p.stature === "walls" && p.seat !== "heart",
);

const inside = (x: number, z: number): boolean => land.past(x, z) < 0;

/** Places all over the land, some eleven meters apart. */
const places = Array.from({ length: 60 * 60 }, (_, k): [number, number] => [
  ((k % 60) - 30) * 11.3,
  (Math.floor(k / 60) - 30) * 11.3,
]).filter(([x, z]) => inside(x, z));

/** What each of several threads reads of the same squares, when all of them ask at the same moment. */
async function readTogether(
  threads: number,
  squares: readonly Square[],
): Promise<number[][][]> {
  // Node runs a thread only from plain JavaScript.
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("./walker.ts", import.meta.url))],
    bundle: true,
    platform: "node",
    format: "cjs",
    write: false,
  });
  const code = (outputFiles[0] as OutputFile).text;
  const waiting = new Int32Array(new SharedArrayBuffer(4)).fill(threads);
  const workerData = { plan, held: measured(plan), squares, waiting };
  const all = Array.from({ length: threads }, async () => {
    const thread = new Worker(code, { eval: true, workerData });
    const [read] = (await once(thread, "message")) as [number[][]];
    return read;
  });
  return Promise.all(all);
}

/** Earth in one plain color. */
const plain: Skin = (mesh) => [{ mesh, row: 0, patch: 1, rough: 0.3 }];

describe("the land as it is painted", () => {
  const near = homes[0] ?? { x: 0, z: 0 };
  const [i, j] = [Math.floor(near.x / 48), Math.floor(near.z / 48)];

  it(
    "gives a square the same paint whatever was painted before it",
    () => {
      const alone = reliefOn(land, plain, new Parts()).square(i, j, 1);
      const relief = reliefOn(land, plain, new Parts());
      relief.square(i + 1, j, 0);
      relief.hills();
      const after = relief.square(i, j, 1);
      expect(after.placed).toEqual(alone.placed);
      expect(after.washes).toEqual(alone.washes);
      expect(after.bags).toEqual(alone.bags);
    },
    SLOW,
  );

  it(
    "lays every lake and pond at its level, as deep as the ground under it",
    () => {
      const { waters } = reliefOn(land, plain, new Parts());
      for (const { level, at } of land.stills) {
        const own = waters.find((w) => w.at === at);
        const [sheet] = own?.paint().water ?? [];
        expect(sheet?.mesh.index.length).toBeGreaterThan(0);
        for (const [k, deep] of (sheet?.depth ?? []).entries()) {
          const [x, y, z] = [0, 1, 2].map(
            (axis) => sheet?.mesh.positions[k * 3 + axis],
          ) as [number, number, number];
          expect(y).toBe(level);
          if (deep > 0 && land.shore(x, z) < 0) {
            expect(land.height(x, z)).toBeCloseTo(level - deep, 4);
          }
        }
      }
    },
    SLOW,
  );
});

describe("the land of a painted world", () => {
  it(
    "is the same for many threads that ask for the same ground at once",
    async () => {
      const middle = homes[0] ?? { x: 0, z: 0 };
      const squares = [0, 1, 2, 3, 4, 5].map((k): Square => [
        Math.floor(middle.x / 48) + (k % 3) - 1,
        Math.floor(middle.z / 48) + (k >> 1) - 1,
      ]);
      const alone = squares.map((square) => readOf(land, square));
      const all = await readTogether(4, squares);
      for (const read of all) expect(read).toEqual(alone);
    },
    SLOW,
  );

  it(
    "gives every home level ground, clear of the water",
    () => {
      for (const { x, z } of homes) {
        const h = land.height(x, z);
        for (const [dx, dz] of [
          [2, 0],
          [-2, 0],
          [0, 2],
          [0, -2],
        ] as const) {
          expect(Math.abs(land.height(x + dx, z + dz) - h)).toBeLessThan(0.3);
        }
        expect(land.water(x, z)).toBeUndefined();
      }
    },
    SLOW,
  );

  it(
    "keeps every brook in its bed, under open water",
    () => {
      for (const brook of land.brooks) {
        const dry = brook.filter(
          ({ x, z }) => inside(x, z) && land.water(x, z) === undefined,
        );
        expect(dry.length / brook.length).toBeLessThan(0.02);
      }
    },
    SLOW,
  );

  it(
    "is steeper than turf can hold only where there is rock or a bank by the water",
    () => {
      const steep = places.filter(([x, z]) => {
        const [, up] = land.normal(x, z);
        const isWet = land.damp(x, z) > 0 || land.brook(x, z) < 6;
        return up < 0.7 && land.cliff(x, z) === 0 && !isWet;
      });
      expect(steep).toEqual([]);
    },
    SLOW,
  );
});
