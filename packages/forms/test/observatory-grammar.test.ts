import {
  CROWN_STYLES,
  type Form,
  MATERIAL_FAMILIES,
  OBSERVATORY_ATTACHMENTS,
  OBSERVATORY_BODY_PLANS,
  OBSERVATORY_WINDOW_RHYTHMS,
  Parts,
  R,
  SlotLedger,
  budgetFor,
  marksOf,
  observatory,
  planFoundation,
  resolveObservatoryAxes,
  splitBays,
} from "@gaia/forms";
import { drawsFrom, streamOf } from "@gaia/numbers";
import { describe, expect, it } from "vitest";

const SLOW = 120_000;

const GLOW_ROWS = new Set<number>([
  R.lamp,
  R.glass,
  R.glassHigh,
  R.glassLow,
  R.room,
]);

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

function assertNoGlowRows(form: Form): void {
  for (const paint of form.paints) {
    expect(paint.wood.rows.some((r) => GLOW_ROWS.has(r))).toBe(false);
    expect(paint.built.rows.some((r) => GLOW_ROWS.has(r))).toBe(false);
    for (const wash of paint.washes) {
      if (typeof wash.row === "number") {
        expect(GLOW_ROWS.has(wash.row)).toBe(false);
      }
    }
  }
}

describe("compositional architectural grammar", () => {
  it("splits facade bays, checks collision-safe slots, and plans deep slope foundations", () => {
    const bays = splitBays(8, 2, true, drawsFrom(42));
    expect(bays.length).toBe(4);
    expect(bays.filter((b) => b.slot === "door")).toHaveLength(1);

    const ledger = new SlotLedger();
    expect(
      ledger.tryClaim({ min: [-2, 0, -2], max: [2, 6, 2], tag: "body" }),
    ).toBe(true);
    expect(
      ledger.tryClaim({ min: [1, 0, -1], max: [4, 4, 1], tag: "wing" }),
    ).toBe(false);
    expect(
      ledger.tryClaim({ min: [2.5, 0, -1], max: [5, 4, 1], tag: "wing" }),
    ).toBe(true);

    const steep = planFoundation(4.5, {
      height: (x: number, z: number): number => -0.38 * z - 0.12 * x,
    });
    expect(steep.mode).toBe("terraced-retaining");
    expect(steep.sinkDepth).toBeGreaterThanOrEqual(2.6);
  });

  it("composes observatories with unmistakable variety across seeds", () => {
    const seeds = Array.from({ length: 12 }, (_, i) => `obs-seed-${i + 1}`);
    const resolved = seeds.map((seed) =>
      resolveObservatoryAxes({ weight: 2, age: 0, rand: streamOf(seed) }),
    );
    expect(
      new Set(resolved.map((a) => a.bodyPlan)).size,
    ).toBeGreaterThanOrEqual(3);
    expect(
      new Set(resolved.map((a) => a.crownStyle)).size,
    ).toBeGreaterThanOrEqual(3);
    expect(
      new Set(resolved.map((a) => a.materialFamily)).size,
    ).toBeGreaterThanOrEqual(3);
    expect(
      new Set(resolved.map((a) => a.attachment)).size,
    ).toBeGreaterThanOrEqual(3);
    expect(
      new Set(resolved.map((a) => a.windowRhythm)).size,
    ).toBeGreaterThanOrEqual(3);
  });

  it(
    "builds all 4 body plans, 4 crowns, 4 materials, 4 attachments & 4 window rhythms within budget and anchors deep into slopes",
    () => {
      const parts = new Parts();
      const steepLand = {
        height: (x: number, z: number): number => -0.35 * z - 0.1 * x,
      };
      const indices = [0, 1, 2, 3] as const;
      for (const idx of indices) {
        const combo = {
          bodyPlan: OBSERVATORY_BODY_PLANS[idx],
          crownStyle: CROWN_STYLES[idx],
          materialFamily: MATERIAL_FAMILIES[idx],
          attachment: OBSERVATORY_ATTACHMENTS[idx],
          windowRhythm: OBSERVATORY_WINDOW_RHYTHMS[idx],
        };
        const thriving = observatory(
          {
            weight: 2,
            age: 0,
            rand: streamOf(`combo-${idx}`),
            land: steepLand,
            ...combo,
          },
          parts,
        );
        expect(marksOf(thriving.paints)).toBeLessThanOrEqual(
          budgetFor("monument", 2),
        );
        expect(minYOf(thriving)).toBeLessThanOrEqual(-2.4);
        expect(thriving.lamps?.length ?? 0).toBeGreaterThan(0);

        const ruined = observatory(
          {
            weight: 2,
            age: 4,
            rand: streamOf(`combo-${idx}`),
            land: steepLand,
            ...combo,
          },
          parts,
        );
        expect(marksOf(ruined.paints)).toBeLessThanOrEqual(
          budgetFor("monument", 2),
        );
        expect(ruined.lamps).toEqual([]);
        assertNoGlowRows(ruined);
      }
    },
    SLOW,
  );
});
