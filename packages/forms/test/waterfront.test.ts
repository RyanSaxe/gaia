import {
  type Age,
  BAGS,
  type Form,
  PER_MARK,
  Parts,
  R,
  type Weight,
  boathouse,
  budgetFor,
  dock,
  marksOf,
  pilings,
  sailboat,
  weir,
} from "@gaia/forms";
import { describe, expect, it } from "vitest";

/** Full weight 0..4 and age 0..4 sweeps across 5 multi-part waterfront structures can exceed 5 s. */
const SLOW = 45_000;

const WEIGHTS = [0, 1, 2, 3, 4] as const satisfies readonly Weight[];
const AGES = [0, 1, 2, 3, 4] as const satisfies readonly Age[];

const allWoodFlex = (form: ReturnType<typeof sailboat>): number[] => [
  ...(form.paints[0]?.wood.flex ?? []),
  ...(form.paints[0]?.movingParts.flatMap((part) => part.wood.flex ?? []) ??
    []),
];

const WATERFRONT_BUILDERS = [
  {
    name: "dock",
    build: (weight: Weight, age: Age, seed: number, parts: Parts): Form =>
      dock({ weight, age, seed }, parts),
  },
  {
    name: "boathouse",
    build: (weight: Weight, age: Age, seed: number, parts: Parts): Form =>
      boathouse({ weight, age, seed }, parts),
  },
  {
    name: "weir",
    build: (weight: Weight, age: Age, seed: number, parts: Parts): Form =>
      weir({ weight, age, seed }, parts),
  },
  {
    name: "sailboat",
    build: (weight: Weight, age: Age, seed: number, parts: Parts): Form =>
      sailboat({ weight, age, seed }, parts),
  },
  {
    name: "pilings",
    build: (weight: Weight, age: Age, seed: number, parts: Parts): Form =>
      pilings({ weight, age, seed }, parts),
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
  let badIndex = -1;
  for (let i = 0; i < arr.length; i++) {
    if (!Number.isFinite(arr[i])) {
      badIndex = i;
      break;
    }
  }
  expect(badIndex).toBe(-1);
}

/** Verifies every coordinate, normal, solid, and lamp in a Form is finite. */
function assertFiniteForm(form: Form): void {
  expect(Number.isFinite(form.radius)).toBe(true);
  expect(Number.isFinite(form.height)).toBe(true);
  expect(Number.isFinite(form.sink)).toBe(true);
  expect(form.radius).toBeGreaterThan(0);
  expect(form.height).toBeGreaterThan(0);
  expect(form.solids.length).toBeGreaterThan(0);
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

/** Minimum Y vertex coordinate across built solids, wood solids, and washes. */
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

describe("waterfront and crossing forms", () => {
  it.each(WATERFRONT_BUILDERS)(
    "$name is pure and deterministic across seeds and shared Parts caches",
    ({ build }) => {
      const first = build(2, 0, 42, new Parts());
      const warmed = new Parts();
      build(4, 4, 99, warmed);
      const second = build(2, 0, 42, warmed);
      const otherSeed = build(2, 0, 43, new Parts());
      expect(snapshotOf(second)).toEqual(snapshotOf(first));
      expect(snapshotOf(otherSeed)).not.toEqual(snapshotOf(first));
    },
    SLOW,
  );

  it.each(WATERFRONT_BUILDERS)(
    "$name satisfies sink 1.2, Parts <= 64, finite coords, and TIER_BUDGETS.dwelling across weights 0..4 and ages 0..4",
    ({ build }) => {
      const parts = new Parts();
      for (const weight of WEIGHTS) {
        const limit = budgetFor("dwelling", weight);
        for (const age of AGES) {
          const form = build(weight, age, 17 + weight * 3, parts);
          assertFiniteForm(form);
          expect(form.sink).toBeCloseTo(1.2, 5);
          expect(minYOf(form)).toBeLessThanOrEqual(-1.14);
          expect(marksOf(form.paints)).toBeLessThanOrEqual(limit);
        }
      }
      expect(parts.all.size).toBeGreaterThan(0);
      for (const [, numbers] of parts.all) {
        const count = numbers.length / PER_MARK;
        expect(count).toBeGreaterThanOrEqual(1);
        expect(count).toBeLessThanOrEqual(64);
      }
    },
    SLOW,
  );

  it.each(WATERFRONT_BUILDERS)(
    "$name emits warm night Lamps at age 0..3 and extinguishes completely at age 4",
    ({ build }) => {
      const parts = new Parts();
      const forms = AGES.map((age) => build(2, age, 29, parts));
      const freshLamps = forms[0]?.lamps ?? [];
      expect(freshLamps.length).toBeGreaterThan(0);
      const reach0 = freshLamps[0]?.reach ?? 0;
      const reach3 = forms[3]?.lamps?.[0]?.reach ?? 0;
      expect(reach0).toBeGreaterThan(4);
      expect(reach3).toBeGreaterThan(0);
      expect(reach3).toBeLessThan(reach0);
      // At age 4: zero Lamps and zero emissive lamp/glass/room rows.
      const ruined = forms[4] as Form;
      expect(ruined.lamps).toEqual([]);
      for (const paint of ruined.paints) {
        const emissive = paint.wood.rows.filter(
          (r) => r === R.lamp || r === R.glass || r === R.room,
        );
        expect(emissive).toEqual([]);
      }
      expect(snapshotOf(ruined)).not.toEqual(snapshotOf(forms[0] as Form));
    },
    SLOW,
  );

  it(
    "weir cascades water & white foam at age 0 and dries to mossy breached stonework at age 4",
    () => {
      const parts = new Parts();
      const fresh = weir({ weight: 2, age: 0, seed: 11 }, parts);
      const ruined = weir({ weight: 2, age: 4, seed: 11 }, parts);
      expect(bagCount(fresh, "bloom")).toBeGreaterThan(50);
      expect(bagCount(ruined, "bloom")).toBe(0);
      expect(bagCount(ruined, "leaves")).toBeGreaterThan(
        bagCount(fresh, "leaves"),
      );
      expect(bagCount(fresh, "solids")).toBeGreaterThan(200);
      expect(bagCount(fresh, "stains")).toBeGreaterThan(10);
    },
    SLOW,
  );

  it(
    "boathouse has warm slipway lamps at age 0 and loses shingles while gaining moss at age 4",
    () => {
      const parts = new Parts();
      const fresh = boathouse({ weight: 2, age: 0, seed: 13 }, parts);
      const ruined = boathouse({ weight: 2, age: 4, seed: 13 }, parts);
      expect(fresh.lamps?.length).toBe(2);
      expect(ruined.lamps).toEqual([]);
      expect(bagCount(ruined, "leaves")).toBeGreaterThan(
        bagCount(fresh, "leaves"),
      );
    },
    SLOW,
  );

  it(
    "scales footprint and height upward from weight 0 to weight 4 across all 5 pieces",
    () => {
      const parts = new Parts();
      for (const { build } of WATERFRONT_BUILDERS) {
        const small = build(0, 0, 5, parts);
        const large = build(4, 0, 5, parts);
        expect(large.radius).toBeGreaterThan(small.radius);
        expect(large.height).toBeGreaterThan(small.height);
      }
    },
    SLOW,
  );

  it("sailboat pins pennant hoist and ruined sail rags at flex 0 while streaming free tips", () => {
    const fresh = sailboat({ weight: 2, age: 0, seed: 7 }, new Parts());
    const ruined = sailboat({ weight: 2, age: 4, seed: 7 }, new Parts());
    const freshFlex = allWoodFlex(fresh);
    expect(freshFlex.length).toBeGreaterThan(0);
    expect(Math.min(...freshFlex)).toBe(0);
    expect(Math.max(...freshFlex)).toBeCloseTo(1, 2);
    const ruinedFlex = allWoodFlex(ruined);
    expect(ruinedFlex.length).toBeGreaterThan(0);
    expect(Math.min(...ruinedFlex)).toBe(0);
    expect(Math.max(...ruinedFlex)).toBeGreaterThanOrEqual(0.85);
  });
});
