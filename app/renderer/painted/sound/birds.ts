// Birds. Each lives in a tree of its own and has songs of its own, so a wood sounds the
// same when one comes back to it. They sing where the land is well, one after another,
// and a neighbor answers. Where care is gone nobody sings, and close to a person nobody
// begins to.

import { lerp, smooth, totalOf } from "@gaia/numbers";
import { WIDE } from "../../../builder/earshot.ts";
import { type Places, healthAt, nearIn } from "./places.ts";
import {
  type Carries,
  type Heard,
  type Listener,
  hear,
  loud,
  times,
} from "./space.ts";

/** From how near to how far a song is heard, in meters. */
const SHY = 9;
const REACH = 65;
/** About so many songs a minute where all is well, answers not counted, and how many may be heard at once. */
const SONGS = 11;
export const SINGERS = 3;
const CARRIES: Carries = {
  home: 7,
  falls: 0.6,
  dulls: [15, 130],
  answer: 0.3,
};
/** One tree in so many has a bird, if its crown is large enough, in meters. */
const LIVED_IN = 0.3;
const CROWN = 1.5;
/** How many songs a bird knows. */
const KNOWS = 3;
/** A bird that nobody answers sings again after a rest, in seconds. */
const RESTS = { least: 25, most: 70 } as const;
/** Below this willingness nobody sings, and one asks again after so many seconds. */
const SILENT = 0.02;
const ASKS = 5;

export type Choir = "day" | "dusk";
export interface Song {
  readonly slot: number;
  readonly choir: Choir;
  /** The number of the recording. */
  readonly cut: number;
}
export interface Singing {
  readonly begins: readonly Song[];
  readonly slots: readonly (Heard | undefined)[];
}

/** How willingly each choir sings at an hour from 0 to 24: the many by day, a single voice at dawn and dusk, and nobody at night. */
export function willing(hour: number): Readonly<Record<Choir, number>> {
  const dawn = smooth(4, 5, hour) * smooth(7, 6, hour);
  const dusk = smooth(17, 18, hour) * smooth(21, 20, hour);
  return {
    day: smooth(5.5, 7, hour) * smooth(18.5, 17, hour),
    dusk: 0.45 * Math.max(dawn, dusk),
  };
}

/** The same number from 0 to 1 for the same tree, always. */
function ownOf(tree: number, salt: number): number {
  let h = Math.imul(tree + 1, 374761393) + Math.imul(salt, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

interface Bird {
  readonly tree: number;
  readonly x: number;
  readonly z: number;
  /** How gladly it sings, from 0 to 1: as gladly as the land around its tree is well. */
  readonly glad: number;
}

function birdsOf(places: Places): Bird[] {
  const { trees } = places.lists;
  const birds: Bird[] = [];
  for (let tree = 0; tree * WIDE.trees < trees.length; tree++) {
    const [x, z, reach] = trees.subarray(tree * WIDE.trees) as unknown as [
      number,
      number,
      number,
    ];
    if (reach <= CROWN || ownOf(tree, 1) >= LIVED_IN) continue;
    const glad = smooth(0.35, 0.9, healthAt(places, x, z));
    birds.push({ tree, x, z, glad });
  }
  return birds;
}

interface Voice {
  readonly bird: Bird;
  readonly until: number;
}

/** Whoever sang last. */
interface Singer {
  readonly bird: Bird;
  /** How many songs it has sung in a row. */
  readonly times: number;
  /** When it begins again if nobody has answered. */
  readonly again: number;
}

/** `lengths` are the recorded songs in seconds. */
export class Birds {
  readonly #birds: readonly Bird[];
  readonly #near: (x: number, z: number) => number[];
  readonly #lengths: Readonly<Record<Choir, readonly number[]>>;
  readonly #random: () => number;
  readonly #slots: (Voice | undefined)[] = Array.from({ length: SINGERS });
  /** When the next song is due. */
  #due: number | undefined;
  #last: Singer | undefined;
  #cut = -1;

  constructor(
    places: Places,
    lengths: Readonly<Record<Choir, readonly number[]>>,
    random: () => number,
  ) {
    this.#birds = birdsOf(places);
    const spots = Float32Array.from(this.#birds.flatMap(({ x, z }) => [x, z]));
    this.#near = nearIn(spots, 2, REACH);
    this.#lengths = lengths;
    this.#random = random;
  }

  at(listener: Listener, hour: number, now: number): Singing {
    this.#due ??= now + 1 + 3 * this.#random();
    const song = now >= this.#due ? this.#sing(listener, hour, now) : undefined;
    return {
      begins: song === undefined ? [] : [song],
      slots: this.#slots.map((voice) => {
        if (voice === undefined || voice.until <= now) return undefined;
        const { tree, x, z } = voice.bird;
        const level = loud(-6 + 6 * (ownOf(tree, 5) - 0.5));
        return times(hear(listener, x, z, CARRIES), level);
      }),
    };
  }

  #isSinging(bird: Bird, now: number): boolean {
    return this.#slots.some((s) => s && s.until > now && s.bird === bird);
  }

  /** Whoever sang last goes on, or another one answers, the gladder ones more often. Gives how many songs in a row it is then. */
  #singer(
    all: readonly Bird[],
    now: number,
  ): Omit<Singer, "again"> | undefined {
    const last = this.#last;
    const isThere = last !== undefined && all.includes(last.bird);
    if (isThere && last.times < KNOWS && this.#random() < 0.45) {
      return { bird: last.bird, times: last.times + 1 };
    }
    const others = all.filter((bird) => bird !== last?.bird);
    let left = this.#random() * totalOf(others.map(({ glad }) => glad));
    const other = others.find(({ glad }) => (left -= glad) < 0);
    if (other !== undefined) return { bird: other, times: 1 };
    return isThere && now >= last.again
      ? { bird: last.bird, times: 1 }
      : undefined;
  }

  /** One of the songs a bird knows, but not the one that was just heard. */
  #song({ tree }: Bird, many: number): number {
    const songs = Array.from({ length: KNOWS }, (_, k) =>
      Math.floor(ownOf(tree, 7 + k) * many),
    );
    const any = songs[Math.floor(this.#random() * KNOWS)] as number;
    if (any !== this.#cut) return any;
    return songs.find((song) => song !== this.#cut) ?? any;
  }

  #sing({ x, z }: Listener, hour: number, now: number): Song | undefined {
    const random = this.#random;
    const wills = willing(hour);
    const choir = wills.day >= wills.dusk ? "day" : "dusk";
    const all = this.#near(x, z)
      .map((n) => this.#birds[n] as Bird)
      .filter((bird) => Math.hypot(bird.x - x, bird.z - z) > SHY)
      .filter((bird) => !this.#isSinging(bird, now));
    const land = totalOf(all.map(({ glad }) => glad)) / Math.max(1, all.length);
    const rate = wills[choir] * land;
    if (rate <= SILENT) {
      this.#due = now + ASKS;
      return undefined;
    }
    // Songs come at random, as many as the land around is well.
    const wait = 0.35 - 0.65 * Math.log(1 - 0.98 * random());
    this.#due = now + (60 / (SONGS * rate)) * wait;
    const slot = this.#slots.findIndex((s) => !s || s.until <= now);
    const singer = this.#singer(all, now);
    if (slot < 0 || singer === undefined) return undefined;
    const { bird } = singer;
    const lengths = this.#lengths[choir];
    const cut = this.#song(bird, lengths.length);
    this.#cut = cut;
    const until = now + (lengths[cut] as number);
    this.#slots[slot] = { bird, until };
    const rest = lerp(RESTS.least, RESTS.most, ownOf(bird.tree, 11 + cut));
    this.#last = { ...singer, again: until + rest };
    if (random() < 0.4 * land) {
      this.#due = Math.min(this.#due, until + 0.6 + 1.6 * random());
    }
    return { slot, choir, cut };
  }
}
