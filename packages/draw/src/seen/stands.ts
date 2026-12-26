// The stands of a picture, one group after another, as they go to the chip.

import { PER_STAND } from "../view/stand.ts";
import type { Groups } from "./groups.ts";

export class Stands {
  /** It may be longer than what was laid. */
  numbers = new Float32Array(1024 * PER_STAND);
  count = 0;

  /** Starts anew with some groups. `from` has the stand of each thing by its number. */
  lay(all: readonly Groups[], from: Float32Array): void {
    this.count = 0;
    for (const { list } of all) {
      for (const group of list) {
        group.first = this.count;
        this.#makeRoom(this.count + group.count);
        for (let i = 0; i < group.count; i++) {
          this.#copy(from, group.things[i] as number);
        }
      }
    }
  }

  #copy(from: Float32Array, thing: number): void {
    const [to, first] = [this.count++ * PER_STAND, thing * PER_STAND];
    for (let k = 0; k < PER_STAND; k++) {
      this.numbers[to + k] = from[first + k] as number;
    }
  }

  #makeRoom(count: number): void {
    const had = this.numbers;
    const needed = count * PER_STAND;
    if (needed <= had.length) return;
    this.numbers = new Float32Array(Math.max(had.length * 2, needed));
    this.numbers.set(had);
  }
}
