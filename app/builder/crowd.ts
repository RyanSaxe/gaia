// How many threads may work on a world at a time. Nobody guesses what one of them costs:
// that depends on the land and on the system. It is measured what the whole process
// holds while they work, and one more comes or one goes by that.

import { totalmem } from "node:os";
import { availableMemory } from "node:process";

const GB = 2 ** 30;

/** The most a build may hold, and which share of all memory of the computer and of what is free: others need some too. */
const MOST = { bytes: 3.6 * GB, ofAll: 1 / 4, ofFree: 1 / 2 } as const;
/** So much is held for each thread that begins at once. Later ones come one by one. */
const FIRST = 0.6 * GB;
/** Milliseconds between two looks. */
const LOOK = 1000;

/** The bytes that a build may hold on this computer now. */
export const memoryForBuild = (): number =>
  Math.min(
    MOST.bytes,
    MOST.ofAll * totalmem(),
    MOST.ofFree * availableMemory(),
  );

export interface CrowdOptions {
  /** The bytes that all may hold together. */
  readonly room: number;
  /** The most threads that are offered. */
  readonly offered: number;
  /** What is held now. Left out, it is the resident memory of the whole process. That also counts what is free again and not yet taken back by the system, so there is some to spare. */
  readonly look?: () => number;
}

export class Crowd {
  readonly #room: number;
  readonly #look: () => number;
  #most: number;
  /** The most that was held since the number of threads last changed. */
  #peak = 0;
  /** How many looks went by since then. The first one still sees what was before. */
  #looks = 0;
  #timer: NodeJS.Timeout | undefined;

  constructor({
    room,
    offered,
    look = (): number => process.memoryUsage.rss(),
  }: CrowdOptions) {
    this.#room = room;
    this.#most = offered;
    this.#look = look;
  }

  /** How many begin at once. */
  get first(): number {
    return Math.max(1, Math.min(this.#most, Math.floor(this.#room / FIRST)));
  }

  /** Begins to look, until `stop`. */
  begin(): void {
    this.#timer = setInterval(() => this.look(), LOOK);
  }

  stop(): void {
    clearInterval(this.#timer);
  }

  look(): void {
    const now = this.#look();
    this.#looks++;
    if (this.#looks > 1) this.#peak = Math.max(this.#peak, now);
  }

  /** How many may go on, of so many that work now. */
  after(working: number): number {
    if (this.#looks < 2) return working;
    if (this.#peak > this.#room && working > 1) {
      // It was one too many, and would be again.
      this.#most = working - 1;
      return this.#changed(working - 1);
    }
    // One more takes no more than each that is there, with all that they share.
    const next = (this.#peak * (working + 1)) / working;
    const isRoom = working < this.#most && next < this.#room;
    return isRoom ? this.#changed(working + 1) : working;
  }

  #changed(working: number): number {
    this.#peak = 0;
    this.#looks = 0;
    return working;
  }
}
