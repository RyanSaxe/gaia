import { describe, expect, it } from "vitest";
import type { Stroke } from "../hand/stroke.ts";
import { Rhythm } from "./rhythm.ts";
import { Tempo } from "./tempo.ts";

const BEAT = 1 / 60;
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

/** A place that is ready from the start, planned so many strokes a beat: how many are planned once the brush is dry? */
function overPicture(washes: number, aBeat: number): number {
  const rhythm = new Rhythm(WIDTH, true, () => 0.5);
  const tempo = new Tempo(rhythm, true);
  let planned = 0;
  for (let since = 0; since < 60 && !tempo.isDry; since += BEAT) {
    for (let i = 0; i < aBeat && planned < washes; i++) {
      rhythm.place(wash(planned++));
      if (planned === washes) rhythm.reach("washed");
    }
    tempo.step(BEAT, { since, share: 1, isReady: true, isEager: false });
    tempo.clock = Math.min(tempo.clock, rhythm.time);
  }
  return planned;
}

describe("over another picture", () => {
  it.each([
    [95, 20],
    [95, 1],
    [220, 1],
    [220, 6],
  ])(
    "lays all %d of the first big shapes, thinking out %d a beat",
    (washes, aBeat) => {
      expect(overPicture(washes, aBeat)).toBe(washes);
    },
  );
});
