// How the painter's hand spends its time, and when it may stop.
//
// The strokes lie on a clock in seconds, in the rhythm of a hand. While a world loads
// the coats follow its pace, and they are always finished. Over a picture that hangs
// there already the hand is quick from the start and stops as soon as the place is
// ready: a painting begun is enough. Only the first big shapes are always finished,
// so that nothing old is left between them.

import { clamp, lerp } from "@gaia/numbers";
import type { Stage } from "../hand/stroke.ts";

/** Seconds in which the canvas stands empty. */
const EMPTY = 0.35;
/** All pairs are for peace and for a hurry. Seconds for the drawing, while a world loads and once it is there. */
const PENCIL = [1.5, 0.45] as const;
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
/** Seconds for coats that are not done when the world is there, and at most for the brush in hand. */
const REST_OF_COATS = [1.5, 0.9] as const;
const EMPTYING = [0.45, 0.12] as const;
/** Seconds in which somebody's hurry reaches the hand, and in which it changes its pace. */
const HURRYING = 0.25;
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
}

/** What was planned so far. Both still grow while the hand works. */
export interface Planned {
  /** When the hand is done with each stage, in seconds of the clock. */
  readonly marks: Readonly<Record<Stage, number>>;
  /** The moments at which it dips the brush. */
  readonly dips: readonly number[];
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
  /** The brush is empty, and no stroke begins any more. */
  isDry = false;
  again: Again | undefined;
  /** From 0 for peace to 1 for a hurry. */
  #haste = 0;
  #coatRate: number | undefined;
  #dryAt: number | undefined;

  constructor(planned: Planned, isOver: boolean) {
    this.#planned = planned;
    this.#isOver = isOver;
    this.rate = isOver ? AT_ONCE : 1;
  }

  /** Goes on by so many seconds. */
  step(passed: number, going: Going): void {
    const { drawn, closed } = this.#stages;
    if (going.isEager) {
      this.#haste = Math.min(1, this.#haste + passed / HURRYING);
    }
    this.again = undefined;
    if (this.#isOver) this.#stepOver(passed, going);
    else if (going.since < EMPTY && !going.isReady) return;
    else if (this.clock < drawn) this.#draw(passed, going);
    else if (this.clock < closed) this.#coat(passed, going);
    else if (going.isReady) this.#empty(passed);
    else this.#refine(passed, going);
  }

  get #stages(): { drawn: number; closed: number } {
    const { sketched, closed } = this.#planned.marks;
    return { drawn: sketched, closed };
  }
  #hasty([calm, quick]: readonly [number, number]): number {
    return lerp(calm, quick, this.#haste);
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

  #stepOver(passed: number, { isReady }: Going): void {
    const { washed, closed } = this.#planned.marks;
    if (isReady && this.clock >= washed) {
      this.#empty(passed);
      return;
    }
    this.rate = this.clock < closed ? AT_ONCE : AFTER_COATS;
    this.clock += this.rate * passed;
  }
  #draw(passed: number, { isReady }: Going): void {
    const { drawn } = this.#stages;
    const goes = (drawn * passed) / PENCIL[isReady ? 1 : 0];
    this.clock = Math.min(drawn, this.clock + goes);
  }
  #coat(passed: number, going: Going): void {
    const { drawn, closed } = this.#stages;
    const left = closed - this.clock;
    let wish: number;
    if (going.isReady) {
      const seconds = this.#hasty(REST_OF_COATS) * (left / (closed - drawn));
      this.#coatRate ??= left / Math.max(0.35, seconds);
      wish = Math.max(1, this.#coatRate);
    } else {
      const seconds = this.#loading(going) * COATS - going.since;
      wish = clamp(left / Math.max(0.6, seconds), 1, IN_COATS);
    }
    this.#change(wish, passed / CHANGING.coats);
    this.clock = Math.min(closed, this.clock + this.rate * passed);
  }
  #refine(passed: number, going: Going): void {
    const { painted, ended } = this.#planned.marks;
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
    const calm = ended - painted;
    const turn = Math.floor((this.clock - ended) / calm) + 1;
    const start = ended + (turn - 1) * calm - painted;
    const from = Math.max(painted, before - start);
    this.again = { from, to: this.clock - start, turn };
  }
  /** Goes on to the next moment at which the brush would be dipped. */
  #empty(passed: number): void {
    const pace = Math.max(1, this.rate);
    const next = this.#planned.dips.find((at) => at > this.clock);
    const most = this.#isOver ? EMPTYING[1] : this.#hasty(EMPTYING);
    this.#dryAt ??= Math.min(next ?? this.clock, this.clock + most * pace);
    if (this.clock < this.#dryAt) {
      this.clock = Math.min(this.#dryAt, this.clock + pace * passed);
    } else this.isDry = true;
  }
}
