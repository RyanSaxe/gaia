import { drawsFrom } from "@gaia/numbers";
import { describe, expect, it } from "vitest";
import { Rhythm } from "../brush/rhythm.ts";
import { lengthOf } from "../hand/lines.ts";
import type { Stroke } from "../hand/stroke.ts";
import { WaitCourse } from "./course.ts";
import { CANVAS, mapOf } from "./meadow.ts";
import { type Placed, Turns } from "./turns.ts";

const BEAT = 1 / 20;
/** Seconds after which the land is known. */
const KNOWN = 10;

/** All strokes of a build that takes so many seconds, and of some seconds after it. */
function paintedIn(seconds: number, after = 0, known = KNOWN): Placed[] {
  const course = new WaitCourse(CANVAS, [1, 1, 1]);
  const rhythm = new Rhythm(CANVAS.width, true, drawsFrom(3));
  const turns = new Turns(course, rhythm, CANVAS);
  const placed: Placed[] = [];
  let isKnown = false;
  for (let clock = 0; clock < seconds + after; clock += BEAT) {
    if (!isKnown && clock >= known) course.bring(mapOf(), []);
    isKnown ||= clock >= known;
    const share = isKnown ? Math.min(1, clock / seconds) : 0;
    course.share = share;
    turns.think(() => true);
    placed.push(...turns.place(clock, BEAT, share));
  }
  return placed;
}
/** On a phone the canvas is about 300 pixels wide. One sees what is two of them wide there and some more long. */
const PHONE = CANVAS.width / 300;
const isSeen = ({ width, way }: Stroke): boolean =>
  width > 1.9 * PHONE && lengthOf(way) + width > 7 * PHONE;

describe("a build that takes ten minutes", () => {
  const all = paintedIn(600);

  it("never leaves two seconds without a stroke that one sees on a phone", () => {
    const begins = all
      .filter(({ stroke }) => isSeen(stroke))
      .map(({ moment }) => moment.begins);
    const gaps = begins.slice(1).map((v, i) => v - (begins[i] as number));
    expect(begins[0]).toBeLessThan(2);
    expect(Math.max(...gaps)).toBeLessThan(2);
    expect(begins.at(-1)).toBeGreaterThan(598);
  });
  it("shows what is new only once it is done, and soon after", () => {
    const first = all.find(({ stroke }) => stroke.on === "house");
    expect(first?.moment.begins).toBeGreaterThan(0.3 * 600);
    expect(first?.moment.begins).toBeLessThan(0.45 * 600);
  });
});

describe("a build of half a minute", () => {
  it("has all its houses soon after", () => {
    const houses = paintedIn(30, 15)
      .filter(({ stroke }) => stroke.on === "house")
      .map(({ stroke }) => (stroke.way[0]?.[0] ?? 0) / CANVAS.width);
    expect(Math.min(...houses)).toBeLessThan(0.4);
    expect(Math.max(...houses)).toBeGreaterThan(0.7);
  });
  it("reaches land strokes promptly in the first few seconds once the map arrives", () => {
    const early = paintedIn(20, 0, 0.5).filter(
      ({ stroke, moment }) => stroke.on === "ground" && moment.begins <= 3.5,
    );
    expect(early.length).toBeGreaterThan(40);
  });
});
