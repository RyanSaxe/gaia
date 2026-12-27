import { describe, expect, it } from "vitest";
import type { Stroke } from "../hand/stroke.ts";
import { MAP_PACES, Rhythm } from "./rhythm.ts";

const WIDTH = 1984;
/** A wide one through the whole picture, like the first ones over another picture. */
const wash = (dip: number): Stroke => ({
  tool: "brush",
  width: 300,
  from: [0.2, 0.3, 0.2],
  to: [0.2, 0.3, 0.2],
  isFlat: true,
  seed: 1,
  dip,
  on: "ground",
  load: 1,
  dry: 0,
  pick: 0,
  body: 0.4,
  wet: 0,
  way: [
    [100, 500],
    [1800, 520],
  ],
});

describe("a stage of the picture", () => {
  it.each([20, 95, 220])(
    "is not finished before all of its %d strokes are planned",
    (strokes) => {
      const rhythm = new Rhythm(WIDTH, true, () => 0.5);
      for (let i = 0; i < strokes; i++) {
        rhythm.place(wash(i));
        expect(rhythm.marks.washed).toBeGreaterThan(rhythm.time);
      }
      rhythm.reach("washed");
      expect(rhythm.marks.washed).toBe(rhythm.time);
      expect(rhythm.marks.closed).toBeGreaterThan(rhythm.time);
    },
  );
  it("paces an alla-prima opening on bare linen to reach closed by three seconds and painted by five", () => {
    const rhythm = new Rhythm(WIDTH, false, () => 0.5);
    expect(rhythm.marks.sketched).toBeCloseTo(0.42, 2);
    expect(rhythm.marks.covered).toBeCloseTo(1.2, 2);
    expect(rhythm.marks.closed).toBeCloseTo(3, 2);
    expect(rhythm.marks.painted).toBeCloseTo(5, 2);
  });
  it("keeps cold-map ground priming brisk rather than stalling for many seconds", () => {
    expect(MAP_PACES.prime.seconds).toBeLessThan(5);
    expect(MAP_PACES.land.seconds).toBeLessThan(MAP_PACES.due.seconds);
  });
});
