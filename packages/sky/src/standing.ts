// Which clouds stand in the sky at a moment, and how much of each is there. One cloud
// after another lives in each place: it gathers, stands, and falls apart again.

import {
  type Body,
  type Slot,
  type Tenants,
  slotsOf,
  tenantsOf,
  turned,
} from "./bodies.ts";
import { clamp, lerp, smooth, strokeDraws } from "./numbers.ts";

/** A moment of a day as the wind knows it. */
export interface WindTime {
  /** The hour, 0 to 24. */
  readonly clock: number;
  /** Seconds that the wind has blown. */
  readonly seconds: number;
  /** Hours that the clock moves on with each of them, 0 where it stands still. */
  readonly pace: number;
}

export interface StandingCloud {
  readonly body: Body;
  /** Its age, 0 to 1. */
  readonly life: number;
  /** How much of its paint is missing: below 0 for none, and past 1 for all. */
  readonly gone: number;
  readonly azimuth: number;
  readonly elevation: number;
  /** Its width in radians. */
  readonly wide: number;
}

/** What is drawn first lies behind the rest. */
const DEPTH: Readonly<Record<Slot["role"], number>> = {
  wisp: 0,
  high: 1,
  row: 2,
  great: 4,
  long: 4.5,
  leader: 5,
  family: 5,
  follower: 6,
};

/** How much of the painting has gone at an age. Scraps gather until 0.18, it stands, and from 0.8 on it falls into scraps again. */
const goneAt = (life: number): number =>
  Math.max(
    lerp(1.06, 0.03, smooth(0, 0.18, life)),
    lerp(0.03, 1.06, smooth(0.8, 1, life)),
  );

/** The same for clouds that share a place, one half a life after the other: as evenly as it can be done, over almost half a life, so nobody sees a heap grow or shrink. */
const goneByTurns = (life: number): number =>
  lerp(-0.03, 1.06, clamp((Math.abs(life - 0.5) * 2) / 0.44 - 0.56 / 0.44));

const onClock = (hour: number): number => ((hour % 24) + 24) % 24;

/** Hours between two clocks, the shorter way round. */
const apart = (a: number, b: number): number =>
  Math.abs(onClock(a - b + 12) - 12);

/** How far the sky has turned from its day kinds to its evening kinds. */
const lateness = (hour: number): number => {
  const t = onClock(hour);
  return Math.max(smooth(16.2, 18.6, t), smooth(7.2, 5.4, t));
};
/** The evening's bodies come a little before the day's heaps have gone, in hours, so the sky is never empty between them. */
const OVERLAP = 0.6;

/** One cloud in one place. */
interface Life {
  readonly slot: Slot;
  readonly body: Body;
  readonly isAllLate: boolean;
  /** In the wind's seconds. */
  readonly born: number;
  readonly ends: number;
}

const lengthOf = (slot: Slot): number => slot.minutes * 60;
const numberAt = (slot: Slot, seconds: number): number =>
  Math.floor(seconds / lengthOf(slot) + slot.phase);

/** The clouds of a sky along a clock that goes on at one pace. The same moment always has the same clouds. */
class Course {
  readonly #seed: number;
  readonly #places: readonly Place[];
  readonly #clockAt: (seconds: number) => number;
  readonly #known = new Map<string, Life | null>();

  constructor(sky: Composition, { clock, seconds, pace }: WindTime) {
    this.#seed = sky.seed;
    this.#places = sky.places;
    this.#clockAt = (at): number => clock + (at - seconds) * pace;
  }

  #lifeOf({ slot, tenants }: Place, number: number): Life | null {
    const long = lengthOf(slot);
    const born = (number - slot.phase) * long;
    const middle = this.#clockAt(born + long / 2);
    const toNight = onClock(middle) > 12 ? 1 : -1;
    const early = slot.pace === undefined ? 1 : -1;
    const late = lateness(middle + early * toNight * OVERLAP);
    const chance = strokeDraws(this.#seed * 131 + slot.id, number + 5000)();
    const body = chance < late ? tenants.late : tenants.day;
    return (
      body && { slot, body, isAllLate: late >= 1, born, ends: born + long }
    );
  }

  /** In the hours between day and evening a torn body does not come while one of the day's heaps still stands where it would pass. */
  #isCrowded({ slot, body, isAllLate, born, ends }: Life): boolean {
    if (slot.pace !== undefined || slot.role === "wisp" || isAllLate) {
      return false;
    }
    const isInTheWay = (heap: Life): boolean => {
      const long = heap.ends - heap.born;
      const off = Math.abs(turned(heap.body.azimuth - body.azimuth));
      return (
        heap.ends - 0.15 * long > born &&
        heap.born + 0.05 * long < ends &&
        off < 0.5 * heap.body.wide + 0.4 * body.wide + body.reach &&
        body.elevation < heap.body.elevation + 0.6 * heap.body.wide
      );
    };
    return this.#places.some((place) => {
      const { role, pace, phase } = place.slot;
      if (role !== "great" || pace === undefined) return false;
      const long = lengthOf(place.slot);
      let number = numberAt(place.slot, born);
      while ((number - phase) * long < ends) {
        const heap = this.#lifeOf(place, number);
        if (heap && isInTheWay(heap)) return true;
        number++;
      }
      return false;
    });
  }

  #tenant(place: Place, seconds: number): Life | null {
    const number = numberAt(place.slot, seconds);
    const key = `${place.slot.id}.${number}`;
    const had = this.#known.get(key);
    if (had !== undefined) return had;
    const found = this.#lifeOf(place, number);
    const life = found && !this.#isCrowded(found) ? found : null;
    this.#known.set(key, life);
    return life;
  }

  at(seconds: number): StandingCloud[] {
    if (this.#known.size > 4000) this.#known.clear();
    return this.#places.flatMap((place) => {
      const found = this.#tenant(place, seconds);
      if (found === null) return [];
      const { body, slot, born, ends } = found;
      const life = (seconds - born) / (ends - born);
      const { azimuth, elevation, grown } = body.at(life);
      return {
        body,
        life,
        gone: slot.pace === undefined ? goneAt(life) : goneByTurns(life),
        azimuth,
        elevation,
        wide: body.wide * grown,
      };
    });
  }
}

interface Place {
  readonly slot: Slot;
  readonly tenants: Tenants;
}

interface Composition {
  readonly seed: number;
  readonly places: readonly Place[];
  /** How far each body stands to the front, by its key. */
  readonly depths: ReadonlyMap<string, number>;
}

function compositionOf(seed: number): Composition {
  const places = slotsOf(seed).map((slot) => ({
    slot,
    tenants: tenantsOf(seed, slot),
  }));
  const depths = new Map(
    places.flatMap(({ slot, tenants: { day, late } }) =>
      [day, late].flatMap((body) =>
        body ? [[body.key, DEPTH[slot.role]] as const] : [],
      ),
    ),
  );
  return { seed, places, depths };
}

/** The hours whose clouds a sky shows: at any other it has those of the nearest one. A picture that is painted at one of them has the very same clouds as the sky a person then walks under. */
export const CLOUD_HOURS: readonly number[] = [
  4.7, 5.15, 5.6, 6.1, 6.7, 7.3, 8, 10, 13, 15.5, 16.25, 17, 17.5, 18, 18.5,
  18.95, 19.35, 20.25, 21.4,
];

const cloudHour = (clock: number): number =>
  CLOUD_HOURS.reduce((a, b) => (apart(b, clock) < apart(a, clock) ? b : a));

/** A cloud with this much gone can't be seen any more. */
const NOTHING_LEFT = 1.05;
/** A clock so far from where it should be, in hours, was set by hand. */
const SET_BY_HAND = 0.25;
/** The most of its paint that a cloud gains or loses in a second of the wind. Only a clock set by hand would ask for more. */
const QUICKEST = 1 / 90;
/** Seconds of the wind between two looks at where the clouds stand. In that time none moves by a tenth of a pixel. */
const A_LOOK = 1 / 8;

/** A moment as it is now. Whoever tells the time may go on. */
const momentOf = ({ clock, seconds, pace }: WindTime): WindTime => ({
  clock,
  seconds,
  pace,
});

/** What somebody who walks under the sky saw last. */
interface Look {
  readonly course: Course;
  /** The moment by which the course was set. */
  readonly since: WindTime;
  readonly seconds: number;
  /** The clouds by their body, those that go included. */
  readonly clouds: ReadonlyMap<string, StandingCloud>;
  readonly shown: readonly StandingCloud[];
}

/** Whether a clock still goes on as it did when the course was set. */
const goesOn = (since: WindTime, { clock, seconds, pace }: WindTime): boolean =>
  since.pace === pace &&
  apart(since.clock + (seconds - since.seconds) * pace, clock) <= SET_BY_HAND;

/** The clouds of a new look, where none has gained or lost more than `most` of its paint since the one before. */
function changed(
  before: ReadonlyMap<string, StandingCloud>,
  now: readonly StandingCloud[],
  most: number,
): Map<string, StandingCloud> {
  const clouds = new Map(
    now.map((cloud) => {
      const { key } = cloud.body;
      const was = before.get(key)?.gone ?? 1.06;
      const gone = clamp(cloud.gone, was - most, was + most);
      return [key, { ...cloud, gone }];
    }),
  );
  for (const [key, cloud] of before) {
    const gone = cloud.gone + most;
    if (clouds.has(key) || gone >= NOTHING_LEFT) continue;
    clouds.set(key, { ...cloud, gone });
  }
  return clouds;
}

export class Clouds {
  readonly #sky: Composition;
  #last: Look | undefined;

  constructor(seed: number) {
    this.#sky = compositionOf(seed);
  }

  #courseFrom(time: WindTime): Course {
    return new Course(this.#sky, {
      ...momentOf(time),
      clock: cloudHour(time.clock),
    });
  }

  /** Those that can be seen, the farthest first. */
  #ordered(clouds: Iterable<StandingCloud>): StandingCloud[] {
    const depthOf = ({ body }: StandingCloud): number =>
      this.#sky.depths.get(body.key) as number;
    return [...clouds]
      .filter(({ gone }) => gone < NOTHING_LEFT)
      .toSorted(
        (a, b) =>
          depthOf(a) - depthOf(b) ||
          a.body.elevation - b.body.elevation ||
          (a.body.key < b.body.key ? -1 : 1),
      );
  }

  /** The clouds of a moment for a picture of its own, the farthest first. It changes nothing for whoever walks. */
  at(time: WindTime): readonly StandingCloud[] {
    return this.#ordered(this.#courseFrom(time).at(time.seconds));
  }

  /** The clouds over whoever walks, the farthest first. When the clock is set by hand the old ones fall apart and the new ones gather as slowly as ever. */
  follow(time: WindTime): readonly StandingCloud[] {
    const { seconds } = time;
    const last = this.#last;
    if (last === undefined) {
      const course = this.#courseFrom(time);
      const shown = this.#ordered(course.at(seconds));
      const clouds = new Map(shown.map((cloud) => [cloud.body.key, cloud]));
      this.#last = { course, since: momentOf(time), seconds, clouds, shown };
      return shown;
    }
    const isUsual = goesOn(last.since, time);
    if (isUsual && Math.abs(seconds - last.seconds) < A_LOOK) return last.shown;
    const course = isUsual ? last.course : this.#courseFrom(time);
    const most = Math.max(0, seconds - last.seconds) * QUICKEST;
    const clouds = changed(last.clouds, course.at(seconds), most);
    const shown = this.#ordered(clouds.values());
    const since = isUsual ? last.since : momentOf(time);
    this.#last = { course, since, seconds, clouds, shown };
    return shown;
  }
}
