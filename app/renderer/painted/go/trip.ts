// A trip to a place or to a thing, from a click until one stands there. The way is
// searched a little at a time while one goes. It only wishes: body and head are the
// person's own, and whoever looks round on the way keeps their head.

import { clamp } from "@gaia/numbers";
import type { Flat } from "../walk/ground.ts";
import type { Wish } from "../walk/pace.ts";
import type { Walker } from "../walk/walker.ts";
import type { Bit } from "./chart.ts";
import {
  type Going,
  type Lead,
  PACES,
  along,
  bearing,
  gap,
  headToward,
  onTheWay,
  runsOut,
  speedOf,
  wrap,
} from "./follow.ts";
import { type Surroundings, placeToSee, standsBefore } from "./front.ts";
import type { Target } from "./pick.ts";
import { type Way, seekWay } from "./way.ts";

/** Milliseconds of a picture for the search. */
const SEARCH = 2.5;
/** Seconds that a search may take before one waits for it. Nobody runs on into land that no way was found through. */
const WAITS = 0.3;
/** How often one tries another way after getting stuck. */
const TRIES = 3;
/** How near to a spot is near enough, and to the place before a thing, in meters. */
const WITHIN = { spot: 0.45, thing: 0.8 } as const;
/** Meters to go from which on one looks at what one came for. */
const LOOKS_FROM = 9;
/** The same for whoever has looked round on the way, once they have left the view alone for so many seconds. */
const AGAIN = { from: 6, after: 0.9 } as const;
/** Pixels by which the view is dragged before that counts as looking round. An unsteady click stays below it. */
const LOOKS_ROUND = 12;
/** How far up and down one looks at a thing. */
const PITCH = [-0.35, 0.15] as const;
const RUNS = 6.5;

/** The one who goes. */
export interface Traveller {
  readonly walker: Walker;
  readonly yaw: number;
  readonly isDragging: boolean;
  turnBy(angle: number): void;
  /** Looks up or down to an angle within a second or two. */
  nodTo(pitch: number, dt: number): void;
}

/** What one looks at in the end. */
interface Face extends Flat {
  readonly y: number;
}

export class Trip {
  readonly #who: Traveller;
  readonly #land: Surroundings;
  readonly #clock: () => number;
  readonly #within: number;
  readonly #face: Face | undefined;
  readonly #shut: Flat[] = [];
  #to: Flat;
  #seek: Bit<Way> | undefined;
  /** Seconds that the search has taken by now. */
  #sought = 0;
  #on: Going | undefined;
  /** How fast the head turns, and how far it has yet to turn. */
  #turning = 0;
  #off = 0;
  /** Seconds since the view was last dragged, for whoever has looked round. */
  #left: number | undefined;
  #tries = 0;
  #isHurried = false;
  #isOver = false;

  /** `was` is the trip that this one takes over from: pace and course go on. */
  constructor(
    who: Traveller,
    to: Flat | Target,
    {
      land,
      clock,
      was,
    }: {
      readonly land: Surroundings;
      readonly clock: () => number;
      readonly was?: Trip;
    },
  ) {
    const target = "kind" in to ? to : undefined;
    this.#who = who;
    this.#land = land;
    this.#clock = clock;
    this.#to = { x: to.x, z: to.z };
    this.#within = target ? WITHIN.thing : WITHIN.spot;
    this.#face = target && {
      ...this.#to,
      y:
        land.floor(to.x, to.z) +
        Math.min(3, target.height * target.scale * 0.4),
    };
    if (was) [this.#on, this.#turning] = [was.#on, was.#turning];
    this.#seek = this.#begin(target);
  }

  get isOver(): boolean {
    return this.#isOver;
  }

  *#begin(target: Target | undefined): Bit<Way> {
    const { walker } = this.#who;
    if (target) {
      this.#to = yield* placeToSee(target, walker, this.#land);
      // Whoever stands before it already stays and only turns to it.
      const isBefore =
        gap(this.#to, this.#who.walker) < standsBefore(target) / 3 + 1;
      if (speedOf(this.#who.walker) < 1 && isBefore) {
        const points = [this.#who.walker];
        return { points, isReached: true, climbs: [], tight: [] };
      }
    }
    // Whoever is on the way goes on from where they will be in a moment.
    const speed = speedOf(this.#who.walker);
    const before = speed > 1 && this.#on ? runsOut(this.#on, speed) : [];
    const from = before.at(-1) ?? this.#who.walker;
    return yield* seekWay(this.#land.chart, from, this.#to, {
      within: this.#within,
      before: before.slice(0, -1),
    });
  }

  /** One wants to be there sooner. */
  hurry(): void {
    this.#isHurried = true;
    if (this.#on && !this.#seek) this.#on = { ...this.#on, cruise: PACES.long };
  }

  /** The view is dragged, by now so many pixels from where somebody took hold of it. */
  pull(pixels: number): void {
    if (pixels > LOOKS_ROUND) this.#left = 0;
  }

  /** One moment on the way: what the body wishes for, or nothing while the way isn't known or one is there. */
  lead(dt: number): Wish | undefined {
    if (this.#left !== undefined) this.#left += dt;
    this.#search(dt);
    const lead = this.#goOn(dt);
    const isFree = this.#look(lead, dt);
    if (!lead) return undefined;
    if (!this.#seek) {
      if (lead.isStuck) {
        this.#tryAgain(lead);
        return undefined;
      }
      if (lead.isAstray) this.#findBack(lead);
      else if (lead.isThere) {
        this.#arrive(isFree);
        return undefined;
      }
    }
    const { yaw, pace, climbs } = lead;
    const ahead = pace > 0.05 ? 1 : 0;
    return { yaw, ahead, aside: 0, run: pace > RUNS, pace, climbs };
  }

  #goOn(dt: number): Lead | undefined {
    if (!this.#on) return undefined;
    const faces = this.#left === undefined ? this.#off : 0;
    const lead = along(this.#on, this.#who.walker, dt, faces);
    this.#on = lead.on;
    return lead;
  }

  /** The trip ends when the head has come to rest too, unless it is somebody's own. */
  #arrive(isFree: boolean): void {
    const isStill = Math.abs(this.#off) + Math.abs(this.#turning) < 0.01;
    this.#isOver = !isFree || isStill;
  }

  #search(dt: number): void {
    const until = this.#clock() + SEARCH;
    while (this.#seek) {
      const { done, value } = this.#seek.next();
      if (done === true) {
        const { walker } = this.#who;
        this.#seek = undefined;
        this.#sought = 0;
        this.#on = onTheWay(value, walker, this.#on, this.#isHurried);
      }
      if (this.#clock() >= until) break;
    }
    if (!this.#seek) return;
    this.#sought += dt;
    if (this.#sought > WAITS && this.#on) this.#wait(this.#on);
  }

  #wait(on: Going): void {
    this.#on = { ...on, cruise: 0 };
  }

  /** Turns the head to where one goes, and in the end to what one came for. False while it is somebody's own. */
  #look(lead: Lead | undefined, dt: number): boolean {
    const who = this.#who;
    const face = this.#face;
    const isNear =
      lead !== undefined && lead.left < LOOKS_FROM && this.#seek === undefined;
    this.#off = wrap(this.#direction(lead, isNear) - who.yaw);
    if (!this.#isFree(lead)) return false;
    const { rate, by } = headToward(this.#turning, this.#off, dt);
    this.#turning = rate;
    who.turnBy(by);
    if (face && lead && lead.left < LOOKS_FROM) {
      const { eye } = who.walker;
      const up = Math.atan2(face.y - eye.y, gap(face, eye));
      who.nodTo(clamp(up, ...PITCH), dt);
    }
    return true;
  }

  #direction(lead: Lead | undefined, isNear: boolean): number {
    const { walker, yaw } = this.#who;
    // Until the way is known the head already turns to the goal.
    if (!lead) return bearing(walker, this.#face ?? this.#to);
    if (this.#face && isNear) return bearing(walker, this.#face);
    return lead.look ?? yaw;
  }

  /** Only for what one came for the head turns once more, when nobody has held it for a moment. */
  #isFree(lead: Lead | undefined): boolean {
    if (this.#left === undefined) return true;
    if (!this.#face || !lead || this.#who.isDragging) return false;
    return lead.left < AGAIN.from && this.#left > AGAIN.after;
  }

  #tryAgain({ yaw }: Lead): void {
    this.#tries++;
    if (this.#tries > TRIES) {
      this.#isOver = true;
      return;
    }
    const { walker } = this.#who;
    this.#shut.push({
      x: walker.x - Math.sin(yaw) * 0.9,
      z: walker.z - Math.cos(yaw) * 0.9,
    });
    this.#on = undefined;
    this.#seek = this.#seekFrom(walker);
  }

  /** Whoever was carried off looks for the way anew from where they will be in a moment. */
  #findBack({ on }: Lead): void {
    const { x, z, gets } = this.#who.walker;
    this.#seek = this.#seekFrom({
      x: x + gets[0] * 0.3,
      z: z + gets[1] * 0.3,
    });
    this.#wait(on);
  }

  #seekFrom(from: Flat): Bit<Way> {
    const options = { within: this.#within, shut: this.#shut };
    return seekWay(this.#land.chart, from, this.#to, options);
  }
}
