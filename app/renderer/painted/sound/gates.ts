// Garden gates. Where nobody looks after the land a gate hangs loose, and a gust that
// reaches it makes it creak.

import { WIDE } from "../../../builder/earshot.ts";
import { type Gusts, gustAt } from "./gust.ts";
import { type Places, healthAt, nearIn } from "./places.ts";
import {
  type Carries,
  type Heard,
  type Listener,
  hear,
  loud,
  times,
} from "./space.ts";

/** How far a gate is heard, in meters. */
const REACH = 38;
/** A gate hangs loose where the land is kept no better than this, and it takes a gust as strong as that. */
const KEPT = 0.45;
const STIRS = 0.35;
/** How long it then hangs still, in seconds. */
const RESTS = { least: 9, most: 22 } as const;
const CARRIES: Carries = {
  home: 4,
  falls: 0.6,
  dulls: [8, 60],
  answer: 0.25,
};
const LEVEL = loud(-5);

export interface Creak {
  /** The number of the recording that begins now. */
  readonly begins: number | undefined;
  readonly slot: Heard | undefined;
}

export const STILL: Creak = { begins: undefined, slot: undefined };

/** One gate is heard at a time. `lengths` are the recorded creaks in seconds. */
export class Gates {
  readonly #places: Places;
  readonly #near: (x: number, z: number) => number[];
  readonly #gusts: Gusts;
  readonly #lengths: readonly number[];
  readonly #random: () => number;
  /** Until when each gate hangs still. */
  readonly #rests = new Map<number, number>();
  #open: { readonly gate: number; readonly until: number } | undefined;
  #last = -1;

  constructor(
    places: Places,
    gusts: Gusts,
    lengths: readonly number[],
    random: () => number,
  ) {
    this.#places = places;
    this.#near = nearIn(places.lists.gates, WIDE.gates, REACH);
    this.#gusts = gusts;
    this.#lengths = lengths;
    this.#random = random;
  }

  #at(gate: number): readonly [x: number, z: number] {
    const { gates } = this.#places.lists;
    const from = gate * WIDE.gates;
    return [gates[from] as number, gates[from + 1] as number];
  }

  #stirs(gate: number, picture: number, now: number): boolean {
    if ((this.#rests.get(gate) ?? 0) > now) return false;
    const [x, z] = this.#at(gate);
    if (healthAt(this.#places, x, z) > KEPT) return false;
    return gustAt(this.#gusts, x, z, picture) >= STIRS;
  }

  #creak(gate: number, now: number): number {
    const many = this.#lengths.length;
    const any = Math.floor(this.#random() * many);
    const cut = any === this.#last ? (any + 1) % many : any;
    this.#last = cut;
    const until = now + (this.#lengths[cut] as number);
    this.#open = { gate, until };
    const { least, most } = RESTS;
    const rest = least + (most - least) * this.#random();
    this.#rests.set(gate, until + rest);
    return cut;
  }

  /** `picture` is the clock that moves the wind, and `now` one that runs while the world is heard. */
  at(listener: Listener, picture: number, now: number): Creak {
    let begins: number | undefined;
    if (this.#open !== undefined && this.#open.until <= now) {
      this.#open = undefined;
    }
    if (this.#open === undefined) {
      const near = this.#near(listener.x, listener.z);
      const loose = near.find((gate) => this.#stirs(gate, picture, now));
      if (loose !== undefined) begins = this.#creak(loose, now);
    }
    if (this.#open === undefined) return { begins, slot: undefined };
    const heard = hear(listener, ...this.#at(this.#open.gate), CARRIES);
    return { begins, slot: times(heard, LEVEL) };
  }
}
