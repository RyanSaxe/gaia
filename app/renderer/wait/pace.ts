// Paces the wait's strokes. Answers arrive in bursts seconds apart, so each
// kind of stroke has a queue that draws one item at a time at a steady pace,
// and speeds up only to finish a burst by about when the next is expected.
// Nothing is drawn before it happens, so the sheet trails the work by at most
// one burst, and `flush` draws the rest quickly once their part of the work
// is over.

/** One kind of stroke's pace. `everyMs` is the gap between strokes when the queue has time to spare, and the longest gap. */
export interface Pace {
  readonly everyMs: number;
  /** The least and the most time a burst is spread over, ms. */
  readonly spreadMs: readonly [number, number];
}

/**
 * How much longer than the expected gap a burst is spread over. Bursts arrive unevenly, so a burst spread over exactly
 * the gap would often finish before the next arrives, and the sheet would stop changing.
 */
const AHEAD = 1.6;
/**
 * How long a flush takes to draw what is left: `share` of the time the finished work took, within `ms`. Short work
 * ends its strokes quickly, and long work lets the pen speed up rather than jump.
 */
const FLUSH = { share: 0.25, ms: [600, 2500] } as const;

/** How long to give `flush` after work that took `tookMs`. */
export const flushWindow = (tookMs: number): number =>
  Math.max(FLUSH.ms[0], Math.min(FLUSH.ms[1], tookMs * FLUSH.share));

export interface Pacer<T> {
  /** Queues items that just happened, to draw one after another. */
  add(items: readonly T[], now: number): void;
  /** Removes and returns the items due by `now`, in arrival order. */
  due(now: number): T[];
  /** When the next item is due, or null when the queue is empty. */
  next(): number | null;
  /**
   * Sets how long the next burst is spread over, and the least any later burst is. A queue's own least spread suits
   * the slowest work it paces. The caller gives a shorter one once it has seen how fast this device works.
   */
  expect(ms: number): void;
  /** Draws everything left within `withinMs` of `now`, and everything added later as quickly. */
  flush(now: number, withinMs: number): void;
  readonly size: number;
}

/**
 * A queue drawn at `pace`. Items are drawn `everyMs` apart, or faster when the queue would otherwise finish after the
 * next burst is expected. The expected gap is the larger of the last gap and its average with the previous expected
 * gap, times `AHEAD`, clamped to `spreadMs`.
 */
export function pacer<T>(pace: Pace): Pacer<T> {
  const queue: T[] = [];
  /** When the next item may be drawn, and when the queue should be empty. */
  let at: number | null = null;
  let by = 0;
  let last: number | null = null;
  let least = pace.spreadMs[0];
  let gap = least;
  /** Set by `flush`: how quickly everything is drawn from then on. */
  let flushMs: number | null = null;
  const step = (): number =>
    Math.min(
      pace.everyMs,
      Math.max(0, by - (at ?? 0)) / Math.max(1, queue.length),
    );
  return {
    add(items, now): void {
      if (items.length === 0) return;
      if (last !== null) {
        const since = now - last;
        gap = Math.max(
          least,
          Math.min(
            pace.spreadMs[1],
            Math.max(since, (gap + since) / 2) * AHEAD,
          ),
        );
      }
      last = now;
      if (queue.length === 0) at = Math.max(at ?? now, now);
      queue.push(...items);
      by = Math.max(by, now + (flushMs ?? gap));
    },
    due(now): T[] {
      const out: T[] = [];
      while (queue.length > 0 && at !== null && at <= now) {
        out.push(queue.shift() as T);
        at += step();
      }
      if (queue.length === 0 && at !== null) at = Math.max(at, now);
      return out;
    },
    next: () => (queue.length === 0 ? null : at),
    expect(ms): void {
      least = gap = Math.min(pace.spreadMs[1], ms);
    },
    flush(now, withinMs): void {
      flushMs = withinMs;
      by = Math.min(by, now + withinMs);
      if (queue.length > 0) at = Math.min(at ?? now, now);
    },
    get size(): number {
      return queue.length;
    },
  };
}
