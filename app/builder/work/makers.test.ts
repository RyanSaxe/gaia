import { fileURLToPath } from "node:url";
import { GARDEN_STYLES, type GardenThing, Parts } from "@gaia/forms";
import { streamOf } from "@gaia/numbers";
import { CATALOG, compose } from "@gaia/plan";
import { describe, expect, it } from "vitest";
import { readExample } from "../../example/read.ts";
import { made } from "./makers.ts";

const NEW_FAMILIES = [
  "working",
  "civic",
  "waterfront",
  "wayfinding",
  "yardcraft",
  "wilding",
] as const;

function checkPiece(family: string, kind: string): void {
  for (const age of [0, 4] as const) {
    const parts = new Parts();
    const form = made(
      family,
      {
        chosen: { kind },
        weight: 2,
        age,
        rand: streamOf(`contract|${family}|${kind}|${age}`),
      },
      parts,
    );
    expect(Number.isFinite(form.radius) && form.radius > 0).toBe(true);
    expect(Number.isFinite(form.height) && form.height > 0).toBe(true);
    expect(Number.isFinite(form.sink)).toBe(true);
    expect(form.paints.length).toBeGreaterThan(0);
    expect(Array.isArray(form.solids)).toBe(true);
    if (age === 4) expect(form.lamps ?? []).toHaveLength(0);
  }
}

describe("builder makers cover every catalog family and garden style", () => {
  it(
    "produces finite, solid forms for every option of the new architectural, nature and wayfinding families",
    () => {
      let checked = 0;
      for (const family of NEW_FAMILIES) {
        const block = CATALOG.blocks.find(({ id }) => id === family);
        expect(block, `catalog block ${family}`).toBeDefined();
        const options = Object.keys(block?.choices.kind?.options ?? {});
        expect(options.length).toBeGreaterThan(0);
        for (const kind of options) {
          checkPiece(family, kind);
          checked++;
        }
      }
      expect(checked).toBe(36);
    },
    // Constructing all 36 forms in both healthy and ruined states takes a few seconds.
    60_000,
  );

  it("exercises multiple visual styles deterministically across all 8 garden props", () => {
    const props = Object.keys(GARDEN_STYLES) as GardenThing[];
    expect(props).toHaveLength(8);
    for (const prop of props) {
      const signatures = new Set<string>();
      for (let seed = 0; seed < 18; seed++) {
        const parts = new Parts();
        const form = made(
          prop,
          {
            chosen: {},
            weight: 1,
            age: 0,
            rand: streamOf(`garden|${prop}|${seed}`),
          },
          parts,
        );
        expect(Number.isFinite(form.radius) && form.radius > 0).toBe(true);
        expect(Number.isFinite(form.height) && form.height > 0).toBe(true);
        expect(form.solids.length).toBeGreaterThan(0);
        const marks = form.paints.reduce(
          (sum, paint) =>
            sum +
            paint.wood.rows.length +
            paint.built.rows.length +
            paint.placed.length,
          0,
        );
        signatures.add(`${form.height.toFixed(2)}:${marks}`);
      }
      expect(signatures.size).toBeGreaterThanOrEqual(2);
    }
  });

  it(
    "places all six new families alongside classic blocks on the example project",
    async () => {
      const { graph } = await readExample(
        fileURLToPath(new URL("../../example", import.meta.url)),
      );
      const { plan } = compose(graph, CATALOG);
      const kinds = new Set(plan.placed.map(({ kind }) => kind));
      for (const family of NEW_FAMILIES) {
        expect(kinds.has(family), `expected ${family} in example plan`).toBe(
          true,
        );
      }
      expect(kinds.has("home")).toBe(true);
      expect(kinds.has("landmark")).toBe(true);
      expect(kinds.has("tree")).toBe(true);
    },
    // Composing the full example graph takes a couple of seconds.
    60_000,
  );
});
