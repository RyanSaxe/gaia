import { describe, expect, it } from "vitest";
import type { Stroke } from "../hand/stroke.ts";
import { MOST, Notes } from "./notes.ts";

const STROKE: Stroke = {
  tool: "brush",
  way: [
    [10, 10],
    [40, 10],
    [70, 30],
  ],
  width: 12,
  from: [1, 0.5, 0],
  to: [0.5, 0.5, 0],
  isFlat: true,
  seed: 3,
  dip: 1,
  on: "house",
  load: 1,
  dry: 0,
  pick: 0,
  body: 0.3,
  wet: 0,
};
/** One stroke after the other, each half a second long and begun a tenth after the last. */
function notesOf(count: number): Notes {
  const notes = new Notes();
  for (let i = 0; i < count; i++) {
    notes.add(STROKE, { begins: i / 10, ends: i / 10 + 0.5 });
  }
  return notes;
}

describe("the strokes that are on the canvas between two moments", () => {
  it("are those that have not ended and may have begun", () => {
    const notes = notesOf(100);
    const [first, end] = notes.between(3, 3.05, notes.count);
    expect(notes.ends(first - 1)).toBeLessThanOrEqual(3);
    expect(notes.ends(first)).toBeGreaterThan(3);
    expect(end).toBeGreaterThan(30);
    expect(end).toBeLessThan(35);
  });
  it("are found in a painting with more strokes than there is room for", () => {
    const count = MOST * 3 + 17;
    const notes = notesOf(count);
    const moment = count / 10 - 5;
    const [first, end] = notes.between(moment, moment + 0.05, notes.count);
    expect(notes.begins(first)).toBeCloseTo(moment - 0.4, 6);
    expect(end - first).toBeLessThan(10);
  });
  it("are none that come after the last one in hand", () => {
    const notes = notesOf(100);
    expect(notes.between(3, 9, 31)[1]).toBe(31);
  });
});

describe("what the chip has not got yet", () => {
  it("is given once", () => {
    const notes = notesOf(3);
    expect(notes.strokes.take()?.from).toBe(0);
    expect(notes.strokes.take()).toBeUndefined();
  });
  it("is only the rows that have changed", () => {
    const notes = notesOf(MOST - 1);
    notes.strokes.take();
    notes.add(STROKE, { begins: 0, ends: 1 });
    const rows = notes.strokes.take();
    expect(rows?.from).toBeGreaterThan(0);
    expect(rows?.values.length).toBeLessThan(2 * 1024 * 4 + 1);
  });
  it("remembers which brush load each stroke belongs to", () => {
    const notes = new Notes();
    notes.add({ ...STROKE, dip: 0 }, { begins: 0, ends: 0.1 });
    notes.add({ ...STROKE, dip: 7 }, { begins: 0.1, ends: 0.2 });
    notes.add({ ...STROKE, dip: 7 }, { begins: 0.2, ends: 0.3 });
    expect(notes.dip(-1)).toBe(0);
    expect(notes.dip(0)).toBe(0);
    expect(notes.dip(1)).toBe(7);
    expect(notes.dip(2)).toBe(7);
  });
});
