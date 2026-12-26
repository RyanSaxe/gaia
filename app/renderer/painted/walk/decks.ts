// The bridges of a land, for whoever walks. They walk on the boards, and the water under
// them is none of theirs.

import { type Deck, onDeck } from "@gaia/land";
import { type Files, boxAbout, drawerIn, filed } from "@gaia/plan";

/** Meters across the squares in which decks are looked up. */
const SQUARE = 8;

export class Decks {
  readonly #decks: readonly Deck[];
  readonly #near: Files;

  constructor(decks: readonly Deck[]) {
    this.#decks = decks;
    this.#near = filed(
      SQUARE,
      decks.map(({ x, z, reach, wide }) =>
        boxAbout(x, z, Math.hypot(reach, wide)),
      ),
    );
  }

  /** The top of the deck at a place, or nothing where there is none. It is asked too often to make anything. */
  topAt(x: number, z: number): number | undefined {
    const { starts, things } = this.#near;
    const drawer = drawerIn(
      this.#near,
      Math.floor(x / SQUARE),
      Math.floor(z / SQUARE),
    );
    const to = starts[drawer + 1] as number;
    for (let k = starts[drawer] as number; k < to; k++) {
      const top = onDeck(this.#decks[things[k] as number] as Deck, x, z);
      if (top !== undefined) return top;
    }
    return undefined;
  }
}
