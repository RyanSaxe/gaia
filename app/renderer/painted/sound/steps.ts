// Which footfall one hears. The walker's own step count says when, and the ground under
// the foot says what.

import type { Underfoot } from "@gaia/land";
import { clamp, smooth } from "@gaia/numbers";

/** The grounds that are recorded. Grass that nobody waters is `dry`. */
export type Ground = Underfoot | "dry" | "water";

export interface Foot {
  /** Seconds. */
  readonly time: number;
  readonly on: Ground;
  /** In meters a second. */
  readonly pace: number;
  /** How hard the body came down: 0 for a step, and 1 for a deep fall. */
  readonly fall: number;
}

export interface Footfall {
  readonly ground: Ground;
  /** The number of the recording. */
  readonly cut: number;
  readonly dB: number;
  /** -1 for the left foot and 1 for the right. */
  readonly side: -1 | 1;
}

/** Whoever stands so long begins a new walk, in seconds. */
const PAUSE = 2;
/** So many of the last recordings on a ground never come again at once. */
const LAST = 12;

/** No landing is louder than this, in dB. The loudest recording of each ground then comes to four fifths of full scale, and what else is heard finds room above it. */
const LOUDEST: Readonly<Record<Ground, number>> = {
  grass: 8.7,
  dry: 9.9,
  leaves: 8.4,
  earth: 9,
  stone: 8.8,
  wood: 5.4,
  water: 6.1,
};

/** Dry grass is no change of the ground. */
const alike = (on: Ground): Ground => (on === "dry" ? "grass" : on);

/**
 * Keeps count for one walker. `cuts` tells how many recordings a ground has, and
 * `random` gives numbers from 0 to 1. One foot is never quite as heavy as the other.
 * Steps on one ground settle into the background after a while, and come forward again
 * when the ground changes or a walk begins.
 */
export class Footfalls {
  readonly #cuts: (on: Ground) => number;
  readonly #random: () => number;
  readonly #used = new Map<Ground, readonly number[]>();
  #side: -1 | 1 = 1;
  #weight = 0;
  #begun = -Infinity;
  #last = -Infinity;
  #changed = -Infinity;
  #was: Ground | undefined;

  constructor(cuts: (on: Ground) => number, random: () => number) {
    this.#cuts = cuts;
    this.#random = random;
  }

  #sway(by: number): number {
    const random = this.#random;
    return by * (random() + random() + random() - 1.5) * 2;
  }

  #cut(on: Ground): number {
    const many = this.#cuts(on);
    const used = this.#used.get(on) ?? [];
    const free = Array.from({ length: many }, (_, k) => k).filter(
      (k) => !used.includes(k),
    );
    const cut = free[Math.floor(this.#random() * free.length)] as number;
    this.#used.set(on, [...used, cut].slice(-Math.min(LAST, many >> 1)));
    return cut;
  }

  next({ time, on, pace, fall }: Foot): Footfall {
    if (time - this.#last > PAUSE) this.#begun = time;
    if (alike(on) !== this.#was) this.#changed = time;
    this.#last = time;
    this.#was = alike(on);
    this.#side = this.#side === 1 ? -1 : 1;
    const cut = this.#cut(on);
    this.#weight = 0.8 * this.#weight + this.#sway(1);
    const settled =
      2.5 *
      smooth(8, 14, time - this.#begun) *
      smooth(1.5, 6, time - this.#changed);
    const quick = -5 * smooth(3, 0.5, pace) + 3 * smooth(4.5, 9, pace);
    const heavy = clamp(this.#weight + this.#sway(1.2), -4.5, 3.5);
    const step = heavy - settled + quick;
    const landing = Math.min(step + 6 * fall, LOUDEST[on]);
    return {
      ground: on,
      cut,
      side: this.#side,
      dB: Math.max(step, landing),
    };
  }
}
