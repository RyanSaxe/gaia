// The tune. It is rare, and it always has a reason one can see: the land opens,
// somebody comes to a great place, or the day ends. Then it comes over the hill from
// there, once, and rests for minutes. How many play is how much depends on the place.
// Where care is gone one player is left, and the tune no longer reaches its height.

import { WIDE } from "../../../builder/earshot.ts";
import { type Places, healthAt, numberAt, shareAt } from "./places.ts";
import { type Carries, type Heard, type Listener, hear } from "./space.ts";

export const PARTS = [
  "voices",
  "alone",
  "strings",
  "harp",
  "worn",
  "bell",
] as const;
export type Part = (typeof PARTS)[number];
/** So many players, or the one who is left where care is gone. */
export type Band = "1" | "2" | "3" | "6" | "worn";

export interface Beginning {
  readonly band: Band;
  readonly hasBell: boolean;
}
export interface Tune {
  /** What begins now. */
  readonly begins: Beginning | undefined;
  /** How each part is heard while the tune plays. */
  readonly parts: Readonly<Record<Part, Heard>> | undefined;
}

export interface Mood {
  /** How well the land around is, from 0 to 1, and the hour, from 0 to 24. */
  readonly health: number;
  readonly hour: number;
  /** A clock in seconds that runs while the world is heard. */
  readonly now: number;
}

/** It is quiet for so long at the start of a visit, rests so long between two tunes, and a tune is so long, all in seconds. */
const FIRST = 45;
const REST = 240;
const LONG = 32;
/** A view opens where it is so wide in itself and so much wider than what one has walked through in the last so many meters. */
const VIEW = { least: 0.28, more: 0.12, past: 60 } as const;
/** One looks every so many meters, and the view has to stay for so many looks. What one saw within the last few meters is still the same view. */
const LOOKS = { every: 2, stays: 2, fresh: 6 } as const;
/** A place is great from this weight on, and one has to stay by it for so many seconds. It does not call twice within so many meters. */
const PLACE = { least: 0.45, stays: 5, away: 60 } as const;
const HAS_BELL = { weight: 0.7, health: 0.55 } as const;
/** Below this land is failing. */
const FAILING = 0.45;
const DUSK = 18.8;
/** From how far it comes, in meters, from a place and from an open view. */
const FROM = { place: 45, view: 110 } as const;
/** Nobody moves farther in one moment, in meters. Whoever does was set down there. */
const MOVES = 3;

/** Where each part stands, in radians to the right of the middle. */
const STAND: Readonly<Record<Part, number>> = {
  voices: -0.16,
  alone: 0,
  strings: 0.1,
  harp: 0.34,
  worn: 0,
  bell: 0,
};

/** How many play at a place of this weight and health. */
function playersFor(weight: number, health: number): Band {
  if (health < FAILING) return "worn";
  const many = (weight * 8 - 1.6) * (0.12 + 0.88 * health);
  if (many >= 3.5) return "6";
  if (many >= 2.5) return "3";
  return many >= 1.5 ? "2" : "1";
}

/** What weighs most at a place: the way to it, how great it is, and how well it is. */
interface Great {
  readonly toward: number;
  readonly weight: number;
  readonly health: number;
}

/** Where the tune comes from. */
interface Source {
  readonly x: number;
  readonly z: number;
  readonly toward: number;
  readonly far: number;
  readonly carries: Carries;
}

/** Notices when the land opens before somebody who walks. */
class Outlook {
  readonly #seen: { readonly at: number; readonly open: number }[] = [];
  #looked = -Infinity;
  #held = 0;

  /** `walked` counts meters. Says whether an open view has just come to stay. */
  opens(walked: number, open: number): boolean {
    if (walked - this.#looked < LOOKS.every) return false;
    this.#looked = walked;
    const seen = this.#seen;
    while (seen[0] !== undefined && seen[0].at < walked - VIEW.past) {
      seen.shift();
    }
    const old = seen
      .filter(({ at }) => at < walked - LOOKS.fresh)
      .map((look) => look.open)
      .toSorted((a, b) => a - b);
    const usual = old[Math.floor(old.length * 0.8)] ?? 1;
    seen.push({ at: walked, open });
    const isOpen = open >= VIEW.least && open >= usual + VIEW.more;
    this.#held = isOpen ? this.#held + 1 : 0;
    return this.#held >= LOOKS.stays;
  }
}

export class Tunes {
  readonly #places: Places;
  readonly #outlook = new Outlook();
  #start: number | undefined;
  #asked: number | undefined;
  #last = -Infinity;
  #walked = 0;
  /** For how many seconds somebody has been near a great place. */
  #near = 0;
  #before: Listener | undefined;
  #hour: number | undefined;
  /** Where one stood when a place last called. */
  #called: Listener | undefined;
  #from: Source | undefined;

  constructor(places: Places) {
    this.#places = places;
  }

  at(listener: Listener, mood: Mood): Tune {
    const { now } = mood;
    const begins = this.#reason(listener, mood);
    const from = this.#from;
    if (from === undefined || !(begins || now - this.#last < LONG)) {
      return { begins, parts: undefined };
    }
    const partOf = (part: Part): Heard => {
      const way = from.toward + STAND[part];
      return hear(
        listener,
        from.x + Math.sin(way) * from.far,
        from.z - Math.cos(way) * from.far,
        from.carries,
      );
    };
    return {
      begins,
      parts: Object.fromEntries(
        PARTS.map((part) => [part, partOf(part)]),
      ) as Record<Part, Heard>,
    };
  }

  /** Takes notice of a moment, and lets the tune begin if there is a reason for it. */
  #reason(listener: Listener, mood: Mood): Beginning | undefined {
    const { x, z } = listener;
    const { hour, now } = mood;
    const { open, weight } = this.#places;
    this.#start ??= now;
    if (this.#before !== undefined) {
      const moved = Math.hypot(x - this.#before.x, z - this.#before.z);
      this.#walked += Math.min(MOVES, moved);
    }
    this.#before = listener;
    const opens = this.#outlook.opens(
      this.#walked,
      shareAt(this.#places, open, x, z),
    );
    const isGreat = shareAt(this.#places, weight, x, z) >= PLACE.least;
    this.#near = isGreat ? this.#near + now - (this.#asked ?? now) : 0;
    this.#asked = now;
    const isDusk = this.#isDusk(hour);
    if (now - this.#start < FIRST || now - this.#last < REST) return undefined;
    if (this.#calls(listener)) return this.#fromPlace(listener, now);
    return opens || isDusk ? this.#fromView(listener, mood, isDusk) : undefined;
  }

  /** Whether the day has just ended. */
  #isDusk(hour: number): boolean {
    const before = this.#hour;
    this.#hour = hour;
    if (before === undefined) return false;
    return before < DUSK && hour >= DUSK && hour - before < 1;
  }

  /** Whether a great place calls that has not just called. */
  #calls({ x, z }: Listener): boolean {
    if (this.#near < PLACE.stays) return false;
    const called = this.#called;
    if (called === undefined) return true;
    return Math.hypot(called.x - x, called.z - z) >= PLACE.away;
  }

  #begin(at: Listener, toward: number, far: number, now: number): void {
    this.#last = now;
    const carries: Carries = {
      home: far,
      falls: 0.8,
      dulls: [25, 190],
      answer: 0.45,
    };
    this.#from = { x: at.x, z: at.z, toward, far, carries };
  }

  #fromPlace(listener: Listener, now: number): Beginning {
    const { toward, weight, health } = this.#greatest(listener);
    this.#called = listener;
    this.#begin(listener, toward, FROM.place, now);
    return {
      band: playersFor(weight, health),
      hasBell: weight > HAS_BELL.weight && health > HAS_BELL.health,
    };
  }

  #fromView(
    listener: Listener,
    { health, now }: Mood,
    isDusk: boolean,
  ): Beginning {
    const { x, z } = listener;
    const steps = numberAt(this.#places, this.#places.toward, x, z);
    this.#begin(listener, (steps / 256) * 2 * Math.PI, FROM.view, now);
    const healthy = isDusk ? "3" : "6";
    return { band: health < FAILING ? "worn" : healthy, hasBell: false };
  }

  #greatest({ x, z }: Listener): Great {
    const { houses } = this.#places.lists;
    let most = 0;
    let best: Great = { toward: 0, weight: 0, health: 1 };
    for (let k = 0; k < houses.length; k += WIDE.houses) {
      const hx = houses[k] as number;
      const hz = houses[k + 1] as number;
      const weight = houses[k + 2] as number;
      const felt = weight / Math.max(8, Math.hypot(hx - x, hz - z));
      if (felt <= most) continue;
      most = felt;
      best = {
        toward: Math.atan2(hx - x, z - hz),
        weight,
        health: healthAt(this.#places, hx, hz),
      };
    }
    return best;
  }
}
