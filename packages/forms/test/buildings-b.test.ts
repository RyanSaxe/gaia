import {
  type Age,
  BAGS,
  type Block,
  type PlotBuildingAsked,
  type Form,
  PER_MARK,
  Parts,
  type Post,
  R,
  type Weight,
  archivePavilion,
  bellTower,
  budgetFor,
  granary,
  marksOf,
  plotWindmill,
} from "@gaia/forms";
import { streamOf } from "@gaia/numbers";
import { describe, expect, it } from "vitest";

/** Monument-tier buildings synthesize stone courses, timber grain and foliage. */
const SLOW = 120_000;

const WEIGHTS = [0, 1, 2, 3, 4] as const satisfies readonly Weight[];
const AGES = [0, 1, 2, 3, 4] as const satisfies readonly Age[];

const BUILDINGS = [
  {
    name: "granary",
    build: (asked: PlotBuildingAsked, parts: Parts): Form =>
      granary(asked, parts),
  },
  {
    name: "plotWindmill",
    build: (asked: PlotBuildingAsked, parts: Parts): Form =>
      plotWindmill(asked, parts),
  },
  {
    name: "bellTower",
    build: (asked: PlotBuildingAsked, parts: Parts): Form =>
      bellTower(asked, parts),
  },
  {
    name: "archivePavilion",
    build: (asked: PlotBuildingAsked, parts: Parts): Form =>
      archivePavilion(asked, parts),
  },
] as const;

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

function assertFiniteForm(form: Form): void {
  expect(Number.isFinite(form.radius)).toBe(true);
  expect(Number.isFinite(form.height)).toBe(true);
  expect(Number.isFinite(form.sink)).toBe(true);
  expect(form.radius).toBeGreaterThan(1);
  expect(form.height).toBeGreaterThan(2);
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

function roomBeside(solid: Post | Block, x: number, z: number): number {
  const [dx, dz] = [x - solid.at[0], z - solid.at[2]];
  if ("radius" in solid) return Math.hypot(dx, dz) - solid.radius;
  const [sin, cos] = [Math.sin(solid.turn), Math.cos(solid.turn)];
  const off = [
    Math.abs(dx * cos - dz * sin) - solid.half[0],
    Math.abs(dx * sin + dz * cos) - solid.half[2],
  ];
  return Math.hypot(...off.map((far) => Math.max(0, far)));
}

function lampSurfaceCount(form: Form): number {
  let total = 0;
  for (const paint of form.paints) {
    for (const row of paint.built.rows) if (row === R.lamp) total++;
    for (const row of paint.wood.rows) if (row === R.lamp) total++;
  }
  return total;
}

const spanOf = (f: Form): number => f.radius + f.height;

const maxLampReach = (f: Form): number =>
  Math.max(0, ...(f.lamps ?? []).map((l) => l.reach ?? 0));

describe("working buildings", () => {
  it.each(BUILDINGS)(
    "$name is deterministic across fresh and warmed Parts caches",
    ({ name, build }) => {
      const asked = { weight: 1, age: 0 } as const;
      const first = build(
        { ...asked, rand: streamOf(`${name}|det|1`) },
        new Parts(),
      );
      const warmed = new Parts();
      build({ weight: 0, age: 4, rand: streamOf(`${name}|warm`) }, warmed);
      const second = build(
        { ...asked, rand: streamOf(`${name}|det|1`) },
        warmed,
      );
      const other = build(
        { ...asked, rand: streamOf(`${name}|det|2`) },
        new Parts(),
      );
      expect(snapshotOf(second)).toEqual(snapshotOf(first));
      expect(snapshotOf(other)).not.toEqual(snapshotOf(first));
    },
    SLOW,
  );

  it.each(BUILDINGS)(
    "$name scales massing across weights 0..4 within TIER_BUDGETS.monument and grounds to sink 1.2",
    ({ name, build }) => {
      const parts = new Parts();
      const forms = WEIGHTS.map((weight) =>
        build({ weight, age: 0, rand: streamOf(`${name}|w|${weight}`) }, parts),
      );
      for (const [i, form] of forms.entries()) {
        const weight = WEIGHTS[i] as Weight;
        assertFiniteForm(form);
        expect(form.sink).toBe(1.2);
        expect(minYOf(form)).toBeLessThanOrEqual(-1.15);
        expect(marksOf(form.paints)).toBeLessThanOrEqual(
          budgetFor("monument", weight),
        );
        expect(form.solids.length).toBeGreaterThan(0);
        const [fx, , fz] = form.front?.at ?? [0, 0, 0];
        const minRoom = Math.min(
          ...form.solids.map((s) => roomBeside(s, fx, fz)),
        );
        expect(minRoom).toBeGreaterThan(0.35);
      }
      // Overall scale clearly increases from weight 0 -> 2 -> 4.
      expect(spanOf(forms[2] as Form)).toBeGreaterThan(
        spanOf(forms[0] as Form),
      );
      expect(spanOf(forms[4] as Form)).toBeGreaterThan(
        spanOf(forms[2] as Form),
      );
      // Every registered part fits strictly within <= 64 marks/part.
      expect(parts.all.size).toBeGreaterThan(0);
      for (const [, numbers] of parts.all) {
        const count = numbers.length / PER_MARK;
        expect(count).toBeGreaterThanOrEqual(1);
        expect(count).toBeLessThanOrEqual(64);
      }
    },
    SLOW,
  );

  it.each(BUILDINGS)(
    "$name decays across ages 0..4, dims night lamps, and extinguishes cleanly at age 4",
    ({ name, build }) => {
      const parts = new Parts();
      const forms = AGES.map((age) =>
        build({ weight: 2, age, rand: streamOf(`${name}|age|42`) }, parts),
      );
      for (const form of forms) {
        assertFiniteForm(form);
        expect(marksOf(form.paints)).toBeLessThanOrEqual(
          budgetFor("monument", 2),
        );
      }
      const thriving = forms[0] as Form;
      const weathered = forms[3] as Form;
      const ruined = forms[4] as Form;
      // Night lamps glow warmly at age 0, dim by age 3, and extinguish at age 4.
      expect(thriving.lamps?.length ?? 0).toBeGreaterThan(0);
      expect(maxLampReach(thriving)).toBeGreaterThan(4.5);
      expect(maxLampReach(weathered)).toBeLessThan(maxLampReach(thriving));
      expect(ruined.lamps).toEqual([]);
      expect(lampSurfaceCount(ruined)).toBe(0);
      expect(snapshotOf(ruined)).not.toEqual(snapshotOf(thriving));
      for (const [, numbers] of parts.all) {
        const count = numbers.length / PER_MARK;
        expect(count).toBeGreaterThanOrEqual(1);
        expect(count).toBeLessThanOrEqual(64);
      }
    },
    SLOW,
  );
});
