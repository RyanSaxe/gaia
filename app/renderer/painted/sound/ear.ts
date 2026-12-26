// The ear follows whoever walks and tells an instrument what to play. Everything in it
// follows from the moment it is given, so a walk can be heard again without a page.

import type { Underfoot } from "@gaia/land";
import { smooth } from "@gaia/numbers";
import { Birds, type Choir, type Singing } from "./birds.ts";
import { type Creak, Gates, STILL } from "./gates.ts";
import type { Gusts } from "./gust.ts";
import { Crowns, type Leaves } from "./leaves.ts";
import { type Moment, eased, isNext, paceOf } from "./moment.ts";
import { type Places, healthAt, shareAt, underAt } from "./places.ts";
import type { Listener } from "./space.ts";
import { type Footfall, Footfalls, type Ground } from "./steps.ts";
import { type SplashCuts, Splashes, type Swimming } from "./swim.ts";
import { type Tune, Tunes } from "./tune.ts";
import { Flows, type Running } from "./waters.ts";
import { levelsAt } from "./wind.ts";

export interface Air {
  /** How loud each voice of the wind is, in the order of `VOICES`. */
  readonly levels: readonly number[];
  /** Clockwise from north in radians. */
  readonly heading: number;
  /** 0 open sky to 1 closed wood. */
  readonly crowns: number;
}

/** Whatever plays. */
export interface Instrument {
  step(footfall: Footfall): void;
  air(now: Air): void;
  leaves(now: Leaves): void;
  birds(now: Singing): void;
  gate(now: Creak): void;
  waters(now: Running): void;
  swim(now: Swimming): void;
  tune(now: Tune): void;
}

/** What the ear has to know of the recordings: how many there are, and how long each is, in seconds. */
export interface Recorded {
  readonly steps: Readonly<Record<Ground, number>>;
  readonly leaves: readonly number[];
  readonly gate: readonly number[];
  readonly birds: Readonly<Record<Choir, readonly number[]>>;
  readonly water: SplashCuts;
}

export interface World {
  readonly places: Places;
  readonly gusts: Gusts;
  readonly recorded: Recorded;
  /** Gives numbers from 0 to 1. */
  readonly random: () => number;
}

/** How fast a body has to come down for its landing to be heard, and how fast one falls from a wall, in meters a second. */
const LANDS = 1.2;
const FALLS = 7;
/** Whoever falls into water deeper than this, in meters, is heard falling in and not landing. In less than a film a foot splashes nothing. */
const PLUNGES = 0.5;
const FILM = 0.03;
/** Feet that stand higher than this, in meters, stand on a stone. */
const ON_STONE = 0.12;
/** Steps and strokes are asked for every frame, and all else this often a second, one thing after another, so that no frame has to do it all. */
const TURNS = 15;
/** How slowly one notices how the land is doing, and that the crowns close overhead, in seconds. */
const LAG = { health: 5, crowns: 0.8 } as const;

export class Ear {
  readonly #world: World;
  readonly #feet: Footfalls;
  readonly #crowns: Crowns;
  readonly #birds: Birds;
  readonly #gates: Gates;
  readonly #flows: Flows;
  readonly #splashes: Splashes;
  readonly #tunes: Tunes;
  readonly #turns: readonly ((
    moment: Moment,
    at: Listener,
    play: Instrument,
  ) => void)[];
  #swim: Swimming = { begins: [], slots: [], glide: 0 };
  #health: number | undefined;
  #closed: number | undefined;
  #clock = 0;
  #since = 0;
  #next = 0;

  constructor(world: World) {
    const { places, gusts, recorded, random } = world;
    this.#world = world;
    this.#feet = new Footfalls((on) => recorded.steps[on], random);
    this.#crowns = new Crowns(places, gusts, recorded.leaves, random);
    this.#birds = new Birds(places, recorded.birds, random);
    this.#gates = new Gates(places, gusts, recorded.gate, random);
    this.#splashes = new Splashes(places, gusts, recorded.water, random);
    this.#flows = new Flows(places);
    this.#tunes = new Tunes(places);
    this.#turns = [
      (moment, at, play): void => this.#air(moment, at, play),
      ({ time }, at, play): void =>
        play.leaves(this.#crowns.at(at, time, this.#clock)),
      (moment, at, play): void => this.#calls(moment, at, play),
      (_, at, play): void => this.#waters(at, play),
    ];
  }

  hear(moment: Moment, play: Instrument): void {
    const { now, yaw, dt } = moment;
    const { places } = this.#world;
    this.#clock += dt;
    this.#since += dt;
    const at = { x: now.x, z: now.z, heading: -yaw };
    const here = healthAt(places, now.x, now.z);
    this.#health = eased(this.#health ?? here, here, dt, LAG.health);
    const fell = this.#lands(moment, play);
    this.#swims(moment, at, fell);
    if (this.#swim.begins.length > 0) play.swim(this.#swim);
    const each = 1 / (TURNS * this.#turns.length);
    for (; this.#since >= each; this.#since -= each) {
      this.#turns[this.#next]?.(moment, at, play);
      this.#next = (this.#next + 1) % this.#turns.length;
    }
  }

  /** Steps and landings. Gives how hard the body has fallen into deep water, from 0 to 1. */
  #lands(moment: Moment, play: Instrument): number {
    const { was, now } = moment;
    const isLanding = now.rise - was.rise > LANDS;
    const hit = isLanding ? smooth(LANDS, FALLS, -was.rise) : 0;
    if (!isNext(was.steps, now.steps) && hit === 0) return 0;
    const depth = moment.deep();
    if (hit > 0 && depth > PLUNGES) return hit;
    if (now.floats >= 0.5) return 0;
    const on = this.#ground(now, depth);
    const pace = paceOf(now);
    play.step(this.#feet.next({ time: this.#clock, on, pace, fall: hit }));
    return 0;
  }

  /** Strokes have to be on time, so the water is asked for every frame. */
  #swims({ was, now, time }: Moment, listener: Listener, fell: number): void {
    const clock = this.#clock;
    this.#swim = this.#splashes.at({
      was,
      now,
      listener,
      picture: time,
      clock,
      fell,
    });
  }

  #ground({ x, z, on }: Moment["now"], depth: number): Ground {
    if (on > ON_STONE) return "stone";
    const under: Underfoot = underAt(this.#world.places, x, z);
    if (under === "wood") return under;
    if (depth > FILM) return "water";
    const failing = 1 - (this.#health ?? 1);
    const isDry =
      under === "grass" && this.#world.random() < smooth(0.25, 0.75, failing);
    return isDry ? "dry" : under;
  }

  #air({ now, time }: Moment, at: Listener, play: Instrument): void {
    const { places, gusts } = this.#world;
    const { x, z } = now;
    const over = shareAt(places, places.crowns, x, z);
    const crowns = eased(this.#closed ?? over, over, 1 / TURNS, LAG.crowns);
    this.#closed = crowns;
    const health = this.#health ?? 1;
    const stand = { x, z, pace: paceOf(now), time, crowns, health };
    const levels = levelsAt(places, gusts, stand);
    play.air({ levels, heading: at.heading, crowns });
  }

  /** Birds, the tune, and gates. An old gate gives way to the tune, even in the middle of a creak. */
  #calls({ hour, time }: Moment, at: Listener, play: Instrument): void {
    const now = this.#clock;
    play.birds(this.#birds.at(at, hour, now));
    const tune = this.#tunes.at(at, { health: this.#health ?? 1, hour, now });
    play.tune(tune);
    const isFree = tune.parts === undefined;
    play.gate(isFree ? this.#gates.at(at, time, now) : STILL);
  }

  #waters(at: Listener, play: Instrument): void {
    play.waters(this.#flows.at(at, this.#clock));
    // What begins has been told already.
    if (this.#swim.begins.length === 0) play.swim(this.#swim);
  }
}
