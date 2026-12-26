// One day, without a step in it. Settled looks stand at fixed times, and everything
// between them is a smooth passing.

import { lerp } from "@gaia/numbers";
import type { Hour } from "./hours.ts";

/** The world keeps the time of the place where it is looked at, so its day takes a day. */
export const DAY_SECONDS = 86_400;

/** When each settled look stands. */
export const TIMES = [
  [0, "night"],
  [4.7, "night"],
  [5.6, "blue"],
  [6.7, "dawn"],
  [8, "morning"],
  [10, "noon"],
  [15.5, "noon"],
  [18, "late"],
  [19.35, "dusk"],
  [20.25, "blue"],
  [21.4, "night"],
  [24, "night"],
] as const satisfies readonly (readonly [clock: number, hour: Hour])[];

const onClock = (clock: number): number => ((clock % 24) + 24) % 24;

/** The two looks a clock lies between, and how far it has passed to the second. */
interface Passing {
  readonly from: Hour;
  readonly to: Hour;
  readonly share: number;
}

export function passingAt(clock: number): Passing {
  const now = onClock(clock);
  const next = TIMES.findIndex(([at]) => at > now);
  const [began, from] = TIMES[next - 1] as (typeof TIMES)[number];
  const [ends, to] = TIMES[next] as (typeof TIMES)[number];
  if (from === to) return { from, to, share: 0 };
  const w = (now - began) / (ends - began);
  // Eased a little, so the light lingers at each settled look.
  return { from, to, share: lerp(w, w * w * (3 - 2 * w), 0.5) };
}

/** A moment of a day. */
export interface Moment {
  /** The hour, 0 to 24. */
  readonly clock: number;
  /** Seconds that the wind has blown. It carries the clouds and their shade. */
  readonly seconds: number;
}

/** The one owner of the time. */
export class Day implements Moment {
  #clock: number;
  #seconds = 0;
  readonly #speed: number;
  readonly #isPinned: boolean;
  /** Seconds of the wind in one of a person's. */
  readonly #haste: number;

  /** A pinned hour holds the sun and leaves the wind. */
  constructor(
    clock: number,
    {
      speed = 1,
      isPinned = false,
    }: { speed?: number; isPinned?: boolean } = {},
  ) {
    this.#clock = onClock(clock);
    this.#speed = speed;
    this.#isPinned = isPinned;
    this.#haste = Math.max(1, speed) ** 0.75;
  }

  get clock(): number {
    return this.#clock;
  }

  get seconds(): number {
    return this.#seconds;
  }

  /** Hours that the clock moves on with each second of the wind. */
  get pace(): number {
    if (this.#isPinned) return 0;
    return (this.#speed * 24) / DAY_SECONDS / this.#haste;
  }

  /** When a day is hurried its clouds hurry too, though a little less, or they would only flicker by. */
  advance(seconds: number): void {
    this.#seconds += seconds * this.#haste;
    if (this.#isPinned) return;
    this.set(this.#clock + (seconds * this.#speed * 24) / DAY_SECONDS);
  }

  set(clock: number): void {
    this.#clock = onClock(clock);
  }
}
