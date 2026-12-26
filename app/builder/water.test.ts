import { expect, it } from "vitest";
import { keptWater, waterAfter } from "./water.ts";

it("the waters keep the palette of the first world through every later one", () => {
  // Nothing is remembered, so they choose.
  expect(keptWater(undefined, "plan 1")).toEqual({});
  const { water } = waterAfter(undefined, "lake", "plan 1");
  // The same world again has the same name.
  expect(keptWater(water, "plan 1")).toEqual({});
  expect(waterAfter(water, "lake", "plan 1").water).toEqual(water);
  // Another one keeps the color, however often the code changes.
  expect(keptWater(water, "plan 2")).toEqual({ water: "lake" });
  expect(waterAfter(water, "lake", "plan 2").water).toEqual(water);
  expect(keptWater(water, "plan 3")).toEqual({ water: "lake" });
});

it("a land without water forgets nothing, and a palette that is gone is chosen anew", () => {
  const had = { palette: "lake", plan: "plan 1" };
  expect(waterAfter(had).water).toEqual(had);
  expect(waterAfter(undefined)).toEqual({});
  const gone = { palette: "no such palette", plan: "plan 1" };
  expect(keptWater(gone, "plan 2")).toEqual({});
  expect(waterAfter(gone, "garden", "plan 2").water).toEqual({
    palette: "garden",
    plan: "plan 2",
  });
});
