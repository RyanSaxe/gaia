import {
  type Age,
  BAGS,
  CIVIC_FORMS,
  type CivicForm,
  type Form,
  PER_MARK,
  Parts,
  R,
  type Weight,
  abbey,
  aqueductArch,
  budgetFor,
  civic,
  coveredBridge,
  fountain,
  gazebo,
  marketStall,
  marksOf,
  sundial,
} from "@gaia/forms";
import { streamOf } from "@gaia/numbers";
import { describe, expect, it } from "vitest";

/** Building all 7 civic structures across weights/ages can exceed 5 s on a busy CPU. */
const SLOW = 30_000;

const WEIGHTS: readonly Weight[] = [0, 1, 2, 3, 4];
const AGES: readonly Age[] = [0, 1, 2, 3, 4];

const LIT_FORMS: readonly CivicForm[] = [
  "market-stall",
  "gazebo",
  "covered-bridge",
  "abbey",
];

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
    if (!Number.isFinite(arr[i])) {
      throw new Error(`Non-finite value at index ${i}: ${String(arr[i])}`);
    }
  }
}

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
  for (const solid of form.solids) checkFiniteArray(solid.at);
  for (const lamp of form.lamps ?? []) {
    checkFiniteArray(lamp.at);
    if (lamp.reach !== undefined) {
      expect(Number.isFinite(lamp.reach)).toBe(true);
    }
  }
}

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

describe("civic structure builders", () => {
  it("exports all 7 civic forms", () => {
    expect(CIVIC_FORMS).toEqual([
      "market-stall",
      "gazebo",
      "fountain",
      "covered-bridge",
      "abbey",
      "sundial",
      "aqueduct-arch",
    ]);
  });

  it.each(CIVIC_FORMS)(
    "%s is pure and deterministic across seeds and shared Parts caches",
    (formName) => {
      const first = civic(
        {
          form: formName,
          weight: 2,
          age: 0,
          rand: streamOf(`det|${formName}|42`),
        },
        new Parts(),
      );
      const warmed = new Parts();
      civic(
        {
          form: formName,
          weight: 4,
          age: 4,
          rand: streamOf(`warm|${formName}|99`),
        },
        warmed,
      );
      const second = civic(
        {
          form: formName,
          weight: 2,
          age: 0,
          rand: streamOf(`det|${formName}|42`),
        },
        warmed,
      );
      const otherSeed = civic(
        {
          form: formName,
          weight: 2,
          age: 0,
          rand: streamOf(`det|${formName}|43`),
        },
        new Parts(),
      );
      expect(snapshotOf(second)).toEqual(snapshotOf(first));
      expect(snapshotOf(otherSeed)).not.toEqual(snapshotOf(first));
    },
    SLOW,
  );

  it.each(CIVIC_FORMS)(
    "%s obeys sink=1.2, finite coordinates, Parts <= 64, and TIER_BUDGETS.civic across weights 0..4 and ages 0..4",
    (formName) => {
      const parts = new Parts();
      for (const weight of WEIGHTS) {
        const thriving = civic(
          {
            form: formName,
            weight,
            age: 0,
            rand: streamOf(`w|${formName}|${weight}`),
          },
          parts,
        );
        assertFiniteForm(thriving);
        expect(thriving.sink).toBe(1.2);
        expect(minYOf(thriving)).toBeLessThanOrEqual(-1.12);
        expect(marksOf(thriving.paints)).toBeLessThanOrEqual(
          budgetFor("civic", weight),
        );
        expect(thriving.solids.length).toBeGreaterThan(0);
      }
      const byAge = AGES.map((age) =>
        civic(
          {
            form: formName,
            weight: 2,
            age,
            rand: streamOf(`a|${formName}|17`),
          },
          parts,
        ),
      );
      for (const built of byAge) {
        assertFiniteForm(built);
        expect(built.sink).toBe(1.2);
        expect(marksOf(built.paints)).toBeLessThanOrEqual(
          budgetFor("civic", 2),
        );
      }
      // Thriving (age 0) and ruined (age 4) are visually distinct.
      expect(snapshotOf(byAge[4] as Form)).not.toEqual(
        snapshotOf(byAge[0] as Form),
      );
      // No structure emits lamps or R.lamp emissive surfaces at age 4.
      expect(byAge[4]?.lamps).toEqual([]);
      for (const paint of byAge[4]?.paints ?? []) {
        expect(paint.wood.rows.filter((r) => r === R.lamp)).toEqual([]);
        expect(paint.built.rows.filter((r) => r === R.lamp)).toEqual([]);
      }
      // Every registered shared part stays strictly within 1..64 marks.
      expect(parts.all.size).toBeGreaterThan(0);
      for (const [, numbers] of parts.all) {
        const count = numbers.length / PER_MARK;
        expect(count).toBeGreaterThanOrEqual(1);
        expect(count).toBeLessThanOrEqual(64);
      }
    },
    SLOW,
  );

  it.each(LIT_FORMS)(
    "%s lights warm night lamps at age 0 and extinguishes cleanly at age 4",
    (formName) => {
      const parts = new Parts();
      const fresh = civic(
        {
          form: formName,
          weight: 2,
          age: 0,
          rand: streamOf(`lit|${formName}|7`),
        },
        parts,
      );
      const ruined = civic(
        {
          form: formName,
          weight: 2,
          age: 4,
          rand: streamOf(`lit|${formName}|7`),
        },
        parts,
      );
      expect(fresh.lamps?.length ?? 0).toBeGreaterThan(0);
      expect(fresh.lamps?.[0]?.reach ?? 0).toBeGreaterThan(4);
      expect(ruined.lamps).toEqual([]);
    },
    SLOW,
  );

  it("marketStall fades striped awning and adds weeds at age 4", () => {
    const parts = new Parts();
    const stall0 = marketStall(
      { weight: 2, age: 0, stripe: "coral", rand: streamOf("ms|1") },
      parts,
    );
    const stall4 = marketStall(
      { weight: 2, age: 4, stripe: "coral", rand: streamOf("ms|1") },
      parts,
    );
    expect(stall0.paints[0]?.washes.some((w) => w.row === R.coral)).toBe(true);
    expect(stall4.paints[0]?.washes.some((w) => w.row === R.coral)).toBe(false);
    expect(bagCount(stall4, "leaves")).toBeGreaterThan(
      bagCount(stall0, "leaves"),
    );
    // Mounted striped awning preserves both canopy wash flex and hanging valance flex.
    const canopyFlex = stall0.paints[0]?.washes.flatMap((w) =>
      Array.from(w.mesh.flex ?? []),
    );
    expect(canopyFlex?.length ?? 0).toBeGreaterThan(0);
    expect(Math.min(...(canopyFlex ?? [1]))).toBe(0);
    expect(Math.max(...(canopyFlex ?? [0]))).toBeGreaterThan(0.2);
    const valanceFlex = stall0.paints[0]?.wood.flex ?? [];
    expect(Math.max(...valanceFlex)).toBeGreaterThanOrEqual(0.5);
  });

  it("gazebo grows climbing ivy, blocks all 7 railing bays, and leaves +Z entry open", () => {
    const parts = new Parts();
    const gaz0 = gazebo({ weight: 2, age: 0, rand: streamOf("gz|2") }, parts);
    const gaz4 = gazebo({ weight: 2, age: 4, rand: streamOf("gz|2") }, parts);
    expect(bagCount(gaz4, "leaves")).toBeGreaterThan(bagCount(gaz0, "leaves"));
    const posts = gaz0.solids.filter((s) => "radius" in s);
    const rails = gaz0.solids.filter((s) => "half" in s);
    expect(posts.length).toBe(8);
    expect(rails.length).toBe(7);
    // Bay 7 faces +Z (centered around x ~ 0, z > 0): no rail solid should block it.
    expect(rails.some((r) => Math.abs(r.at[0]) < 0.2 && r.at[2] > 0)).toBe(
      false,
    );
  });

  it("fountain flows with aqua water at age 0 and dries out with weeds at age 4", () => {
    const parts = new Parts();
    const fnt0 = fountain({ weight: 2, age: 0, rand: streamOf("fn|3") }, parts);
    const fnt4 = fountain({ weight: 2, age: 4, rand: streamOf("fn|3") }, parts);
    expect(fnt0.paints[0]?.washes.some((w) => w.row === R.water)).toBe(true);
    expect(fnt4.paints[0]?.washes.some((w) => w.row === R.water)).toBe(false);
    expect(bagCount(fnt0, "bloom")).toBeGreaterThan(0);
    expect(bagCount(fnt4, "bloom")).toBe(0);
  });

  it("coveredBridge lights twin portal lamps at age 0 and extinguishes them at age 4", () => {
    const parts = new Parts();
    const br0 = coveredBridge(
      { weight: 2, age: 0, rand: streamOf("cb|4") },
      parts,
    );
    const br4 = coveredBridge(
      { weight: 2, age: 4, rand: streamOf("cb|4") },
      parts,
    );
    expect(br0.lamps?.length).toBe(2);
    expect(br4.lamps).toEqual([]);
  });

  it("abbey blooms with wild roses and a shrine lamp at age 0, then collapses cold at age 4", () => {
    const parts = new Parts();
    const ab0 = abbey({ weight: 2, age: 0, rand: streamOf("ab|5") }, parts);
    const ab4 = abbey({ weight: 2, age: 4, rand: streamOf("ab|5") }, parts);
    expect(bagCount(ab0, "bloom")).toBeGreaterThan(0);
    expect(bagCount(ab4, "bloom")).toBe(0);
    expect(ab0.lamps?.length).toBe(1);
    expect(ab4.lamps).toEqual([]);
  });

  it("sundial carries gilded gnomon & border flowers at age 0 and tarnishes at age 4", () => {
    const parts = new Parts();
    const sd0 = sundial({ weight: 2, age: 0, rand: streamOf("sd|6") }, parts);
    const sd4 = sundial({ weight: 2, age: 4, rand: streamOf("sd|6") }, parts);
    expect(sd0.paints[0]?.wood.rows.includes(R.gold)).toBe(true);
    expect(sd4.paints[0]?.wood.rows.includes(R.gold)).toBe(false);
    expect(bagCount(sd0, "bloom")).toBeGreaterThan(0);
  });

  it("aqueductArch carries gleaming overhead water at age 0 and breaches dry at age 4", () => {
    const parts = new Parts();
    const aq0 = aqueductArch(
      { weight: 2, age: 0, rand: streamOf("aq|7") },
      parts,
    );
    const aq4 = aqueductArch(
      { weight: 2, age: 4, rand: streamOf("aq|7") },
      parts,
    );
    expect(aq0.paints[0]?.washes.some((w) => w.row === R.water)).toBe(true);
    expect(aq4.paints[0]?.washes.some((w) => w.row === R.water)).toBe(false);
  });
});
