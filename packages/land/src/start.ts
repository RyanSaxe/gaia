// Where a person first stands in a world: on a way, with the front of a cared-for house
// some way ahead, all of its roof in the picture, and nothing in between. The front looks to
// where the sun stands late in the morning.

import { clamp } from "@gaia/numbers";
import { NO_NOTES, type Placed, type Point } from "@gaia/plan";
import { wholeness } from "./care.ts";
import type { MeasuredLand } from "./held.ts";
import { yardsOf } from "./yards/packed.ts";
import { type Yard, isWithin } from "./yards/yard.ts";

export interface Start {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
}

/** A place to look at, and the direction in which one would come to it along a way. */
interface Spot {
  readonly x: number;
  readonly z: number;
  readonly along: Point;
  readonly isOnWay: boolean;
}
/** What one sees from a spot: a house, so far off in a direction, from its front by so much. */
interface View extends Spot {
  readonly home: Placed;
  readonly far: number;
  readonly toward: Point;
  /** How much of the way runs toward the house, and how much of its front is seen, both up to 1. */
  readonly ahead: number;
  readonly front: number;
  readonly yaw: number;
  /** The direction of the look. */
  readonly look: Point;
}

/** Toward the sun of a late morning, whatever the hour is: the place stays the same all day. */
const SUN: Point = [-0.744569, 0.667545];
/** Meters to the house, at the least and at the most, and where its roof fits best. */
const NEAR = 18;
const FAR = 40;
const BEST = 29;
/** Houses that are less whole are nothing to begin with. */
const WHOLE = 0.25;
/** How much a country suits a first picture. */
const SUITS: Readonly<Record<string, number>> = {
  garden: 1.4,
  lake: 1.5,
  orchard: 1.3,
  forest: 0.9,
  hill: 0.5,
  moor: -0.3,
};
const USUAL_SUIT = 0.5;
/** Angles off a front that are tried where no way leads to a house, nearest first. */
const ASIDE = [0, 0.4, -0.4, 0.8, -0.8] as const;
const ALL_ROUND = [...ASIDE, 1.6, -1.6, 2.4, -2.4, Math.PI] as const;

const hasWalls = ({ stature }: Placed): boolean => stature === "walls";
const isHeart = ({ seat }: Placed): boolean => seat === "heart";
const dot = (a: Point, b: Point): number => a[0] * b[0] + a[1] * b[1];
const wayAt = (yaw: number): Point => [Math.sin(yaw), Math.cos(yaw)];

/** Meters round a thing in which nobody stands to look at something else. */
function roomRound(thing: Placed): number {
  if (hasWalls(thing)) return (isHeart(thing) ? 17.5 : 13.5) * thing.scale;
  if (thing.stature === "crown") return 4.8;
  return thing.stature === "hard" ? 4.5 : 3.2;
}

/** Half the width of what a thing hides. */
function hides(thing: Placed): number {
  if (hasWalls(thing)) return (isHeart(thing) ? 11 : 8.5) * thing.scale;
  if (thing.stature === "crown") return 3.2 * thing.scale;
  return thing.stature === "hard" ? 2.8 : 1.6;
}

/** Whether a thing is too close, or stands before the house. */
function isInTheWay(thing: Placed, { x, z, far, look }: View): boolean {
  const off: Point = [thing.x - x, thing.z - z];
  const away = Math.hypot(...off);
  if (away > far + 8) return false;
  if (away < roomRound(thing)) return true;
  const before = dot(off, look);
  if (before < 0) return false;
  const aside = Math.abs(off[0] * look[1] - off[1] * look[0]);
  if (away < 6.5 && before > 0 && aside < 3.4) return true;
  return before > 0 && before < far - 4 && aside < hides(thing);
}

/** Spots along all ways, both ways round, 6 to 18 meters apart: some 280 of them unless the land is very small or large. */
function spotsAlong(ways: readonly (readonly Point[])[]): Spot[] {
  const legs = ways.map((points) =>
    points.slice(1).map((to, i) => {
      const from = points[i] as Point;
      const [dx, dz] = [to[0] - from[0], to[1] - from[1]];
      return { from, dx, dz, long: Math.hypot(dx, dz) };
    }),
  );
  const all = legs.flat().reduce((sum, { long }) => sum + long, 0);
  const step = clamp(all / 140, 6, 18);
  return legs.flatMap((way) => {
    const spots: Spot[] = [];
    let next = step / 2;
    for (const { from, dx, dz, long } of way) {
      if (long < 0.5) continue;
      const [tx, tz] = [dx / long, dz / long];
      for (; next < long; next += step) {
        const [x, z] = [from[0] + tx * next, from[1] + tz * next];
        spots.push({ x, z, along: [tx, tz], isOnWay: true });
        spots.push({ x, z, along: [-tx, -tz], isOnWay: true });
      }
      next -= long;
    }
    return spots;
  });
}

const spotsBefore = (home: Placed): Spot[] =>
  [24, 30, 36].flatMap((far) =>
    ASIDE.map((off) => {
      const [dx, dz] = wayAt(home.turn + off);
      const [x, z] = [home.x + dx * far, home.z + dz * far];
      return { x, z, along: [-dx, -dz], isOnWay: false } as const;
    }),
  );

/** What a spot shows of a house, unless that is too near or too far, off the way or seen from behind. */
function viewOf(spot: Spot, home: Placed): View | undefined {
  const { x, z, along, isOnWay } = spot;
  const far = Math.hypot(home.x - x, home.z - z);
  if (far < NEAR || far > FAR) return undefined;
  const toward: Point = [(home.x - x) / far, (home.z - z) / far];
  const ahead = dot(toward, along);
  const front = -dot(wayAt(home.turn), toward);
  if ((isOnWay && ahead < 0.45) || front < 0.15) return undefined;
  const aim = (k: 0 | 1): number =>
    isOnWay ? toward[k] * 0.72 + along[k] * 0.28 : toward[k];
  const yaw = Math.atan2(-aim(0), -aim(1));
  const look: Point = [-Math.sin(yaw), -Math.cos(yaw)];
  return { ...spot, home, far, toward, ahead, front, yaw, look };
}

class Search {
  readonly #land: MeasuredLand;
  readonly #yards: readonly Yard[];
  readonly #walls: readonly Placed[];
  readonly #tall: readonly Placed[];
  /** Toward the mountain at land's end. */
  readonly #mountain: Point;

  constructor(land: MeasuredLand) {
    this.#land = land;
    const { yards } = land.held;
    const yardAt = yardsOf(yards, NO_NOTES);
    this.#yards = yards.places.map((_, i) => yardAt(i));
    const { placed } = land.plan;
    this.#walls = placed.filter(hasWalls);
    this.#tall = placed.filter(({ stature }) => stature !== "low");
    const [dx, dz] = wayAt(land.wild.open);
    this.#mountain = [-dx, -dz];
  }

  /** The best of these spots, if one shows a whole house at all. */
  best(spots: readonly Spot[]): Start | undefined {
    const homes = this.#walls.filter(
      (home) => !isHeart(home) && wholeness(home.entity.quality) >= WHOLE,
    );
    let best: { readonly view: View; readonly worth: number } | undefined;
    for (const spot of spots) {
      for (const home of homes) {
        const view = viewOf(spot, home);
        if (view === undefined || !this.#isClear(view)) continue;
        const worth = this.#worthOf(view);
        if (best === undefined || worth > best.worth) best = { view, worth };
      }
    }
    if (best === undefined) return undefined;
    const { x, z, yaw } = best.view;
    return { x, z, yaw };
  }

  /** Whether a place is dry and level, on nobody's ground, and has nothing between it and the house. */
  #isClear(view: View): boolean {
    const { x, z, home } = view;
    const half = this.#land.plan.size * 0.45;
    if (Math.abs(x) > half || Math.abs(z) > half) return false;
    // The land is asked last, because it has to work out its height first where nobody has asked before.
    return (
      !this.#yards.some((yard) => isWithin(yard, x, z, -1)) &&
      !this.#tall.some((own) => own !== home && isInTheWay(own, view)) &&
      isDry(this.#land, x, z) &&
      this.#isLevel(view)
    );
  }

  /** Whether one stands well there, with no bank right before the eye. */
  #isLevel({ x, z, look: [dx, dz] }: View): boolean {
    const { rough } = this.#land;
    const own = rough(x, z);
    const steep = Math.hypot(
      rough(x + 1, z) - rough(x - 1, z),
      rough(x, z + 1) - rough(x, z - 1),
    );
    const rises = (far: number): number =>
      rough(x + dx * far, z + dz * far) - own;
    return steep <= 1.1 && rises(4) <= 0.65 && rises(10) <= 2;
  }

  #hasWater({ x, z, yaw }: View): boolean {
    return [22, 42, 68, 100, 140].some((far) =>
      [0, 0.25, -0.25].some((off) => {
        const [dx, dz] = wayAt(yaw + off);
        return this.#land.water(x - dx * far, z - dz * far) !== undefined;
      }),
    );
  }

  /** What other roofs in the picture are worth. */
  #roofs({ x, z, home, look }: View): number {
    const seen = this.#walls.filter((own) => {
      const off: Point = [own.x - x, own.z - z];
      const away = Math.hypot(...off);
      const isAway = away >= 22 && away <= 120;
      return own !== home && isAway && dot(off, look) / away > 0.58;
    });
    const hearts = seen.filter(isHeart).length;
    const others = seen.length - hearts;
    return Math.min(1.5, others * 0.5) + (hearts > 0 ? 1 : 0);
  }

  /** The more, the better the picture. */
  #worthOf(view: View): number {
    const { x, z, home, far, toward, ahead, front, isOnWay, look } = view;
    const land = this.#land;
    const water = this.#hasWater(view) ? 2 : 0;
    const mountain = Math.max(0, dot(look, this.#mountain));
    const both = water > 0 && mountain > 0.4 ? 0.8 : 0;
    const rise = land.rough(x, z) - land.rough(home.x, home.z);
    const isLevel = rise > -2.5 && rise < 3;
    return (
      (isOnWay ? 2.4 : 0) +
      ahead * 1.4 +
      front * 2.2 +
      (1 - Math.min(1, Math.abs(far - BEST) / 14)) * 1.8 +
      Math.max(-0.5, -dot(toward, SUN)) * 1.4 +
      Math.max(0, dot(wayAt(home.turn), SUN)) * 0.6 +
      Math.max(water, mountain * 1.8) +
      both +
      this.#roofs(view) +
      (SUITS[land.paletteMixAt(x, z).a] ?? USUAL_SUIT) * 0.6 +
      (isLevel ? 0.6 : -0.4) +
      home.entity.quality
    );
  }
}

const isDry = (land: MeasuredLand, x: number, z: number): boolean =>
  land.water(x, z) === undefined && land.shore(x, z) >= 2.2;

/** The dry place nearest to the front of a landmark, for a world without a whole house. */
function beforeLandmark(land: MeasuredLand): Start {
  const { placed, size } = land.plan;
  const first = placed.find(isHeart);
  if (first === undefined) throw new Error("A world has no landmark.");
  const isFree = (x: number, z: number): boolean =>
    isDry(land, x, z) &&
    placed.every((own) => Math.hypot(own.x - x, own.z - z) > 2.5);
  for (let away = 14; ; away += 4) {
    for (const off of ALL_ROUND) {
      const yaw = first.turn + off;
      const [dx, dz] = wayAt(yaw);
      const [x, z] = [first.x + dx * away, first.z + dz * away];
      if (away > size || isFree(x, z)) return { x, z, yaw };
    }
  }
}

/** Looks through a few hundred places or more. It asks for the height of much of the land, which takes seconds where nobody has asked before. */
export function startOf(land: MeasuredLand): Start {
  const { ways, placed } = land.plan;
  const search = new Search(land);
  const homes = placed.filter((own) => hasWalls(own) && !isHeart(own));
  return (
    search.best(spotsAlong(ways.map(({ points }) => points))) ??
    search.best(homes.slice(0, 12).flatMap(spotsBefore)) ??
    beforeLandmark(land)
  );
}
