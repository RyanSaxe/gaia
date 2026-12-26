// Leaves. Every tree rustles for itself, when the gust that one sees in its crown
// reaches it. A tree that is failing has few leaves left, and they are thin and dry.

import { smooth } from "@gaia/numbers";
import { WIDE } from "../../../builder/earshot.ts";
import { type Gusts, gustAt } from "./gust.ts";
import { type Places, nearIn } from "./places.ts";
import {
  type Carries,
  type Heard,
  type Listener,
  decibels,
  hear,
  loud,
  times,
} from "./space.ts";

/** How far a rustle is heard, in meters, and how many may be heard at once. */
const REACH = 24;
export const RUSTLES = 14;
/** Together they never cover what is behind them: above this level, in dB, the sum is eased back by that share. */
const FULL = -8;
const EASED = 0.55;
/** The same rustle never comes again within so many. */
const LAST = 6;

export interface Rustle {
  readonly slot: number;
  /** The number of the recording. */
  readonly cut: number;
  /** The lowest pitch that is left, in hertz. */
  readonly thin: number;
}
export interface Leaves {
  readonly begins: readonly Rustle[];
  /** How each slot sounds now, or undefined where nothing rustles. */
  readonly slots: readonly (Heard | undefined)[];
}

interface Tree {
  readonly x: number;
  readonly z: number;
  /** In meters. */
  readonly reach: number;
  /** How far it is failing, from 0 to 1. */
  readonly failing: number;
}
interface Rustling {
  readonly tree: Tree;
  readonly until: number;
  readonly dB: number;
}

const carries = ({ reach }: Tree): Carries => ({
  home: Math.max(2, 0.6 * reach),
  falls: 1.35,
  dulls: [0, 14],
  answer: 0.14,
  round: (far) => 0.3 * (1 - smooth(1.5, 5.5, far)),
});

/** Asked a few times a second. `lengths` are the recorded rustles in seconds. */
export class Crowns {
  readonly #trees: Float32Array;
  readonly #near: (x: number, z: number) => number[];
  readonly #gusts: Gusts;
  readonly #lengths: readonly number[];
  readonly #random: () => number;
  /** When each tree near by may rustle again. */
  readonly #next = new Map<number, number>();
  readonly #slots: (Rustling | undefined)[] = Array.from({ length: RUSTLES });
  #last: readonly number[] = [];

  constructor(
    { lists: { trees } }: Pick<Places, "lists">,
    gusts: Gusts,
    lengths: readonly number[],
    random: () => number,
  ) {
    this.#trees = trees;
    this.#near = nearIn(trees, WIDE.trees, REACH);
    this.#gusts = gusts;
    this.#lengths = lengths;
    this.#random = random;
  }

  /** `picture` is the clock that moves the wind, and `now` one that runs while the world is heard. Both are in seconds. */
  at(listener: Listener, picture: number, now: number): Leaves {
    const close = this.#near(listener.x, listener.z);
    for (const n of this.#next.keys()) {
      if (!close.includes(n)) this.#next.delete(n);
    }
    const begins = close.flatMap((n) => this.#rustle(n, picture, now) ?? []);
    const slots = this.#slots.map((slot) => {
      if (slot === undefined || slot.until <= now) return undefined;
      const { tree, dB } = slot;
      return times(hear(listener, tree.x, tree.z, carries(tree)), loud(dB));
    });
    const power = slots.reduce((p, h) => p + (h ? h.level ** 2 : 0), 1e-9);
    const back = loud(-EASED * Math.max(0, decibels(power) - FULL));
    return { begins, slots: slots.map((h) => h && times(h, back)) };
  }

  #between(a: number, b: number): number {
    return a + (b - a) * this.#random();
  }

  #tree(n: number): Tree {
    const from = n * WIDE.trees;
    const at = (k: number): number => this.#trees[from + k] as number;
    return {
      x: at(0),
      z: at(1),
      reach: at(2),
      failing: 1 - smooth(0, 0.7, at(3)),
    };
  }

  /** One of the recordings, but none of the last ones. */
  #cut(): number {
    const many = this.#lengths.length;
    let cut = Math.floor(this.#random() * many);
    while (this.#last.includes(cut)) cut = (cut + 1) % many;
    this.#last = [...this.#last, cut].slice(-Math.min(LAST, many - 1));
    return cut;
  }

  /** Lets a tree rustle if its time has come and the wind is strong enough. */
  #rustle(n: number, picture: number, now: number): Rustle | undefined {
    const due = this.#next.get(n);
    if (due === undefined) {
      this.#next.set(n, now + this.#between(0, 2.5));
      return undefined;
    }
    if (now < due) return undefined;
    const tree = this.#tree(n);
    const { reach, failing } = tree;
    const gust = gustAt(this.#gusts, tree.x, tree.z, picture);
    const slot = this.#slots.findIndex((s) => !s || s.until <= now);
    const willing = (0.15 + 0.95 * gust ** 1.3) * (1 - 0.75 * failing);
    if (slot < 0 || this.#random() > willing) {
      this.#next.set(n, now + this.#between(0.8, 2.6));
      return undefined;
    }
    const cut = this.#cut();
    const long = this.#lengths[cut] as number;
    const large = 20 * Math.log10(reach / 4);
    const dB =
      large - 13 + 15 * gust ** 0.7 + this.#between(-3, 2) - 9 * failing;
    this.#slots[slot] = { tree, until: now + long, dB };
    const rest = long * this.#between(0.7, 1.2) + this.#between(0.3, 2.2);
    this.#next.set(n, now + rest);
    return { slot, cut, thin: 250 + 700 * failing };
  }
}
