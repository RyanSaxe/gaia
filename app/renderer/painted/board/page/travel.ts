// Moves the rows of a page. They follow the hand exactly, and come to rest at the
// beginning of a line.

import type { Rows } from "../code/rows.ts";

/** Milliseconds after the last push at which the board begins to settle. */
const PAUSE = 90;
/** The share of the way that is left which one frame takes. */
const PULL = 0.34;

type Motion =
  | { readonly is: "resting" }
  | { readonly is: "held"; readonly pause: ReturnType<typeof setTimeout> }
  | { readonly is: "settling"; readonly frame: number };
const RESTING: Motion = { is: "resting" };

export class Travel {
  readonly #rows: Rows;
  readonly #show: () => void;
  #motion: Motion = RESTING;
  #at = 0;

  /** `show` is called whenever something has moved. */
  constructor(rows: Rows, show: () => void) {
    this.#rows = rows;
    this.#show = show;
  }

  /** The row at the top. While it moves this is no whole number. */
  get at(): number {
    return this.#at;
  }
  get isResting(): boolean {
    return this.#motion.is === "resting";
  }
  isInSight(row: number): boolean {
    return row >= this.#at && row < this.#at + this.#rows.seen;
  }

  /** Goes to a row at once. */
  jump(row: number): void {
    this.#stop();
    this.#at = this.#rows.restAt(this.#within(row));
    this.#show();
  }
  /** Moves by some rows, or by a part of one, as a hand does. */
  push(rows: number): void {
    if (this.#rows.fits) return;
    this.#stop();
    this.#at = this.#within(this.#at + rows);
    this.#motion = {
      is: "held",
      pause: setTimeout(() => this.#settle(this.#rows.restAt(this.#at)), PAUSE),
    };
    this.#show();
  }
  /** One line on or back. In a line longer than the board it is one row. */
  step(by: 1 | -1): void {
    const { count } = this.#rows;
    if (count === 0) return;
    const row = Math.floor(this.#at);
    if (this.#rows.isEndless(row)) {
      this.jump(row + by);
      return;
    }
    const line = this.#rows.row(row).line + by;
    this.jump(line < 0 ? 0 : this.#rows.first(line));
  }
  end(): void {
    this.#stop();
  }

  #within(row: number): number {
    return Math.max(0, Math.min(this.#rows.lastTop, row));
  }
  #stop(): void {
    if (this.#motion.is === "held") clearTimeout(this.#motion.pause);
    if (this.#motion.is === "settling") {
      cancelAnimationFrame(this.#motion.frame);
    }
    this.#motion = RESTING;
  }
  #settle(goal: number): void {
    const frame = requestAnimationFrame(() => {
      const left = goal - this.#at;
      if (Math.abs(left) < 0.02) {
        this.#at = goal;
        this.#motion = RESTING;
      } else {
        this.#at += left * PULL;
        this.#settle(goal);
      }
      this.#show();
    });
    this.#motion = { is: "settling", frame };
  }
}
