import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import type { EarshotRecord } from "../../earshot.ts";
import { laid } from "../../laid.ts";
import { Shelf } from "../../shelf.ts";
import { recordsIn } from "../../shelved.ts";
import { type Standing, healthFrom, weightFrom } from "./mood.ts";
import { byte, patchesOf, sheetOf } from "./sheets.ts";
import { type Block, type View, viewsOver } from "./view.ts";

const TURN = 2 * Math.PI;

const HOUSE = { radius: 4, low: -3, high: 9 } as const;
/** The view from the middle of level land. */
const viewPast = (blocks: readonly Block[]): View =>
  viewsOver(() => 0, blocks, 100)(0, 0);

describe("how far the land opens", () => {
  it("is open over free land and closed among houses", () => {
    const ring = Array.from({ length: 24 }, (_, k) => ({
      ...HOUSE,
      x: 20 * Math.sin((k * TURN) / 24),
      z: 20 * Math.cos((k * TURN) / 24),
    }));
    expect(viewPast([]).open).toBeGreaterThan(0.9);
    expect(viewPast(ring).open).toBeLessThan(0.05);
  });

  it("looks away from what stands in the way", () => {
    const west = Array.from({ length: 24 }, (_, k) => ({
      ...HOUSE,
      x: -20,
      z: k * 5 - 60,
    }));
    const { open, toward } = viewPast(west);
    expect(open).toBeGreaterThan(0.5);
    expect(Math.abs(toward - TURN / 4)).toBeLessThan(0.6);
  });
});

const thing = (kind: string, importance: number, x: number): Standing => ({
  kind,
  entity: { importance } as Standing["entity"],
  x,
  z: 0,
});

describe("how a place is doing", () => {
  it("is as well as the land around it, with no sharp edge", () => {
    const health = healthFrom((x) => (x < 0 ? 1 : 0));
    expect(health(-50, 0)).toBe(1);
    expect(health(50, 0)).toBe(0);
    const between = health(0, 0);
    expect(between).toBeGreaterThan(0);
    expect(between).toBeLessThan(1);
  });

  it("weighs most at the foot of what most depends on", () => {
    const weight = weightFrom([
      thing("landmark", 1, -50),
      thing("home", 0, 50),
    ]);
    expect(weight(-50, 0)).toBe(1);
    expect(weight(50, 0)).toBe(0);
    expect(weight(-150, 0)).toBe(0);
  });
});

const inLake = (x: number, z: number): number =>
  Number(Math.hypot(x - 5, z) < 12);

it("misses nothing wide by asking a slow question at fewer points", () => {
  let asked = 0;
  const all = sheetOf(40, 1, inLake);
  const few = patchesOf(40, 1, (x, z) => {
    asked++;
    return inLake(x, z);
  });
  expect(few).toEqual(all);
  expect(asked).toBeLessThan((all.side * all.side) / 2);
});

it("comes back from its file as it was", async () => {
  // An odd number of points, which a file rounds up to whole numbers of four bytes.
  const sheet = sheetOf(3, 1, (x, z) => byte((x + z + 6) / 12));
  const none = new Float32Array();
  const record: EarshotRecord = {
    type: "earshot",
    half: 3,
    under: sheet,
    crowns: sheet,
    health: sheet,
    weight: sheet,
    open: sheet,
    toward: sheet,
    lists: {
      houses: Float32Array.of(1.5, -2, 0.75),
      trees: Float32Array.of(-1, 2.25, 4, 1),
      brooks: none,
      shores: none,
      coast: none,
      gates: Float32Array.of(0.5, 0.25),
    },
  };
  const folder = await mkdtemp(join(tmpdir(), "gaia-earshot-"));
  try {
    const shelf = new Shelf(folder);
    await shelf.put(laid(record), "earshot");
    const [file] = (await shelf.done()) as [string];
    const bytes = gunzipSync(await readFile(join(folder, file)));
    expect(recordsIn(bytes)).toEqual([record]);
  } finally {
    await rm(folder, { recursive: true });
  }
});
