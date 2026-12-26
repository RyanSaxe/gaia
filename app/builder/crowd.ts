// How many threads may work on a world at a time. Nobody guesses what one of them costs:
// that depends on the land and on the system. It is measured what the whole process
// holds while they work, and what is free beside it. One more thread comes or one goes
// by that, so other programs keep their memory, also those that start in the middle.

import { totalmem } from "node:os";
import { availableMemory } from "node:process";

const GB = 2 ** 30;

/** The most a build may hold, in bytes and as a share of all memory of the computer. */
const MOST = { bytes: 3.6 * GB, ofAll: 1 / 4 } as const;
/** The share that has to stay free beside it, or the computer would begin to swap. */
const SPARED = 1 / 8;
/** So much is held for each thread that begins at once. Later ones come one by one. */
const FIRST = 0.6 * GB;
/** Milliseconds between two looks. */
const LOOK = 1000;

/** What a look tells, in bytes. */
export interface Memory {
  /** What this process holds. */
  readonly held: number;
  /** What anybody could still take. */
  readonly free: number;
  /** What the computer has. */
  readonly all: number;
}

/** The resident memory also counts what is free again and not yet taken back by the system, so there is some to spare. */
const memoryNow = (): Memory => ({
  held: process.memoryUsage.rss(),
  free: availableMemory(),
  all: totalmem(),
});

export interface CrowdOptions {
  /** The most threads that are offered. */
  readonly offered: number;
  readonly look?: () => Memory;
}

export class Crowd {
  readonly #look: () => Memory;
  #most: number;
  /** What was held before the first of them began. An earlier crowd leaves something behind that the system hasn't taken back. */
  #before = 0;
  /** What was held at the last look. */
  #held = 0;
  /** The most that was held since the number of threads last changed. */
  #peak = 0;
  /** What a build may hold by itself, and what others leave of that now. */
  #limit = 0;
  #room = 0;
  /** How many looks went by since the number last changed. The first one still sees what was before. */
  #looks = 0;
  #timer: NodeJS.Timeout | undefined;

  constructor({ offered, look = memoryNow }: CrowdOptions) {
    this.#most = offered;
    this.#look = look;
  }

  /** Begins to look, until `stop`. Gives how many threads may work from the start. */
  begin(): number {
    this.look();
    this.#timer = setInterval(() => this.look(), LOOK);
    this.#looks = 0;
    this.#before = this.#held;
    const first = Math.floor((this.#room - this.#before) / FIRST);
    return Math.max(1, Math.min(this.#most, first));
  }

  stop(): void {
    clearInterval(this.#timer);
  }

  look(): void {
    const { held, free, all } = this.#look();
    this.#held = held;
    this.#limit = Math.min(MOST.bytes, MOST.ofAll * all);
    this.#room = Math.min(this.#limit, held + free - SPARED * all);
    this.#looks++;
    if (this.#looks > 1) this.#peak = Math.max(this.#peak, held);
  }

  /** How many may go on, of so many that work now. */
  after(working: number): number {
    if (this.#looks < 2) return working;
    if (this.#peak > this.#room) {
      if (working === 1) return working;
      // If they alone were too many, they would be again. What others take may come back.
      if (this.#peak > this.#limit) this.#most = working - 1;
      return this.#changed(working - 1);
    }
    // One more takes no more than each that is there, with all that they share.
    const each = (this.#peak - this.#before) / working;
    const next = this.#peak + each;
    const isRoom = working < this.#most && next < this.#room;
    return isRoom ? this.#changed(working + 1) : working;
  }

  #changed(working: number): number {
    this.#peak = 0;
    this.#looks = 0;
    return working;
  }
}
