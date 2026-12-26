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
const COATING: Pace = { seconds: 6, many: 150, seen: 2.6, gap: 0, rest: 1.6 };
const PACES: Readonly<Record<Stage, Pace>> = {
  sketched: { seconds: 1.6, many: 90, seen: 1, gap: 0, rest: 0 },
  washed: { seconds: 2.9, many: 95, seen: 2.2, gap: 0, rest: 0.6 },
  covered: COATING,
  closed: COATING,
  painted: { seconds: 48, many: 950, seen: 2, gap: 0.25, rest: 3.2 },
  refined: { seconds: 130, many: 1540, seen: 2, gap: 0.25, rest: 3.2 },
  ended: { seconds: 200, many: 480, seen: 1.6, gap: 0.9, rest: 1.4 },
};
/** While he paints a map: the ground of the canvas, the land, what is done of the world, and what he does while nothing new can be seen. */
export const MAP_PACES = {
  prime: { seconds: 16, many: 40, seen: 1.6, gap: 0.2, rest: 0.6 },
  land: PACES.painted,
  due: PACES.painted,
  calm: { seconds: 135, many: 300, seen: 1.6, gap: 0.9, rest: 0.4 },
  leaves: { seconds: 6, many: 110, seen: 2, gap: 0.3, rest: 0 },
} as const satisfies Record<string, Pace>;
/** What to expect of a stage before it is planned, in seconds. */
const EXPECTED = {
  washed: 2.9,
  covered: 7.6,
  closed: 13.6,
  painted: 61.6,
  refined: 191.6,
  ended: 400,
} as const;
const SKETCHING = 1.6;
/** Seconds by which a stage that isn't planned to its end lies beyond what is. */
const BEYOND = 0.01;

export class Rhythm implements Planned {
  readonly marks: Record<Stage, number>;
  /** Up to where the strokes are planned, in seconds. */
  time = 0;
  readonly #width: number;
  readonly #draw: () => number;
  #stage: Stage = "sketched";
  #dip: number | undefined;
  #end = 0;

  /** `width` is that of the canvas. */
  constructor(width: number, isOver: boolean, draw: () => number) {
    this.marks = { ...EXPECTED, sketched: isOver ? 0 : SKETCHING };
    this.#width = width;
    this.#draw = draw;
  }

  reach(stage: Stage): void {
    this.marks[stage] = this.time;
    this.#stage = STAGES[STAGES.indexOf(stage) + 1] ?? "ended";
  }
  /** Gives the next stroke its moment, in the pace of the stage he is at or in another one. */
  place(stroke: Stroke, pace: Pace = PACES[this.#stage]): Moment {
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
