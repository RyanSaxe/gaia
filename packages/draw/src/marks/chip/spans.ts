// Which places of a long row are free. Whoever takes some gets the first stretch that
// is long enough, and what is given back joins its neighbors.

interface Span {
  readonly at: number;
  readonly count: number;
}

export class Spans {
  #free: Span[];
  #size: number;

  constructor(size: number) {
    this.#size = size;
    this.#free = [{ at: 0, count: size }];
  }

  get size(): number {
    return this.#size;
  }

  get left(): number {
    return this.#free.reduce((sum, { count }) => sum + count, 0);
  }

  /** Where so many lie one after another, or nothing if there is no such stretch. */
  take(count: number): number | undefined {
    const k = this.#free.findIndex((span) => span.count >= count);
    const span = this.#free[k];
    if (span === undefined) return undefined;
    const { at } = span;
    const rest = { at: at + count, count: span.count - count };
    this.#free.splice(k, 1, ...(rest.count > 0 ? [rest] : []));
    return at;
  }

  give(at: number, count: number): void {
    if (count === 0) return;
    const spans = [...this.#free, { at, count }].toSorted(
      (a, b) => a.at - b.at,
    );
    const joined: Span[] = [];
    for (const span of spans) {
      const last = joined.at(-1);
      if (last && last.at + last.count === span.at) {
        joined[joined.length - 1] = {
          at: last.at,
          count: last.count + span.count,
        };
      } else {
        joined.push(span);
      }
    }
    this.#free = joined;
  }

  /** Adds so many places at the end. */
  widen(by: number): void {
    const at = this.#size;
    this.#size += by;
    this.give(at, by);
  }
}
