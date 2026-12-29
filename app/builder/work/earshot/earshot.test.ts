import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import type { MeasuredLand } from "@gaia/land";
import type { Placed } from "@gaia/plan";
import { describe, expect, it } from "vitest";
import type { EarshotRecord } from "../../earshot.ts";
import { laid } from "../../laid.ts";
import { Shelf } from "../../shelf.ts";
import { recordsIn } from "../../shelved.ts";
import { isWaterWork, listsOf, waterWorksOf } from "./index.ts";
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
    shelf.putApart(laid(record), "earshot");
    const [file] = (await shelf.done()) as [string];
    const bytes = gunzipSync(await readFile(join(folder, file)));
    expect(recordsIn(bytes)).toEqual([record]);
  } finally {
    await rm(folder, { recursive: true });
  }
});

const placedAt = (
  kind: string,
  chosen: Record<string, string>,
  quality: number,
  x: number,
  z: number,
): Placed =>
  ({
    kind,
    chosen,
    x,
    z,
    reach: 4,
    foot: 3,
    entity: { importance: 0.6, quality },
  }) as unknown as Placed;

const levelLand = (
  streams: readonly {
    readonly points: readonly (readonly [number, number])[];
  }[] = [],
): MeasuredLand =>
  ({
    plan: {
      size: 120,
      ground: { streams, waters: [] },
    },
    wild: { seaward: undefined, toSea: () => 100 },
    held: { yards: { places: [] } },
  }) as unknown as MeasuredLand;

describe("built water sound emitters", () => {
  it("emits brook sound points for healthy fountains, aqueduct arches, arcades, weirs, and watermills", () => {
    const healthy = [
      placedAt("civic", { kind: "fountain" }, 0.9, 10, -4),
      placedAt("civic", { kind: "aqueduct-arch" }, 0.78, -12, 8),
      placedAt("landmark", { form: "arcade" }, 0.85, 22, 16),
      placedAt("waterfront", { kind: "weir" }, 0.6, -5, -18),
      placedAt("working", { kind: "watermill" }, 0.92, 30, -24),
    ];

    for (const feature of healthy) {
      expect(isWaterWork(feature)).toBe(true);
    }
    expect(waterWorksOf(healthy)).toEqual([
      [10, -4],
      [-12, 8],
      [22, 16],
      [-5, -18],
      [30, -24],
    ]);

    const { brooks } = listsOf(levelLand(), healthy);
    expect(Array.from(brooks)).toEqual([
      10, -4, -12, 8, 22, 16, -5, -18, 30, -24,
    ]);
  });

  it("silences ruined and failing water features while ignoring non-water buildings", () => {
    const silent = [
      // Ruined (quality <= 0.48 -> wholeness 0, age 4) and failing (quality 0.52 -> wholeness < 0.25, age 3).
      placedAt("civic", { kind: "fountain" }, 0.25, 1, 2),
      placedAt("civic", { kind: "aqueduct-arch" }, 0.52, 3, 4),
      placedAt("landmark", { form: "arcade" }, 0.3, 5, 6),
      placedAt("waterfront", { kind: "weir" }, 0.5, 7, 8),
      placedAt("working", { kind: "watermill" }, 0.2, 9, 10),
      // Healthy structures without running water.
      placedAt("civic", { kind: "gazebo" }, 0.95, 11, 12),
      placedAt("landmark", { form: "hall" }, 0.95, 13, 14),
      placedAt("waterfront", { kind: "dock" }, 0.95, 15, 16),
      placedAt("working", { kind: "workshop" }, 0.95, 17, 18),
      placedAt("home", {}, 0.95, 19, 20),
    ];

    expect(waterWorksOf(silent)).toEqual([]);

    // Natural streams remain intact alongside built emitters when combined in `listsOf`.
    const fountain = placedAt("civic", { kind: "fountain" }, 0.9, 40, -15);
    const { brooks } = listsOf(
      levelLand([
        {
          points: [
            [0, 0],
            [11, 0],
          ],
        },
      ]),
      [...silent, fountain],
    );
    expect(brooks.length).toBeGreaterThanOrEqual(4);
    expect([brooks[brooks.length - 2], brooks[brooks.length - 1]]).toEqual([
      40, -15,
    ]);
  });
});
