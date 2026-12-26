// Which stroke comes next while a world is built, and when. What is new comes first, as
// fast as `tempo.ts` lets it. But something moves always: as soon as nobody could have
// seen a stroke for a moment, he puts in one that can be seen.

import type { Grid } from "../hand/raster.ts";
import { lengthOf } from "../hand/lines.ts";
import type { Stroke } from "../hand/stroke.ts";
import type { Moment } from "../brush/notes.ts";
import { MAP_PACES, type Rhythm } from "../brush/rhythm.ts";
import type { WaitCourse } from "./course.ts";
import { USUAL, type WaitStep } from "./plan.ts";
import { WaitTempo } from "./tempo.ts";

/** Seconds of the clock that he plans ahead, and after which he shows that he is still there. */
const AHEAD = 0.5;
const STILL = 0.4;
/** Strokes that he knows of before he lays them, at most. */
const FORESEEN = 2400;
/** Seconds that a stroke takes in his own rhythm, as he expects it at first, and how much each one that he lays teaches him. */
const EXPECTED = 0.1;
const LEARNING = 0.02;
/** From this width and length on, in pixels of a usual canvas, one sees a stroke on a phone. */
const SEEN = { width: 14, length: 60 } as const;

export interface Placed {
  readonly stroke: Stroke;
  readonly moment: Moment;
}

export class Turns {
  readonly #course: WaitCourse;
  readonly #rhythm: Rhythm;
  readonly #tempo = new WaitTempo();
  readonly #unit: number;
  readonly #waiting: WaitStep[] = [];
  /** Seconds that one of them takes in his own rhythm. */
  #usually = EXPECTED;
  /** When a stroke last began that one can see. */
  #seen = 0;

  constructor(course: WaitCourse, rhythm: Rhythm, canvas: Grid) {
    this.#course = course;
    this.#rhythm = rhythm;
    this.#unit = Math.sqrt((canvas.width * canvas.height) / USUAL);
  }

  /** Thinks ahead for as long as he may. */
  think(isTime: () => boolean): void {
    while (isTime() && this.#waiting.length < FORESEEN) {
      const step = this.#course.next();
      if (step === undefined) return;
      this.#waiting.push(step);
    }
  }
  /** The strokes for the next moment, after so many seconds have passed. `clock` is where the brush is now. */
  *place(clock: number, passed: number, share: number): Generator<Placed> {
    const waits = this.#waiting.length * this.#usually;
    const isLand = this.#waiting[0]?.pace === "land";
    this.#tempo.step(passed, { waits, isLand, share });
    while (this.#rhythm.time < clock + AHEAD) {
      const isStill = this.#rhythm.time - this.#seen > STILL;
      const step = isStill ? undefined : this.#waiting.shift();
      if (step === undefined) yield* this.#calmly();
      else yield this.#lay(step);
    }
  }

  #lay({ stroke, pace }: WaitStep): Placed {
    this.#course.lay();
    const usual = MAP_PACES[pace];
    const { rate } = this.#tempo;
    const before = this.#rhythm.time;
    const seconds = usual.seconds / rate;
    const moment = this.#rhythm.place(stroke, { ...usual, seconds });
    const took = (this.#rhythm.time - before) * rate;
    this.#usually += (took - this.#usually) * LEARNING;
    if (this.#isSeen(stroke)) this.#seen = moment.begins;
    return { stroke, moment };
  }
  *#calmly(): Generator<Placed> {
    const { strokes, pace } = this.#course.calm();
    for (const stroke of strokes) {
      yield { stroke, moment: this.#rhythm.place(stroke, MAP_PACES[pace]) };
    }
    // Leaves are small, so a broad stroke comes right after them.
    if (pace !== "leaves") this.#seen = this.#rhythm.time;
  }
  #isSeen({ width, way }: Stroke): boolean {
    const long = lengthOf(way) + width;
    return width >= SEEN.width * this.#unit && long >= SEEN.length * this.#unit;
  }
}
