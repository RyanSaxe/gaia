import {
  type Age,
  BAGS,
  type Block,
  type Form,
  PER_MARK,
  Parts,
  type Post,
  R,
  TIER_BUDGETS,
  type Weight,
  budgetFor,
  greenhouse,
  lighthouse,
  marksOf,
  observatory,
  watermill,
  workshop,
} from "@gaia/forms";
import { streamOf } from "@gaia/numbers";
import { describe, expect, it } from "vitest";

/** Full weight 0..4 and age 0..4 sweeps build 5 detailed monuments per case, which can exceed 60 s under full-suite CPU contention. */
const SLOW = 180_000;

const WEIGHTS = [0, 1, 2, 3, 4] as const satisfies readonly Weight[];
const AGES = [0, 1, 2, 3, 4] as const satisfies readonly Age[];

const GLOW_ROWS = new Set<number>([
  R.lamp,
  R.glass,
  R.glassHigh,
  R.glassLow,
  R.room,
]);

const BUILDINGS = [
  {
    name: "watermill",
    build: (weight: Weight, age: Age, seed: string, parts: Parts): Form =>
      watermill({ weight, age, rand: streamOf(seed) }, parts),
  },
  {
    name: "greenhouse",
    build: (weight: Weight, age: Age, seed: string, parts: Parts): Form =>
      greenhouse({ weight, age, rand: streamOf(seed) }, parts),
  },
  {
    name: "lighthouse",
    build: (weight: Weight, age: Age, seed: string, parts: Parts): Form =>
      lighthouse({ weight, age, rand: streamOf(seed) }, parts),
  },
  {
    name: "observatory",
    build: (weight: Weight, age: Age, seed: string, parts: Parts): Form =>
      observatory({ weight, age, rand: streamOf(seed) }, parts),
  },
  {
    name: "workshop",
    build: (weight: Weight, age: Age, seed: string, parts: Parts): Form =>
      workshop({ weight, age, rand: streamOf(seed) }, parts),
  },
] as const;

/** Serializable structural snapshot for determinism verification. */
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
  expect(form.radius).toBeGreaterThan(0.5);
  expect(form.height).toBeGreaterThan(1.5);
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

function assertNoNightGlowRows(form: Form): void {
  for (const paint of form.paints) {
    expect(paint.wood.rows.some((r) => GLOW_ROWS.has(r))).toBe(false);
    expect(paint.built.rows.some((r) => GLOW_ROWS.has(r))).toBe(false);
    for (const wash of paint.washes) {
      if (typeof wash.row === "number") {
        expect(GLOW_ROWS.has(wash.row)).toBe(false);
      }
    }
    for (const placed of paint.placed) {
      if (placed.row !== undefined) {
        expect(GLOW_ROWS.has(placed.row)).toBe(false);
      }
    }
  }
}

describe("working buildings", () => {
  it.each(BUILDINGS)(
    "$name is pure and deterministic across fresh and warmed Parts caches",
    ({ build }) => {
      const first = build(1, 0, "working-building-seed", new Parts());
      const warmed = new Parts();
      build(2, 4, "other-seed", warmed);
      const second = build(1, 0, "working-building-seed", warmed);
      const different = build(1, 0, "working-building-seed-2", new Parts());
      expect(snapshotOf(second)).toEqual(snapshotOf(first));
      expect(snapshotOf(different)).not.toEqual(snapshotOf(first));
    },
    SLOW,
  );

  it.each(BUILDINGS)(
    "$name scales cleanly across weights 0..4 within monument mark budgets and keeps arrival clear",
    ({ build }) => {
      const parts = new Parts();
      const forms = WEIGHTS.map((w) => build(w, 0, "weight-sweep", parts));
      for (const [idx, form] of forms.entries()) {
        const w = WEIGHTS[idx] as Weight;
        assertFiniteForm(form);
        expect(form.sink).toBe(1.2);
        expect(minYOf(form)).toBeLessThanOrEqual(-1.15);
        expect(marksOf(form.paints)).toBeLessThanOrEqual(
          budgetFor("monument", w),
        );
        expect(marksOf(form.paints)).toBeLessThanOrEqual(
          TIER_BUDGETS.monument[w],
        );
        expect(form.solids.length).toBeGreaterThan(0);
        expect(form.lamps?.length ?? 0).toBeGreaterThan(0);
        const [fx, , fz] = form.front?.at ?? [0, 0, 0];
        const clearance = Math.min(
          ...form.solids.map((solid) => roomBeside(solid, fx, fz)),
        );
        expect(clearance).toBeGreaterThan(0.4);
      }
      // Overall massing grows substantially from weight 0 to weight 4.
      const small = forms[0] as Form;
      const grand = forms[4] as Form;
      expect(grand.radius + grand.height).toBeGreaterThan(
        (small.radius + small.height) * 1.35,
      );
      // Every registered shared part strictly holds 1..64 marks.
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
    "$name degrades across ages 0..4 and extinguishes all night lamps and glow surfaces at age 4",
    ({ build }) => {
      const parts = new Parts();
      const forms = AGES.map((age) => build(1, age, "age-sweep", parts));
      for (const form of forms) {
        assertFiniteForm(form);
        expect(form.sink).toBe(1.2);
        expect(marksOf(form.paints)).toBeLessThanOrEqual(
          budgetFor("monument", 1),
        );
      }
      const thriving = forms[0] as Form;
      const ruined = forms[4] as Form;
      expect(thriving.lamps?.length ?? 0).toBeGreaterThan(0);
      expect(ruined.lamps).toEqual([]);
      assertNoNightGlowRows(ruined);
      expect(snapshotOf(ruined)).not.toEqual(snapshotOf(thriving));
      for (const [, numbers] of parts.all) {
        const count = numbers.length / PER_MARK;
        expect(count).toBeGreaterThanOrEqual(1);
        expect(count).toBeLessThanOrEqual(64);
      }
    },
    SLOW,
  );

  it(
    "composes unmistakably distinct workshops and greenhouses across independent seeds",
    () => {
      const parts = new Parts();
      const workshops = [1, 2, 3, 4, 5, 6].map((i) =>
        workshop({ weight: 2, age: 0, rand: streamOf(`comp-ws-${i}`) }, parts),
      );
      const heights = new Set(workshops.map((f) => Math.round(f.height * 10)));
      const radii = new Set(workshops.map((f) => Math.round(f.radius * 10)));
      expect(heights.size).toBeGreaterThanOrEqual(3);
      expect(radii.size).toBeGreaterThanOrEqual(3);

      const greenhouses = [1, 2, 3, 4].map((i) =>
        greenhouse(
          { weight: 2, age: 0, rand: streamOf(`comp-gh-${i}`) },
          parts,
        ),
      );
      const ghHeights = new Set(
        greenhouses.map((f) => Math.round(f.height * 10)),
      );
      expect(ghHeights.size).toBeGreaterThanOrEqual(2);
    },
    SLOW,
  );

  it(
    "glazes greenhouse front sidelights and vestibule with translucent mist washes",
    () => {
      const gh = greenhouse(
        { weight: 2, age: 0, rand: streamOf("gh-glazing-check") },
        new Parts(),
      );
      const [paint] = gh.paints;
      const mistWashes = paint?.washes.filter((w) => w.row === R.mist) ?? [];
      expect(mistWashes.length).toBeGreaterThanOrEqual(5);
    },
    SLOW,
  );

  it(
    "scales observatory balcony garland by age and tones ruined metal to dark moss patina",
    () => {
      const base = {
        weight: 2,
        rand: streamOf("obs-craft-check"),
        attachment: "wrap-balcony",
        crownStyle: "copper-split-dome",
      } as const;
      const obs0 = observatory({ ...base, age: 0 }, new Parts());
      const obs4 = observatory(
        { ...base, age: 4, rand: streamOf("obs-craft-check") },
        new Parts(),
      );
      const [p0] = obs0.paints;
      const [p4] = obs4.paints;
      expect(p0?.bags.leaves.count).toBeLessThan(p4?.bags.leaves.count ?? 0);
      const rustWood = p4?.wood.rows.filter((r) => r === R.rust).length ?? 0;
      const rustBuilt = p4?.built.rows.filter((r) => r === R.rust).length ?? 0;
      expect(rustWood + rustBuilt).toBe(0);
    },
    SLOW,
  );

  it(
    "keeps ruined (age 4) workshop porch free of elevated floating awning strips and seats failing (age 3) awnings flush",
    () => {
      const ws4 = workshop(
        { weight: 2, age: 4, rand: streamOf("ws-ruin-awning"), forgeSide: 1 },
        new Parts(),
      );
      const ws3 = workshop(
        {
          weight: 2,
          age: 3,
          rand: streamOf("ws-ruin-awning"),
          forgeSide: 1,
          stripe: "rose",
        },
        new Parts(),
      );
      const [p4] = ws4.paints;
      const [p3] = ws3.paints;
      // Ruined (age 4) workshop drops its elevated awning canvas completely (zero elevated earth/bone cloth washes outside the hall).
      const hallBlock = ws4.solids.find(
        (s): s is Block => "half" in s && s.at[0] === 0 && s.at[2] === 0,
      );
      expect(hallBlock).toBeDefined();
      const wallX = (hallBlock as Block).half[0];
      const floatingCloth = (p4?.washes ?? []).filter((w) => {
        if (w.row !== R.bone && w.row !== R.earth && w.row !== R.rose) {
          return false;
        }
        for (let i = 0; i < w.mesh.positions.length; i += 3) {
          const x = w.mesh.positions[i] as number;
          const y = w.mesh.positions[i + 1] as number;
          if (x > wallX + 0.5 && y > 1.5) return true;
        }
        return false;
      });
      expect(floatingCloth).toHaveLength(0);

      // Failing (age 3) workshop keeps its awning anchored flush into the forge wall (min x <= wallX + 0.05).
      let minAwningX = Infinity;
      for (const w of p3?.washes ?? []) {
        if (w.row !== R.rose && w.row !== R.cream) continue;
        for (let i = 0; i < w.mesh.positions.length; i += 3) {
          const x = w.mesh.positions[i] as number;
          const y = w.mesh.positions[i + 1] as number;
          if (y > 1.8) minAwningX = Math.min(minAwningX, x);
        }
      }
      expect(minAwningX).toBeLessThanOrEqual(wallX + 0.05);
    },
    SLOW,
  );
});
