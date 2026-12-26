// Puts the lists that are to be drawn together into few draws. Lists go together when
// they have about as many blocks, and what a list lacks folds to nothing.

import type { Quads } from "./lists.ts";

/** What all of one draw have in common. */
export interface Alike {
  readonly quads: Quads;
  readonly page: number;
  /** How its paper looks, by number. */
  readonly style: number;
  /** Whether some of it may be growing pale. */
  readonly isFading: boolean;
}

/** Lists of about as many blocks. */
export interface Batch extends Alike {
  /** The blocks that each is drawn with. */
  readonly blocks: number;
  readonly key: number;
  count: number;
  /** The batch it is drawn with, itself or a larger one. */
  into: Batch;
  /** Its place among all instances, once they are laid. */
  first: number;
  /** The next instance goes there. */
  next: number;
}

/** A draw costs about as much as this many corners. */
const CALL = 1500;

/** Rounded up to an eighth of a power of two. */
export function roundedUp(count: number): number {
  const eighth = 2 ** Math.ceil(Math.log2(count)) / 8;
  return eighth > 2 ? Math.ceil(count / eighth) * eighth : eighth * 8;
}

/** The batches of all lists. They stay from picture to picture, so a list has to ask for its own only once. */
export class Batches {
  readonly #all = new Map<number, Batch>();
  /** Those of this picture. */
  readonly #used: Batch[] = [];

  clear(): void {
    for (const batch of this.#used) batch.count = 0;
    this.#used.length = 0;
  }

  /** The batch that a list of so many blocks goes to. */
  of(count: number, alike: Alike): Batch {
    const { quads, page, style, isFading } = alike;
    const blocks = roundedUp(count);
    const place = blocks * quads * 1024 + page * 32 + style;
    const key = (place * 32 + quads) * 2 + Number(isFading);
    const had = this.#all.get(key);
    if (had) return had;
    const made = { ...alike, blocks, key, count: 0, first: 0, next: 0 };
    const batch = made as Batch;
    batch.into = batch;
    this.#all.set(key, batch);
    return batch;
  }

  /** Puts one more list into this picture. */
  add(batch: Batch): void {
    if (batch.count++ > 0) return;
    batch.into = batch;
    this.#used.push(batch);
  }

  /** The draws in their order: what is solid comes first, because it hides what is behind it at no cost, and then the largest. A batch goes with a larger one where its idle corners cost less than a draw. */
  laid(): readonly Batch[] {
    const sizeOf = ({ blocks, quads }: Batch): number => blocks * quads;
    const sorted = this.#used.toSorted(
      (a, b) =>
        Number(a.isFading) - Number(b.isFading) ||
        sizeOf(b) - sizeOf(a) ||
        b.key - a.key,
    );
    const draws: Batch[] = [];
    for (const batch of sorted) {
      const { quads, page, style, isFading } = batch;
      const larger = draws.findLast(
        (other) =>
          other.isFading === isFading &&
          other.quads === quads &&
          other.page === page &&
          other.style === style,
      );
      const idle = larger
        ? (sizeOf(larger) - sizeOf(batch)) * 6 * batch.count
        : CALL;
      if (larger && idle < CALL) {
        batch.into = larger;
        larger.count += batch.count;
      } else draws.push(batch);
    }
    let first = 0;
    for (const draw of draws) {
      draw.first = draw.next = first;
      first += draw.count;
    }
    return draws;
  }
}
