import {
  type Age,
  BAGS,
  type Form,
  GARDEN_STYLES,
  type GardenThing,
  PER_MARK,
  Parts,
  R,
  type WayfindingKind,
  type Weight,
  type YardNatureKind,
  brickOven,
  budgetFor,
  garden,
  lychgate,
  marksOf,
  pergola,
  streetLantern,
  sunflowerScarecrow,
  wayfinding,
  yardNature,
} from "@gaia/forms";
import { streamOf } from "@gaia/numbers";
import { describe, expect, it } from "vitest";
import { SLOW, numbersOf } from "./plants.ts";

const WAYFINDING_KINDS: readonly WayfindingKind[] = [
  "street-lantern",
  "noticeboard",
  "milestone",
  "lychgate",
  "bench-alcove",
];

const YARD_NATURE_KINDS: readonly YardNatureKind[] = [
  "pergola",
  "dovecote",
  "brick-oven",
  "haystack",
  "trellis-row",
  "bamboo-grove",
  "hollow-log",
  "sunflower-scarecrow",
  "cypress-row",
  "mushroom-ring",
  "chalk-outcrop",
];

interface FixtureCase {
  readonly name: string;
  readonly build: (
    weight: Weight,
    age: Age,
    seed: string,
    parts: Parts,
  ) => Form;
}

const ALL_NEW_PIECES: readonly FixtureCase[] = [
  ...WAYFINDING_KINDS.map((form) => ({
    name: `wayfinding:${form}`,
    build: (weight: Weight, age: Age, seed: string, parts: Parts): Form =>
      wayfinding({ form, weight, age, rand: streamOf(seed) }, parts),
  })),
  ...YARD_NATURE_KINDS.map((form) => ({
    name: `yards-nature:${form}`,
    build: (weight: Weight, age: Age, seed: string, parts: Parts): Form =>
      yardNature({ form, weight, age, rand: streamOf(seed) }, parts),
  })),
];

function solidHeightsOf(form: Form): number[] {
  return form.solids.map((s) => ("height" in s ? s.height : s.half[1] * 2));
}

function checkFiniteArray(arr: ArrayLike<number>): void {
  for (let i = 0; i < arr.length; i++) {
    expect(Number.isFinite(arr[i] as number)).toBe(true);
  }
}

function assertValidForm(form: Form, parts: Parts): void {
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
  for (const [, numbers] of parts.all) {
    const count = numbers.length / PER_MARK;
    expect(count).toBeGreaterThanOrEqual(1);
    expect(count).toBeLessThanOrEqual(64);
  }
}

describe("wayfinding, yards & nature fixtures (16 catalog pieces)", () => {
  it.each(ALL_NEW_PIECES)(
    "$name is pure, deterministic, valid (Parts <= 64, finite), and decays from age 0 to 4",
    ({ build }) => {
      const warmed = new Parts();
      build(2, 4, "warmup", warmed);
      const first = build(2, 0, "seed-a", new Parts());
      const second = build(2, 0, "seed-a", warmed);
      const otherSeed = build(2, 0, "seed-b", new Parts());
      const ruined = build(2, 4, "seed-a", new Parts());

      expect(numbersOf(second)).toEqual(numbersOf(first));
      expect(numbersOf(otherSeed)).not.toEqual(numbersOf(first));
      expect(numbersOf(ruined)).not.toEqual(numbersOf(first));
      assertValidForm(first, warmed);
      assertValidForm(ruined, warmed);
    },
    SLOW,
  );

  it.each(ALL_NEW_PIECES)(
    "$name complies strictly with TIER_BUDGETS.fixture across weights 0..4",
    ({ build }) => {
      const parts = new Parts();
      for (const weight of [0, 1, 2, 3, 4] as const) {
        const form = build(weight, 0, `budget-${weight}`, parts);
        const marks = marksOf(form.paints);
        expect(marks).toBeLessThanOrEqual(budgetFor("fixture", weight));
        assertValidForm(form, parts);
      }
    },
    SLOW,
  );

  it("night lamps shine warmly at age 0 and extinguish cleanly at age 4", () => {
    const litBuilders = [
      (age: Age, parts: Parts): Form =>
        streetLantern({ weight: 2, age, rand: streamOf("lamp-sl") }, parts),
      (age: Age, parts: Parts): Form =>
        lychgate({ weight: 2, age, rand: streamOf("lamp-lg") }, parts),
      (age: Age, parts: Parts): Form =>
        brickOven({ weight: 2, age, rand: streamOf("lamp-bo") }, parts),
    ];
    for (const make of litBuilders) {
      const fresh = make(0, new Parts());
      const ruined = make(4, new Parts());
      expect(fresh.lamps?.length).toBeGreaterThan(0);
      expect(fresh.lamps?.[0]?.reach).toBeGreaterThan(2);
      expect(ruined.lamps).toEqual([]);
      const lampRowsAt4: number[] = [];
      for (const paint of ruined.paints) {
        for (const r of paint.wood.rows) {
          if (r === R.lamp) lampRowsAt4.push(r);
        }
      }
      expect(lampRowsAt4).toEqual([]);
    }
  });

  it("lychgate and pergola leave the center walkway open (solids flank the lane)", () => {
    const gate = lychgate(
      { weight: 2, age: 0, rand: streamOf("walk-lg") },
      new Parts(),
    );
    const vineArch = pergola(
      { weight: 2, age: 0, rand: streamOf("walk-pg") },
      new Parts(),
    );
    for (const form of [gate, vineArch]) {
      expect(form.solids.length).toBeGreaterThanOrEqual(2);
      for (const solid of form.solids) {
        expect(Math.abs(solid.at[0])).toBeGreaterThan(0.9);
      }
    }
  });

  it("cypressRow and bambooGrove place eye-level foliage in 'leaves' rather than 'canopy' and keep tree heights stable across ages", () => {
    for (const form of ["cypress-row", "bamboo-grove"] as const) {
      const a0 = yardNature(
        { form, weight: 2, age: 0, rand: streamOf(`eye-${form}`) },
        new Parts(),
      );
      const a4 = yardNature(
        { form, weight: 2, age: 4, rand: streamOf(`eye-${form}`) },
        new Parts(),
      );
      let canopyCount = 0;
      let leafCount = 0;
      for (const paint of a0.paints) {
        for (const entry of paint.placed) {
          if (entry.bag === "canopy") canopyCount++;
          if (entry.bag === "leaves") leafCount++;
        }
      }
      expect(canopyCount).toBe(0);
      expect(leafCount).toBeGreaterThan(0);
      if (form === "cypress-row") {
        expect(solidHeightsOf(a4)).toEqual(solidHeightsOf(a0));
      }
    }
  });
});

const GARDEN_THINGS = Object.keys(GARDEN_STYLES) as readonly GardenThing[];

describe("8 existing garden props: default backwards parity + 3 visual styles each", () => {
  it.each(GARDEN_THINGS)(
    "%s preserves byte-identical output when style is omitted vs 'classic'",
    (thing) => {
      const omitted = garden(
        { thing, age: 1, rand: streamOf(`parity-${thing}`) },
        new Parts(),
      );
      const explicitClassic = garden(
        { thing, style: "classic", age: 1, rand: streamOf(`parity-${thing}`) },
        new Parts(),
      );
      expect(numbersOf(explicitClassic)).toEqual(numbersOf(omitted));
    },
    SLOW,
  );

  it.each(GARDEN_THINGS)(
    "%s offers 3 distinct deterministic visual variants with valid Parts <= 64 and age-4 decay",
    (thing) => {
      const styles = GARDEN_STYLES[thing];
      expect(styles).toHaveLength(3);
      const snapshots = new Set<string>();
      const parts = new Parts();
      for (const style of styles) {
        const a0 = garden(
          { thing, style, age: 0, rand: streamOf(`var-${thing}`) },
          parts,
        );
        const a0Again = garden(
          { thing, style, age: 0, rand: streamOf(`var-${thing}`) },
          new Parts(),
        );
        const a4 = garden(
          { thing, style, age: 4, rand: streamOf(`var-${thing}`) },
          parts,
        );
        assertValidForm(a0, parts);
        assertValidForm(a4, parts);
        expect(numbersOf(a0)).toEqual(numbersOf(a0Again));
        expect(numbersOf(a4)).not.toEqual(numbersOf(a0));
        snapshots.add(JSON.stringify(numbersOf(a0)));
      }
      expect(snapshots.size).toBe(3);
    },
    SLOW,
  );

  it("reports accurate arbor height for bench style 'arbor'", () => {
    const arbor = garden(
      { thing: "bench", style: "arbor", age: 0, rand: streamOf("arbor-h") },
      new Parts(),
    );
    expect(arbor.height).toBeGreaterThanOrEqual(2);
  });

  it("grounds organic garden borders deeply and composes distinct archetypes across seeds", () => {
    const parts = new Parts();
    const borders = [1, 2, 3, 4, 5, 6].map((i) =>
      yardNature(
        {
          form: "sunflower-scarecrow",
          weight: 2,
          age: 0,
          rand: streamOf(`border-var-${i}`),
        },
        parts,
      ),
    );
    for (const form of borders) {
      expect(form.sink).toBeGreaterThanOrEqual(0.4);
      assertValidForm(form, parts);
    }
    const distinctHeights = new Set(
      borders.map((f) => Math.round(f.height * 10)),
    );
    expect(distinctHeights.size).toBeGreaterThanOrEqual(3);
  });

  it("crafts well 'hipped' and bench-alcove with multi-tone coursed masonry and painterly stone marks", () => {
    const parts = new Parts();
    const hippedWell = garden(
      { thing: "well", style: "hipped", age: 0, rand: streamOf("well-craft") },
      parts,
    );
    assertValidForm(hippedWell, parts);
    const wellSolids = hippedWell.paints.reduce(
      (sum, p) => sum + p.bags.solids.count,
      0,
    );
    expect(wellSolids).toBeGreaterThan(80);
    const wellRows = new Set(hippedWell.paints.flatMap((p) => p.wood.rows));
    expect(wellRows.has(R.stone)).toBe(true);
    expect(wellRows.has(R.water)).toBe(true);

    const alcove = wayfinding(
      {
        form: "bench-alcove",
        weight: 2,
        age: 1,
        rand: streamOf("alcove-craft"),
      },
      parts,
    );
    assertValidForm(alcove, parts);
    const alcoveSolids = alcove.paints.reduce(
      (sum, p) => sum + p.bags.solids.count,
      0,
    );
    expect(alcoveSolids).toBeGreaterThan(80);
  });

  it.each(["classic", "sheets"] as const)(
    "washing '%s' pins top rope at flex 0 with lockstep front/back cloth faces",
    (style) => {
      const form = garden(
        { thing: "washing", style, age: 0, rand: streamOf(`cloth-${style}`) },
        new Parts(),
      );
      const washes = form.paints[0]?.washes ?? [];
      expect(washes.length).toBeGreaterThanOrEqual(2);
      for (let i = 0; i < washes.length; i += 2) {
        const front = Array.from(washes[i]?.mesh.flex ?? []);
        const back = Array.from(washes[i + 1]?.mesh.flex ?? []);
        expect(front.length).toBeGreaterThan(0);
        expect(back).toEqual(front);
        expect(front[0]).toBe(0);
        expect(Math.max(...front)).toBeCloseTo(1, 3);
      }
    },
  );

  it("washing 'quilt' and country scarecrow pin top edges at flex 0 and flutter hanging hems", () => {
    const quilt = garden(
      {
        thing: "washing",
        style: "quilt",
        age: 0,
        rand: streamOf("cloth-quilt"),
      },
      new Parts(),
    );
    const quiltFlex = quilt.paints[0]?.built.flex ?? [];
    expect(Math.min(...quiltFlex)).toBe(0);
    expect(Math.max(...quiltFlex)).toBeGreaterThan(0.35);

    const scarecrow = sunflowerScarecrow(
      { weight: 2, age: 0, rand: streamOf("border-0") },
      new Parts(),
    );
    const coatFlex = scarecrow.paints[0]?.wood.flex ?? [];
    expect(coatFlex.length).toBeGreaterThan(0);
    expect(Math.min(...coatFlex)).toBe(0);
    expect(Math.max(...coatFlex)).toBeGreaterThanOrEqual(0.5);
  });
});
