// When a hand lays which stroke. The strokes of a load follow each other quickly, then
// the brush goes to the palette.

import { type Stage, STAGES, type Stroke } from "../hand/stroke.ts";
import { lengthOf } from "../hand/lines.ts";
import type { Moment } from "./notes.ts";
import type { Planned } from "./tempo.ts";

/** How a hand works up to a stage: how many seconds so many strokes take, and in strokes, how long one is seen moving, and how long the hand rests after it and at the palette. */
export interface Pace {
  readonly seconds: number;
  readonly many: number;
  readonly seen: number;
  readonly gap: number;
  readonly rest: number;
}
const PACES: Readonly<Record<Stage, Pace>> = {
  sketched: { seconds: 0.42, many: 52, seen: 1, gap: 0, rest: 0 },
  washed: { seconds: 2.2, many: 95, seen: 2.2, gap: 0, rest: 0.18 },
  covered: { seconds: 0.78, many: 64, seen: 1.9, gap: 0.01, rest: 0.22 },
  closed: { seconds: 1.8, many: 340, seen: 1.8, gap: 0.02, rest: 0.28 },
  painted: { seconds: 2.0, many: 430, seen: 1.7, gap: 0.03, rest: 0.35 },
  refined: { seconds: 5.0, many: 660, seen: 1.6, gap: 0.05, rest: 0.45 },
  ended: { seconds: 200, many: 480, seen: 1.6, gap: 0.25, rest: 0.4 },
};
/** Alla-prima rhythm for hung code-easel portraits (~2.0 s total across 4 natural stages). */
export const PORTRAIT_PACES: Readonly<Record<Stage, Pace>> = {
  sketched: { seconds: 0.26, many: 32, seen: 1.2, gap: 0, rest: 0 },
  washed: { seconds: 0.01, many: 1, seen: 1, gap: 0, rest: 0 },
  covered: { seconds: 0.48, many: 78, seen: 1.8, gap: 0.01, rest: 0.18 },
  closed: { seconds: 0.58, many: 220, seen: 1.7, gap: 0.02, rest: 0.24 },
  painted: { seconds: 0.38, many: 150, seen: 1.6, gap: 0.02, rest: 0.28 },
  refined: { seconds: 0.34, many: 160, seen: 1.5, gap: 0.03, rest: 0.32 },
  ended: { seconds: 0.34, many: 160, seen: 1.5, gap: 0.03, rest: 0.32 },
};
/** While he paints a map: the ground of the canvas, the land, what is done of the world, and what he does while nothing new can be seen. */
export const MAP_PACES = {
  prime: { seconds: 3.2, many: 40, seen: 1.5, gap: 0.04, rest: 0.18 },
  land: { seconds: 10, many: 950, seen: 1.9, gap: 0.04, rest: 0.3 },
  due: { seconds: 26, many: 950, seen: 1.9, gap: 0.06, rest: 0.45 },
  calm: { seconds: 135, many: 300, seen: 1.6, gap: 0.35, rest: 0.25 },
  leaves: { seconds: 6, many: 110, seen: 2, gap: 0.15, rest: 0 },
} as const satisfies Record<string, Pace>;
/** What to expect of a stage before it is planned, in seconds. */
const EXPECTED = {
  washed: 0.42,
  covered: 1.2,
  closed: 3.0,
  painted: 5.0,
  refined: 10.0,
  ended: 210,
} as const;
const EXPECTED_OVER = {
  washed: 2.2,
  covered: 4.0,
  closed: 5.8,
  painted: 7.8,
  refined: 12.8,
  ended: 212.8,
} as const;
const SKETCHING = 0.42;
/** Seconds by which a stage that isn't planned to its end lies beyond what is. */
const BEYOND = 0.01;

export class Rhythm implements Planned {
  readonly marks: Record<Stage, number>;
  /** Up to where the strokes are planned, in seconds. */
  time = 0;
  readonly #width: number;
  readonly #draw: () => number;
  readonly #paces: Readonly<Record<Stage, Pace>>;
  #stage: Stage = "sketched";
  #dip: number | undefined;
  #end = 0;

  /** `width` is that of the canvas. */
  constructor(
    width: number,
    isOver: boolean,
    draw: () => number,
    paces: Readonly<Record<Stage, Pace>> = PACES,
  ) {
    this.marks = isOver
      ? { ...EXPECTED_OVER, sketched: 0 }
      : { ...EXPECTED, sketched: SKETCHING };
    this.#width = width;
    this.#draw = draw;
    this.#paces = paces;
  }

  reach(stage: Stage): void {
    this.marks[stage] = this.time;
    this.#stage = STAGES[STAGES.indexOf(stage) + 1] ?? "ended";
  }
  /** Gives the next stroke its moment, in the pace of the stage he is at or in another one. */
  place(stroke: Stroke, pace: Pace = this.#paces[this.#stage]): Moment {
    const { seconds, many, seen, gap, rest } = pace;
    const beat = seconds / (many * (1.2 + gap + rest / 6.5));
    const way = Math.sqrt(lengthOf(stroke.way) / this.#width);
    const cost = (0.55 + 1.9 * way) * this.#about();
    const isDipped = stroke.dip !== this.#dip;
    this.#dip = stroke.dip;
    const palette = isDipped ? rest * this.#about() : 0;
    this.time += (palette + gap * this.#about()) * beat;
    const begins = this.time;
    const ends = Math.max(begins + cost * beat * seen, this.#end + 1e-4);
    this.#end = ends;
    this.time += cost * beat;
    this.#push();
    return { begins, ends };
  }
  /** What to expect was too little. Nobody may take a stage for finished that still gets strokes. */
  #push(): void {
    const soonest = this.time + BEYOND;
    for (const stage of STAGES.slice(STAGES.indexOf(this.#stage))) {
      this.marks[stage] = Math.max(this.marks[stage], soonest);
    }
  }
  /** No two movements take the same time. */
  #about(): number {
    return 0.7 + 0.6 * this.#draw();
  }
}
