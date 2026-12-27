// How fast he paints a map while its world is built. The amount follows what is done,
// not the clock. In a build that takes long he lets what is new last until more comes,
// in a quick one he is never far behind.

import { clamp } from "@gaia/numbers";

/** Seconds in which he would like to be through with what waits: with the land before anything stands on it, and with the rest at least and at most. */
const LAND = 2.4;
const REST = { least: 2.8, most: 60 } as const;
/** At first nobody knows yet how long it will take, and somebody waits for the first village. So he gets slower only little by little, by such a share of the time that has passed. */
const SLOWER = 0.25;
/** He may be behind by so much of the time that the build will still take. */
const BEHIND = 0.1;
/** Seconds in which he changes his pace. */
const CHANGING = 0.7;
/** How much slower or faster than its own rhythm the hand may go. The land it lays broadly and never slowly. */
const RATE = { land: 3.5, least: 0.3, most: 11 } as const;

/** What there is to do. */
export interface Work {
  /** Seconds that everything takes that waits for him, in his own rhythm. */
  readonly waits: number;
  /** Whether what comes next is the land. */
  readonly isLand: boolean;
  /** How much of the world is built, 0 to 1. */
  readonly share: number;
}

export class WaitTempo {
  rate = 2.5;
  /** Seconds since something was built. */
  #age = 0;

  /** Goes on by so many seconds. */
  step(passed: number, { waits, isLand, share }: Work): void {
    if (share > 0) this.#age += passed;
    const left = share > 0 ? (this.#age * (1 - share)) / share : 0;
    const most = Math.min(REST.most, REST.least + this.#age * SLOWER);
    const spread = clamp(left * BEHIND, REST.least, most);
    const within = isLand ? LAND : spread;
    const goal = clamp(
      waits / within,
      isLand ? RATE.land : RATE.least,
      RATE.most,
    );
    this.rate += (goal - this.rate) * Math.min(1, passed / CHANGING);
  }
}
