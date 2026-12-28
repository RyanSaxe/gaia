import {
  type Age,
  BAGS,
  CLUMP_ROOM,
  type Form,
  MARK,
  PER_MARK,
  Paint,
  Parts,
  R,
  TIER_BUDGETS,
  awning,
  budgetFor,
  composeParts,
  glassArch,
  keepBudget,
  lanternPost,
  marksOf,
  pier,
  stonePlinth,
  waterwheel,
} from "@gaia/forms";
import { describe, expect, it } from "vitest";

/** Composing all six sub-parts and graining timber can exceed 5 s on a busy machine. */
const SLOW = 30_000;

const BUILDERS = [
  {
    name: "waterwheel",
    build: (age: Age, seed: number, parts: Parts): Form =>
      waterwheel({ age, seed }, parts),
    expectedSink: 1.2,
  },
  {
    name: "glassArch",
    build: (age: Age, seed: number, parts: Parts): Form =>
      glassArch({ age, seed }, parts),
    expectedSink: 0.4,
  },
  {
    name: "pier",
    build: (age: Age, seed: number, parts: Parts): Form =>
      pier({ age, seed }, parts),
    expectedSink: 1.2,
  },
  {
    name: "awning",
    build: (age: Age, seed: number, parts: Parts): Form =>
      awning({ age, seed }, parts),
    expectedSink: 0.4,
  },
  {
    name: "lanternPost",
    build: (age: Age, seed: number, parts: Parts): Form =>
      lanternPost({ age, seed }, parts),
    expectedSink: 0.45,
  },
  {
    name: "stonePlinth",
    build: (age: Age, seed: number, parts: Parts): Form =>
      stonePlinth({ age, seed }, parts),
    expectedSink: 1.2,
  },
] as const;

/** Serializable snapshot of every geometry, mark, wash, solid and lamp in a Form. */
function snapshotOf(form: Form): unknown {
  return {
    radius: form.radius,
    height: form.height,
    sink: form.sink,
    solids: form.solids,
    lamps: form.lamps,
    paints: form.paints.map(({ bags, built, wood, washes, placed }) => [
      BAGS.map((name) => bags[name].numbers),
      built.positions,
      built.rows,
      wood.positions,
      wood.rows,
      washes.map((w) => [
        w.row,
        w.shift,
        Array.from(w.mesh.positions),
        w.mesh.index,
      ]),
      placed,
    ]),
  };
}

function checkFiniteArray(arr: ArrayLike<number>): void {
  for (let i = 0; i < arr.length; i++) {
    expect(Number.isFinite(arr[i] as number)).toBe(true);
  }
}

/** Verifies every coordinate and scalar in a Form is finite (no NaN/Infinity). */
function assertFiniteForm(form: Form): void {
  expect(Number.isFinite(form.radius)).toBe(true);
  expect(Number.isFinite(form.height)).toBe(true);
  expect(Number.isFinite(form.sink)).toBe(true);
  expect(form.radius).toBeGreaterThan(0);
  expect(form.height).toBeGreaterThan(0);
  for (const paint of form.paints) {
    checkFiniteArray(paint.built.positions);
    checkFiniteArray(paint.built.normals);
    checkFiniteArray(paint.wood.positions);
    checkFiniteArray(paint.wood.normals);
    for (const wash of paint.washes) {
      checkFiniteArray(wash.mesh.positions);
      checkFiniteArray(wash.mesh.normals);
    }
    for (const bag of BAGS) checkFiniteArray(paint.bags[bag].numbers);
    for (const placed of paint.placed) {
      checkFiniteArray(placed.p);
      expect(Number.isFinite(placed.size)).toBe(true);
    }
  }
  for (const solid of form.solids) {
    checkFiniteArray(solid.at);
  }
  for (const lamp of form.lamps ?? []) {
    checkFiniteArray(lamp.at);
    if (lamp.reach !== undefined) {
      expect(Number.isFinite(lamp.reach)).toBe(true);
    }
  }
}

/** Minimum Y vertex coordinate across built solids, wood solids and washes. */
function minYOf(form: Form): number {
  let lowest = Infinity;
  const scan = (positions: ArrayLike<number>): void => {
    for (let i = 1; i < positions.length; i += 3) {
      lowest = Math.min(lowest, positions[i] as number);
    }
  };
  for (const paint of form.paints) {
    scan(paint.built.positions);
    scan(paint.wood.positions);
    for (const wash of paint.washes) scan(wash.mesh.positions);
  }
  return lowest;
}

/** Total marks in a given bag across direct strokes and placed parts. */
function bagCount(form: Form, bag: (typeof BAGS)[number]): number {
  let total = 0;
  for (const paint of form.paints) {
    total += paint.bags[bag].count;
    for (const placed of paint.placed) {
      if (placed.bag === bag) total += placed.marks;
    }
  }
  return total;
}

describe("shared sub-part builders", () => {
  it.each(BUILDERS)(
    "$name is pure and deterministic across seeds and shared Parts caches",
    ({ build }) => {
      const first = build(0, 42, new Parts());
      const warmed = new Parts();
      build(4, 99, warmed);
      const second = build(0, 42, warmed);
      const otherSeed = build(0, 43, new Parts());
      expect(snapshotOf(second)).toEqual(snapshotOf(first));
      expect(snapshotOf(otherSeed)).not.toEqual(snapshotOf(first));
    },
    SLOW,
  );

  it.each(BUILDERS)(
    "$name registers valid Parts (<= 64 marks/part), finite coordinates, and grounds to sink",
    ({ build, expectedSink }) => {
      const parts = new Parts();
      const thriving = build(0, 17, parts);
      const ruined = build(4, 17, parts);
      assertFiniteForm(thriving);
      assertFiniteForm(ruined);
      expect(thriving.sink).toBeCloseTo(expectedSink, 5);
      expect(minYOf(thriving)).toBeLessThanOrEqual(-expectedSink + 0.06);
      expect(parts.all.size).toBeGreaterThan(0);
      for (const [, numbers] of parts.all) {
        const count = numbers.length / PER_MARK;
        expect(count).toBeGreaterThanOrEqual(1);
        expect(count).toBeLessThanOrEqual(64);
      }
      expect(snapshotOf(ruined)).not.toEqual(snapshotOf(thriving));
    },
    SLOW,
  );

  it("lanternPost warms the night at age 0, dims through age 3, and extinguishes cleanly at age 4", () => {
    const parts = new Parts();
    const ages = ([0, 1, 2, 3, 4] as const).map((age) =>
      lanternPost({ age, seed: 7 }, parts),
    );
    const reaches = ages.map((f) => f.lamps?.[0]?.reach ?? 0);
    expect(reaches[0]).toBeGreaterThan(5);
    expect(reaches[1]).toBeLessThan(reaches[0] as number);
    expect(reaches[2]).toBeLessThan(reaches[1] as number);
    expect(reaches[3]).toBeGreaterThan(0);
    expect(reaches[3]).toBeLessThan(reaches[2] as number);
    expect(ages[4]?.lamps).toEqual([]);
    // At age 4 no R.lamp wood surfaces remain so the lantern stays dark at night.
    const lampRowsAt4 = ages[4]?.paints[0]?.wood.rows.filter(
      (r) => r === R.lamp,
    );
    expect(lampRowsAt4).toEqual([]);
    // Creeping moss appears in ruin.
    expect(bagCount(ages[4] as Form, "leaves")).toBeGreaterThan(0);
    // Night lantern glow halo stays neatly inside the glass housing radius (< 0.11m).
    const haloUse = ages[0]?.paints[0]?.placed.find((u) =>
      u.id.startsWith("parts/lantern-halo"),
    );
    expect(haloUse).toBeDefined();
    const haloNums = haloUse ? parts.all.get(haloUse.id) : undefined;
    expect(haloNums).toBeDefined();
    let maxReach = 0;
    if (haloUse && haloNums) {
      for (let i = 0; i < haloNums.length; i += PER_MARK) {
        const r =
          Math.hypot(haloNums[i] as number, haloNums[i + 2] as number) *
            haloUse.size +
          (haloNums[i + 3] as number) * haloUse.size;
        maxReach = Math.max(maxReach, r);
      }
    }
    expect(maxReach).toBeLessThan(0.11);
  });

  it("glassArch illuminates intact glass at age 0 and breaks panes with vines at age 4", () => {
    const fresh = glassArch({ age: 0, seed: 11 }, new Parts());
    const ruined = glassArch({ age: 4, seed: 11 }, new Parts());
    expect(fresh.lamps?.length).toBe(1);
    expect(ruined.lamps).toEqual([]);
    const freshGlass =
      fresh.paints[0]?.wood.rows.filter((r) => r === R.glass).length ?? 0;
    const ruinedGlass =
      ruined.paints[0]?.wood.rows.filter((r) => r === R.glass).length ?? 0;
    expect(freshGlass).toBeGreaterThan(ruinedGlass);
    expect(bagCount(ruined, "leaves")).toBeGreaterThan(
      bagCount(fresh, "leaves"),
    );
  });

  it("waterwheel clogs with moss and dries out from age 0 to age 4", () => {
    const fresh = waterwheel({ age: 0, seed: 5 }, new Parts());
    const ruined = waterwheel({ age: 4, seed: 5 }, new Parts());
    expect(bagCount(fresh, "bloom")).toBeGreaterThan(0);
    expect(bagCount(ruined, "bloom")).toBe(0);
    expect(bagCount(ruined, "leaves")).toBeGreaterThan(
      bagCount(fresh, "leaves"),
    );
  });

  it("pier sinks 1.2 m, drops planks and gathers moss at age 4", () => {
    const fresh = pier({ age: 0, seed: 9 }, new Parts());
    const ruined = pier({ age: 4, seed: 9 }, new Parts());
    expect(fresh.sink).toBe(1.2);
    expect(minYOf(fresh)).toBeLessThanOrEqual(-1.15);
    expect(ruined.paints[0]?.built.positions.length ?? 0).toBeLessThan(
      fresh.paints[0]?.built.positions.length ?? 0,
    );
  });

  it("awning fades stripes and tears canvas at age 4", () => {
    const fresh = awning({ age: 0, seed: 19, stripe: "coral" }, new Parts());
    const ruined = awning({ age: 4, seed: 19, stripe: "coral" }, new Parts());
    const freshTris =
      fresh.paints[0]?.washes.reduce(
        (sum, w) => sum + w.mesh.index.length,
        0,
      ) ?? 0;
    const ruinedTris =
      ruined.paints[0]?.washes.reduce(
        (sum, w) => sum + w.mesh.index.length,
        0,
      ) ?? 0;
    expect(ruinedTris).toBeLessThan(freshTris);
    expect(fresh.paints[0]?.washes.some((w) => w.row === R.coral)).toBe(true);
    expect(ruined.paints[0]?.washes.some((w) => w.row === R.coral)).toBe(false);
  });

  it("awning pins canopy edges and valance tops at flex 0 while billowing mid-canopy and valance tips", () => {
    const fresh = awning({ age: 0, seed: 19, stripe: "coral" }, new Parts());
    const [paint] = fresh.paints;
    if (paint === undefined) throw new Error("expected awning paint");
    expect(paint.washes.length).toBeGreaterThanOrEqual(10);
    // Every canopy top & underside stripe pairs identical flex, pinned to 0 at ledger & front bar.
    for (let i = 0; i < paint.washes.length; i += 2) {
      const top = Array.from(paint.washes[i]?.mesh.flex ?? []);
      const under = Array.from(paint.washes[i + 1]?.mesh.flex ?? []);
      expect(top.length).toBeGreaterThan(0);
      expect(under).toEqual(top);
      expect(top.slice(0, 3)).toEqual([0, 0, 0]);
      expect(top.slice(-3)).toEqual([0, 0, 0]);
      expect(Math.max(...top)).toBeGreaterThan(0.2);
      expect(Math.max(...top)).toBeLessThanOrEqual(0.26);
    }
    // Hanging valance tabs pin at 0 along the front eaves bar and flutter at their bottom tips.
    const valanceFlex = paint.wood.flex ?? [];
    expect(valanceFlex.length).toBeGreaterThan(0);
    expect(Math.min(...valanceFlex)).toBe(0);
    expect(Math.max(...valanceFlex)).toBeGreaterThanOrEqual(0.5);
  });

  it("stonePlinth supports 1.2 m slope sink and 0.05 m pad sink, and weathers at age 4", () => {
    const deep = stonePlinth({ age: 0, seed: 23, sink: 1.2 }, new Parts());
    const pad = stonePlinth({ age: 0, seed: 23, sink: 0.05 }, new Parts());
    const ruined = stonePlinth({ age: 4, seed: 23, sink: 1.2 }, new Parts());
    expect(deep.sink).toBe(1.2);
    expect(minYOf(deep)).toBeLessThanOrEqual(-1.18);
    expect(pad.sink).toBe(0.05);
    expect(minYOf(pad)).toBeGreaterThan(-0.2);
    expect(bagCount(ruined, "leaves")).toBeGreaterThan(
      bagCount(deep, "leaves"),
    );
  });
});

describe("shared mark budget and composition helpers", () => {
  it("defines tier ceilings within clump room", () => {
    expect(CLUMP_ROOM).toBe(134_217_728);
    expect(budgetFor("monument", 0)).toBe(35_000);
    expect(budgetFor("monument", 4)).toBe(160_000);
    expect(budgetFor("dwelling", 0)).toBe(15_000);
    expect(budgetFor("dwelling", 4)).toBe(90_000);
    expect(budgetFor("civic", 0)).toBe(20_000);
    expect(budgetFor("civic", 4)).toBe(110_000);
    expect(budgetFor("fixture", 0)).toBe(2_000);
    expect(budgetFor("fixture", 4)).toBe(25_000);
    for (const tier of Object.values(TIER_BUDGETS)) {
      for (const limit of tier) expect(limit).toBeLessThan(CLUMP_ROOM);
    }
  });

  it("thins leaves first and keeps total marks strictly within budget", () => {
    const parts = new Parts();
    const paint = new Paint(parts);
    for (let i = 0; i < 1600; i++) {
      paint.bags.leaves.add({
        p: [i * 0.01, 1, 0],
        n: [0, 1, 0],
        w: 0.08,
        mark: MARK.leaves,
        row: R.leaf,
      });
    }
    for (let i = 0; i < 600; i++) {
      paint.bags.solids.add({
        p: [i * 0.01, 0.5, 0],
        n: [0, 1, 0],
        w: 0.08,
        mark: MARK.streak,
        row: R.timber,
      });
    }
    keepBudget([paint], 1500);
    expect(marksOf([paint])).toBeLessThanOrEqual(1500);
    // Leaves bore the thinning while solids stayed intact.
    expect(paint.bags.solids.count).toBe(600);
    expect(paint.bags.leaves.count).toBeLessThan(1000);
  });

  it(
    "composes all 6 sub-parts with transformed solids, lamps, and strict budget",
    () => {
      const parts = new Parts();
      const scene = composeParts(
        [
          { form: waterwheel({ age: 0, seed: 1 }, parts), at: [-3.5, 0, 0] },
          { form: glassArch({ age: 0, seed: 2 }, parts), at: [0, 0, -2.2] },
          { form: pier({ age: 0, seed: 3 }, parts), at: [0, 0, 2.8] },
          { form: awning({ age: 0, seed: 4 }, parts), at: [3.6, 0, 0] },
          {
            form: lanternPost({ age: 0, seed: 5 }, parts),
            at: [2.1, 0, 2.4],
            yaw: Math.PI / 2,
          },
          { form: stonePlinth({ age: 0, seed: 6 }, parts), at: [0, 0, 0] },
        ],
        parts,
        { budget: budgetFor("fixture", 4) },
      );
      assertFiniteForm(scene);
      expect(marksOf(scene.paints)).toBeLessThanOrEqual(
        budgetFor("fixture", 4),
      );
      expect(scene.solids.length).toBeGreaterThan(5);
      expect(scene.lamps?.length).toBe(2);
      expect(scene.sink).toBe(1.2);
    },
    SLOW,
  );
});
