// How the painter's hand spends its time, and when it may stop.
//
// The strokes lie on a clock in seconds, in the rhythm of a hand. While a world loads
// the coats follow its pace. Once the world is ready, he finishes the brush load already
// in hand within a brief beat so a roof or wall is never cut off mid-stroke — unless the
// person presses a key or clicks, which skips that beat at once. Over a picture that
// hangs there already he finishes the first big shapes, if that takes but a moment, so
// that nothing old is left between them.

import { clamp } from "@gaia/numbers";
import type { Stage } from "../hand/stroke.ts";

/** Seconds for the searching graphite placement lines. */
const PENCIL = 0.42;
/** The shortest and the longest loading to prepare for, in seconds. */
const LOADING = [3.4, 60] as const;
/** As long as nothing is loaded he expects so many seconds, or so many times what has passed. */
const EXPECTED = { least: 10, times: 2 } as const;
/** A world whose files are all here still has to be unpacked. This is the share of the time that the files take. */
const FILES = 0.72;
/** The share of the loading in which sky, meadow and path are to be closed. */
const COATS = 0.45;
/** How much faster than its own rhythm the hand may go: in the coats, after them, and over another picture. */
const IN_COATS = 5;
const AFTER_COATS = 3.8;
const AT_ONCE = 7;
/** Seconds for a balanced study painted over another picture (map jump), skippable immediately on tap or key once ready. */
export const OVER_STUDY = 7;
/** Seconds at most that he takes to finish the brush load already in hand once the world is ready. */
export const LOAD_BEAT = 0.6;
/** Seconds in which the hand changes its pace. */
const CHANGING = { coats: 0.25, after: 0.6 } as const;

/** What the hand knows of the world while it works. */
export interface Going {
  /** Seconds for which the canvas has been seen. */
  readonly since: number;
  /** How much of the world is loaded, 0 to 1. */
  readonly share: number;
  /** Whether one can go there. */
  readonly isReady: boolean;
  /** Whether somebody wants to. */
  readonly isEager: boolean;
  /** When the brush load currently in hand ends on the stroke clock, if one is active. */
  readonly loadEnd?: number;
}

/** What was planned so far. Both still grow while the hand works. */
export interface Planned {
  /** When the hand is done with each stage, in seconds of the clock. */
  readonly marks: Readonly<Record<Stage, number>>;
}

/** A stretch of the calm part that is laid once more, for the `turn`th time. */
export interface Again {
  readonly from: number;
  readonly to: number;
  readonly turn: number;
}

export class Tempo {
  readonly #planned: Planned;
  readonly #isOver: boolean;
  /** Runs over the strokes. */
  clock = 0;
  rate: number;
  /** No stroke begins any more. */
  isDry = false;
  again: Again | undefined;
  /** When one could go there, in seconds since the canvas is seen. */
  #readyAt: number | undefined;
  /** The stroke-clock end of the brush load that was in hand when the world became ready. */
  #finishAt: number | undefined;

  constructor(planned: Planned, isOver: boolean) {
    this.#planned = planned;
    this.#isOver = isOver;
    this.rate = isOver ? 1.85 : 1;
  }

  /** Goes on by so many seconds. */
  step(passed: number, going: Going): void {
    const { drawn, closed } = this.#stages;
    this.again = undefined;
    if (going.isReady && this.#mayStop(going)) this.isDry = true;
    else if (going.isReady && !this.#isOver && this.#finishAt !== undefined) {
      this.#finishLoad(passed, going);
    } else if (this.#isOver) this.#stepOver(passed, going);
    else if (this.clock < drawn) this.#draw(passed);
    else if (this.clock < closed) this.#coat(passed, going);
    else this.#refine(passed, going);
  }

  get #stages(): { drawn: number; closed: number } {
    const { sketched, closed } = this.#planned.marks;
    return { drawn: sketched, closed };
  }
  /** Whether the painting may stop now: eager input skips any finish beat or map study at once once ready. */
  #mayStop({ since, isEager, loadEnd }: Going): boolean {
    this.#readyAt ??= since;
    const late = since - this.#readyAt;
    if (this.#isOver) {
      if (isEager) return true;
      return this.clock >= this.#planned.marks.refined || since >= OVER_STUDY;
    }
    if (isEager) return true;
    if (loadEnd === undefined) return true;
    this.#finishAt ??= loadEnd;
    return this.clock >= this.#finishAt || late >= LOAD_BEAT;
  }
  #finishLoad(passed: number, { since }: Going): void {
    const target = this.#finishAt ?? this.clock;
    const left = Math.max(0, target - this.clock);
    const remaining = Math.max(
      0.12,
      LOAD_BEAT - (since - (this.#readyAt ?? since)),
    );
    this.rate = clamp(left / remaining, Math.max(1.5, this.rate), IN_COATS);
    this.clock = Math.min(target, this.clock + this.rate * passed);
    if (this.clock >= target) this.isDry = true;
  }
  /** Seconds the whole loading will take, as far as one can tell. */
  #loading({ since, share }: Going): number {
    const [least, most] = LOADING;
    const unknown = Math.max(EXPECTED.least, EXPECTED.times * since);
    const guess = share > 0.05 ? since / (share * FILES) : unknown;
    return clamp(guess, least, most);
  }
  #change(to: number, share: number): void {
    this.rate += (to - this.rate) * Math.min(1, share);
  }

  #stepOver(passed: number, { since }: Going): void {
    const { refined } = this.#planned.marks;
    const left = Math.max(0, refined - this.clock);
    const remaining = Math.max(0.5, OVER_STUDY - since);
    const wish = clamp(left / remaining, 1.4, AT_ONCE);
    this.#change(wish, passed / CHANGING.coats);
    this.clock += this.rate * passed;
  }
  #draw(passed: number): void {
    const { drawn } = this.#stages;
    const goes = (drawn * passed) / PENCIL;
    this.clock = Math.min(drawn, this.clock + goes);
  }
  #coat(passed: number, going: Going): void {
    const { closed } = this.#stages;
    const left = closed - this.clock;
    const seconds = this.#loading(going) * COATS - going.since;
    const wish = clamp(left / Math.max(0.6, seconds), 1, IN_COATS);
    this.#change(wish, passed / CHANGING.coats);
    this.clock = Math.min(closed, this.clock + this.rate * passed);
  }
  #refine(passed: number, going: Going): void {
    const { painted, refined, ended } = this.#planned.marks;
    const seconds = Math.max(1, this.#loading(going) - going.since);
    const wish =
      this.clock < painted
        ? clamp((painted - this.clock) / seconds, 1, AFTER_COATS)
        : 1;
    this.#change(wish, passed / CHANGING.after);
    const before = this.clock;
    this.clock += this.rate * passed;
    if (this.clock <= ended) return;
    // A world that takes longer than all there is to do sees the calm part once more.
    const calm = ended - refined;
    const turn = Math.floor((this.clock - ended) / calm) + 1;
    const start = ended + (turn - 1) * calm - refined;
    const from = Math.max(refined, before - start);
    this.again = { from, to: this.clock - start, turn };
  }
}
