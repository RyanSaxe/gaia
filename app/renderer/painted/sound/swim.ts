// A person and still water: the small waves at a shore, and the strokes of a swimmer,
// who is heard in the very moment in which the picture draws a ring round their hand.

import { type Gusts, gustAt } from "./gust.ts";
import { type Walks, isNext, paceOf } from "./moment.ts";
import { type Places, nearIn } from "./places.ts";
import {
  type Carries,
  type Heard,
  type Listener,
  hear,
  loud,
  times,
} from "./space.ts";

/** Pieces of the recordings of water: a small wave, and strokes. */
export type Splash = "wave" | "calm" | "fast";
/** How long a piece is, and for a stroke the moment at which it is loudest, both in seconds. */
export interface SplashCut {
  readonly long: number;
  readonly peak?: number;
}
export type SplashCuts = Readonly<Record<Splash, readonly SplashCut[]>>;

export interface Dip {
  readonly slot: number;
  readonly of: Splash;
  /** The number of the recording. */
  readonly cut: number;
  /** Seconds until it begins. */
  readonly wait: number;
}
export interface Swimming {
  readonly begins: readonly Dip[];
  readonly slots: readonly (Heard | undefined)[];
  /** How loud the water slides along a swimmer. */
  readonly glide: number;
}

/** What the ear is told of whoever is in the water. */
export interface Swimmer {
  readonly was: Walks;
  readonly now: Walks;
  readonly listener: Listener;
  /** The clock that moves the wind, and one that runs while the world is heard, both in seconds. */
  readonly picture: number;
  readonly clock: number;
  /** How hard they have just fallen in, from 0 to 1. */
  readonly fell: number;
}

const SHORE: Carries = {
  home: 3,
  falls: 0.9,
  dulls: [8, 60],
  answer: 0.1,
  round: () => 0.25,
};
/** How far a small wave is heard, in meters. */
const REACH = 45;
/** So many waves and so many splashes of one's own may be heard at once. */
const WAVES = 3;
const OWN = 3;
export const DIPS = WAVES + OWN;
/** The body is fastest this long after its hand goes in, in seconds, and the stroke is loudest then. */
const DRIVES = { calm: 0.27, fast: 0.24 } as const;
/** Strokes that follow each other more quickly than this, in seconds, are those of a fast swimmer. */
const QUICK = 1.7;
/** The part of a stroke after which the hand goes in, and the seconds after which somebody who only floats stirs the water. The rings of the picture come by the same. */
const DIPS_IN = 0.12;
const BOBS = 3.1;
/** Below this somebody in the water rests. */
const RESTS = 0.05;
const LAST = 6;

interface Slot {
  readonly until: number;
  readonly dB: number;
  /** Where a wave breaks. What has no place is one's own. */
  readonly at?: readonly [x: number, z: number];
  readonly side: number;
}
type How = Omit<Slot, "until">;

const handsOf = ({ strokes }: Walks): number => strokes + 1 - DIPS_IN;
const hasStroked = (was: Walks, now: Walks): boolean =>
  now.floats > 0.5 && now.swims > RESTS && isNext(handsOf(was), handsOf(now));
const hasStirred = (was: Walks, now: Walks): boolean =>
  now.floats > 0.5 &&
  now.swims <= RESTS &&
  isNext(was.time / BOBS, now.time / BOBS);

/** Asked every frame, because a stroke has to be on time. */
export class Splashes {
  readonly #shores: Float32Array;
  readonly #near: (x: number, z: number) => number[];
  readonly #gusts: Gusts;
  readonly #cuts: SplashCuts;
  readonly #random: () => number;
  readonly #slots: (Slot | undefined)[] = Array.from({ length: DIPS });
  readonly #last = new Map<Splash, readonly number[]>();
  /** When the next wave breaks. */
  #due = 0;
  #hand = 0;
  #breath = 0;
  /** When the last stroke was. */
  #before = -Infinity;

  constructor(
    { lists: { shores } }: Pick<Places, "lists">,
    gusts: Gusts,
    cuts: SplashCuts,
    random: () => number,
  ) {
    this.#shores = shores;
    this.#near = nearIn(shores, 2, REACH);
    this.#gusts = gusts;
    this.#cuts = cuts;
    this.#random = random;
  }

  at(swimmer: Swimmer): Swimming {
    const { now, listener, clock } = swimmer;
    const begins = [this.#own(swimmer), this.#wave(swimmer)].filter(
      (dip) => dip !== undefined,
    );
    const slide = 40 * Math.log10(Math.max(0.3, paceOf(now)) / 2) - 10.5;
    return {
      begins,
      glide: now.floats > 0.5 ? loud(Math.min(0, slide)) : 0,
      slots: this.#slots.map((slot) => {
        if (slot === undefined || slot.until <= clock) return undefined;
        const { at, side, dB } = slot;
        const own = { level: 1, answer: 0.05, side, top: 9000 };
        return times(at ? hear(listener, ...at, SHORE) : own, loud(dB));
      }),
    };
  }

  /** One of the recordings, but none of the last ones, unless none of its kind is there. */
  #pick(of: Splash): number | undefined {
    const cuts = this.#cuts[of];
    const last = this.#last.get(of) ?? [];
    const free = [...cuts.keys()].filter((k) => !last.includes(k));
    if (free.length === 0) return undefined;
    const cut = free[Math.floor(this.#random() * free.length)] as number;
    this.#last.set(of, [...last, cut].slice(-Math.min(LAST, cuts.length >> 1)));
    return cut;
  }

  #put(slot: number, dip: Omit<Dip, "slot">, how: How, clock: number): Dip {
    const { long } = this.#cuts[dip.of][dip.cut] as SplashCut;
    this.#slots[slot] = { ...how, until: clock + dip.wait + long };
    return { slot, ...dip };
  }

  #ownSlot(): number {
    this.#hand = (this.#hand + 1) % OWN;
    return WAVES + this.#hand;
  }

  /** What one does to the water: falling in, a stroke, or a breath of somebody who rests in it. */
  #own({ was, now, clock, fell }: Swimmer): Dip | undefined {
    if (fell > 0) {
      const cut = this.#pick("fast");
      if (cut === undefined) return undefined;
      const how = { dB: 2 + 6 * fell, side: 0 };
      return this.#put(
        this.#ownSlot(),
        { of: "fast", cut, wait: 0 },
        how,
        clock,
      );
    }
    if (hasStroked(was, now)) return this.#stroke(now, clock);
    return hasStirred(was, now) ? this.#stir(clock) : undefined;
  }

  #stroke(now: Walks, clock: number): Dip | undefined {
    const of = clock - this.#before < QUICK ? "fast" : "calm";
    this.#before = clock;
    const cut = this.#pick(of);
    if (cut === undefined) return undefined;
    const { peak = 0 } = this.#cuts[of][cut] as SplashCut;
    const wait = Math.max(0, DRIVES[of] - peak);
    const how = {
      dB: (of === "fast" ? 1 : -3) + 3 * (this.#random() - 0.5),
      side: Math.floor(handsOf(now)) % 2 === 0 ? -0.25 : 0.25,
    };
    return this.#put(this.#ownSlot(), { of, cut, wait }, how, clock);
  }

  #stir(clock: number): Dip | undefined {
    this.#breath = -this.#breath || 0.3;
    const cut = this.#pick("wave");
    if (cut === undefined) return undefined;
    const how = { dB: -9, side: this.#breath };
    return this.#put(this.#ownSlot(), { of: "wave", cut, wait: 0 }, how, clock);
  }

  /** A small wave that breaks somewhere along the shore, the louder the stronger the wind is there. */
  #wave({ listener, picture, clock }: Swimmer): Dip | undefined {
    if (clock < this.#due) return undefined;
    const random = this.#random;
    this.#due = clock + 1.7 + 2.5 * random();
    const close = this.#near(listener.x, listener.z);
    const slot = this.#slots
      .slice(0, WAVES)
      .findIndex((s) => !s || s.until <= clock);
    if (close.length === 0 || slot < 0) return undefined;
    const n = close[Math.floor(random() * close.length)] as number;
    const at = [
      this.#shores[2 * n] as number,
      this.#shores[2 * n + 1] as number,
    ] as const;
    const cut = this.#pick("wave");
    if (cut === undefined) return undefined;
    const gust = gustAt(this.#gusts, ...at, picture);
    const how = { dB: -1 + 6 * random() + 5 * gust, side: 0, at };
    return this.#put(slot, { of: "wave", cut, wait: 0 }, how, clock);
  }
}
