// How often Jev is asked while a world follows its folder by itself. Nobody may be
// there to see it, and a folder can get a new commit every minute for days.

const DAY_MS = 24 * 60 * 60_000;
/** So much time passes at least before Jev is asked again. */
const LEAST_MS = 60_000;
/** So much more passes for each request that went out within the last day. A person's own commits hardly notice it, and a
 * folder that changes without end comes to a few hundred requests a day, or a few thousand if every file changes. */
const FOR_EACH_MS = 5_000;

/** Asks again for what no answer came for, after a minute and then twice as long each time, up to an hour. */
export const againAfter = (inVain: number): number =>
  Math.min(60 * 60_000, LEAST_MS * 2 ** inVain);

export class Pace {
  #asked: { readonly at: number; readonly requests: number }[] = [];

  /** Writes down that so many requests went out. */
  asked(requests: number, now: number): void {
    if (requests > 0) this.#asked.push({ at: now, requests });
  }

  /** How long to wait before Jev is asked again, in milliseconds. */
  wait(now: number): number {
    this.#asked = this.#asked.filter(({ at }) => now - at < DAY_MS);
    const last = this.#asked.at(-1);
    if (last === undefined) return 0;
    const requests = this.#asked.reduce((sum, one) => sum + one.requests, 0);
    return Math.max(0, last.at + LEAST_MS + FOR_EACH_MS * requests - now);
  }
}
