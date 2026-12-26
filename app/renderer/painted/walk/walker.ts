// How a person moves: they gather pace, step over low things, slide along high ones,
// wade, swim in strokes, and slide back off what is too steep. Everything is a function
// of the last moment and the ground, so it knows nothing of keys, pictures or what has
// been loaded.

import { lerp, smooth } from "@gaia/numbers";
import { type EyeAt, type Feel, NATURAL, eyeOf, stirOf } from "./feel.ts";
import {
  EYE,
  type Ground,
  LEVEL_GROUND,
  LOW,
  STEP,
  type Slope,
  eyeOver,
  hasRoom,
  slopeAt,
} from "./ground.ts";
import {
  type Heading,
  type Pace,
  type Wish,
  afloat,
  headingOf,
  onFoot,
  within,
} from "./pace.ts";
import { type Stile, goneOver, stileBefore } from "./stile.ts";
import { type Treading, tread } from "./tread.ts";
import { alongSteep, beforeWall } from "./walls.ts";

export interface Walker {
  readonly x: number;
  readonly z: number;
  /** Where the eye is, with all it feels of the body. */
  readonly eye: EyeAt;
  /** Height of the eye of a body that stands still, and how fast it rises, in meters a second. */
  readonly y: number;
  readonly rise: number;
  /** The pace of its own that a body has gathered, in meters a second, whatever may stand in its way. */
  readonly pace: Pace;
  /** The way they really get on, in meters a second, whatever trembles left out. */
  readonly gets: Pace;
  /** Steps taken, strokes swum and breaths drawn. */
  readonly steps: number;
  readonly strokes: number;
  readonly breaths: number;
  /** From 0 to 1: how far they have let go of the ground, how much they swim just now, how much out of breath they are, and how heavy with water. */
  readonly floats: number;
  readonly swims: number;
  readonly effort: number;
  readonly wet: number;
  /** From 0 to 1: how far the ground has given way under them. */
  readonly slides: number;
  /** How deep the knees give after a landing, in meters, and how fast. */
  readonly dip: number;
  readonly dips: number;
  /** How high the feet stand on low things, and the same eased, as the eye follows it. */
  readonly on: number;
  readonly lift: number;
  /** The height that `lift` is on its way to, and the seconds since that changed by more than a step. */
  readonly foot: number;
  readonly since: number;
  /** For how many seconds they have been pushing against something without getting on, and what they are climbing over. */
  readonly pushes: number;
  readonly over: Stile | undefined;
  /** Which way round the last thing was passed: 1 or -1. */
  readonly side: number;
  /** Seconds, for the waves. */
  readonly time: number;
}

/** Water in which a person who wants to go on leans in and swims, and water in which nobody can stand, in meters. */
const CHEST = [0.85, 1.1] as const;
const OVERHEAD = [1.25, 1.5] as const;
/** Meters adrift where the current begins, and where it is stronger than any swimmer. */
const EBB = [42, 72] as const;
const CURRENT = 7;
/** How fast one slides on ground that gives way, in meters a second. */
const SLIDE = 3.4;
/** How a body falls, in meters a second each second, and no faster than DROP. */
const WEIGHT = 9.8;
const DROP = 11;
/** The knees follow the ground within so many seconds, and swing back from a landing so fast. */
const KNEES = 0.05;
const SPRING = 9;
/** How fast a thing may push a body off that has come too close, in meters a second. */
const SHOVE = 6;
/** Whoever goes on pushing against something low for so many seconds climbs over it: from close by, nobody can see what stops them there. */
const WAITS = 0.12;
/** The longest single move, shorter than anything that stops a walker is thick. */
const STRIDE = 0.25;

/** A person set down at a place, or as near to it as there is room. */
export function stand(ground: Ground, px: number, pz: number): Walker {
  const at = ground.floor(px, pz);
  const { x, z, lift } = ground.clear(px, pz, at, at + EYE);
  const feet = ground.floor(x, z) + lift;
  const water = ground.water(x, z, feet);
  const floats = water === undefined ? 0 : smooth(...OVERHEAD, water - feet);
  const y = eyeOver(feet, water, floats);
  return {
    x,
    z,
    y,
    eye: { x, y, z, roll: 0, nod: 0 },
    rise: 0,
    pace: [0, 0],
    gets: [0, 0],
    steps: 0,
    strokes: 0,
    breaths: 0,
    floats,
    swims: 0,
    effort: 0,
    wet: 0,
    slides: 0,
    dip: 0,
    dips: 0,
    on: lift,
    lift,
    foot: lift,
    since: 9,
    pushes: 0,
    over: undefined,
    side: 1,
    time: 0,
  };
}

/** What a moment begins with. */
interface Moment {
  readonly at: Walker;
  readonly wish: Wish;
  readonly heading: Heading;
  readonly ground: Ground;
  readonly dt: number;
  readonly floor: number;
  /** How deep the water is, in meters. */
  readonly deep: number;
  readonly floats: number;
  readonly slope: Slope;
}

function momentOf(at: Walker, wish: Wish, dt: number, ground: Ground): Moment {
  const floor = ground.floor(at.x, at.z);
  const sheet = ground.water(at.x, at.z, floor);
  const deep = sheet === undefined ? 0 : sheet - floor;
  const heading = headingOf(wish);
  // Whoever wants to go on lets go of the ground where the water reaches the chest, and whoever stays puts the feet down again as long as they can.
  const [shallow, full] = heading.goes ? CHEST : OVERHEAD;
  const lets = smooth(shallow, full, deep);
  const floats = Math.min(
    smooth(0.3, 0.9, deep),
    at.floats + (lets - at.floats) * within(0.45, dt),
  );
  const slope = floats < 1 ? slopeAt(ground, at.x, at.z) : LEVEL_GROUND;
  return { at, wish, heading, ground, dt, floor, deep, floats, slope };
}

/** Out at sea a current carries swimmers back to where they came from. */
function ebb({ at, ground, deep }: Moment): Pace {
  if (deep <= 0.4) return [0, 0];
  const adrift = ground.adrift(at.x, at.z);
  const flow = CURRENT * smooth(...EBB, adrift) * smooth(0.4, 1, deep);
  if (flow <= 0) return [0, 0];
  const gx = ground.adrift(at.x + 1, at.z) - adrift;
  const gz = ground.adrift(at.x, at.z + 1) - adrift;
  const l = Math.hypot(gx, gz) || 1;
  return [(gx / l) * flow, (gz / l) * flow];
}

/** The pace over something low: more slowly, and only along the way that was found, on or back. Whoever stops up there or turns aside is let down on the side that is nearer. */
function overStile(
  { at, wish, heading: { goes, ux, uz } }: Moment,
  { dx, dz, left, long, high }: Stile,
  [vx, vz]: Pace,
): Pace {
  const all = Math.hypot(vx, vz);
  const leads = goes ? ux * dx + uz * dz : 0;
  const on = (): number => {
    if (wish.pace !== undefined) {
      return (leads < -0.7 ? -1 : 1) * Math.max(1.4, Math.min(all, 2.4));
    }
    if (Math.abs(leads) > 0.2) {
      const rising =
        left > 0.5 ? lerp(0.3, 1, smooth(0, 0.8, at.lift / high)) : 1;
      return (
        Math.sign(leads) * all * (Math.min(0.6, 3.2 / (all || 1)) * rising)
      );
    }
    return left < long / 2 ? 1.4 : -1.4;
  };
  const by = on();
  return [dx * by, dz * by];
}

/** Where a pace leads that the ground, the sea and the walls have a say in, and the side one goes round things. */
function steered(
  moment: Moment,
  pace: Pace,
  slides: number,
): { readonly pace: Pace; readonly side: number } {
  const { at, wish, heading, ground, floor, floats, slope } = moment;
  let [vx, vz] = pace;
  if (slope.hold > 0) {
    // Nobody runs up a rock face, nor along it: beside a falling hill that would lead over it on the level.
    const down = Math.max(0, vx * slope.dx + vz * slope.dz) + SLIDE * slides;
    vx = lerp(vx, slope.dx * down, slope.hold);
    vz = lerp(vz, slope.dz * down, slope.hold);
  }
  const [ex, ez] = ebb(moment);
  vx -= ex;
  vz -= ez;
  if (at.over) {
    return { pace: overStile(moment, at.over, [vx, vz]), side: at.side };
  }
  // Whoever is led along a way that was found is told nothing new by a wall.
  if (!heading.goes || floats >= 0.5 || wish.pace !== undefined) {
    return { pace: [vx, vz], side: at.side };
  }
  const along = alongSteep(ground, at, [vx, vz]);
  return {
    pace: beforeWall(ground, at, floor, along.pace),
    side: along.side,
  };
}

/** Moves a body along, in strides that no wall is thinner than. */
function moved(
  { at, ground, dt, floor }: Moment,
  [vx, vz]: Pace,
  side: number,
): Treading {
  const far = Math.hypot(vx, vz) * dt;
  const strides = Math.ceil(far / STRIDE);
  const reach = (on: number): number =>
    at.over ? Math.max(on, LOW - STEP) : on;
  let now: Treading = { x: at.x, z: at.z, on: at.on, side };
  for (let i = 0; i < strides; i++) {
    const by = [(vx * dt) / strides, (vz * dt) / strides] as const;
    now = tread(ground, { ...now, eye: at.y }, by, reach(now.on));
  }
  if (strides === 0) {
    // A person who was set down inside something, or whom nothing moves, still comes free of it.
    const free = ground.clear(at.x, at.z, floor + reach(at.on), at.y);
    now = { x: free.x, z: free.z, on: free.lift, side };
  }
  const long = Math.hypot(now.x - at.x, now.z - at.z);
  const most = far + SHOVE * dt;
  if (long <= most) return now;
  const x = at.x + ((now.x - at.x) * most) / long;
  const z = at.z + ((now.z - at.z) * most) / long;
  return { x, z, on: Math.max(0, floor + at.on - ground.floor(x, z)), side };
}

type Climbing = Pick<Walker, "over" | "pushes">;

/** What is left of the way over something. Ground that holds nobody ends it at once. */
function stillOver(
  { at, ground, slope }: Moment,
  over: Stile,
  now: Treading,
): Stile | undefined {
  if (slope.hold > 0) return undefined;
  const by = [now.x - at.x, now.z - at.z] as const;
  return goneOver(over, by, hasRoom(ground, now.x, now.z));
}

const isAfoot = ({ heading, floats, deep }: Moment): boolean =>
  heading.goes && floats < 0.5 && deep < 0.6;

/** Whether they mean to climb and stand right before something. */
function meets(moment: Moment, { x, z }: Treading): boolean {
  const { wish, heading, ground } = moment;
  if (wish.climbs !== true || !isAfoot(moment)) return false;
  return !hasRoom(ground, x + heading.ux * 0.25, z + heading.uz * 0.25);
}

/** Whoever goes on pushing against something low climbs over it. `isHeld` says that they don't get on. */
function climbing(moment: Moment, now: Treading, isHeld: boolean): Climbing {
  const { at, heading, ground, dt, slope } = moment;
  if (at.over) return { over: stillOver(moment, at.over, now), pushes: 0 };
  const isPushing = isAfoot(moment) && slope.hold === 0 && isHeld;
  const pushes = isPushing ? at.pushes + dt : 0;
  const isEnough = pushes > WAITS || (pushes >= 0 && meets(moment, now));
  if (at.on > STEP || !isEnough) return { over: undefined, pushes };
  const over = stileBefore(ground, now, { dx: heading.ux, dz: heading.uz });
  // There is no need to look for one at every moment.
  return { over, pushes: over ? pushes : -0.3 };
}

/** The ground itself only rises so quickly, in meters and for each meter one goes on, where a deck begins. */
const EDGE = 0.03;
const EDGE_RISE = 1.2;

/** The height of a body after a moment, and what its knees make of it. */
type Standing = Pick<
  Walker,
  "y" | "rise" | "dip" | "dips" | "lift" | "foot" | "since"
> & { readonly water: number | undefined; readonly hit: number };

function standing(
  { at, ground, dt, floor, floats }: Moment,
  now: Treading,
  over: Stile | undefined,
  feel: Feel,
): Standing {
  // The eye follows a step up or down gently, and what is higher than a step more gently still. On a flat stone the feet keep their height, however the land falls away under it.
  const ends = ground.floor(now.x, now.z);
  const foot = over && over.left > 0.5 ? Math.max(now.on, over.high) : now.on;
  const isOn = at.foot !== 0 || foot !== 0;
  const far = Math.hypot(now.x - at.x, now.z - at.z);
  const isUp = ends - floor > EDGE + EDGE_RISE * far;
  const stepped = isOn || isUp ? ends + foot - floor - at.foot : 0;
  const since = Math.abs(stepped) > STEP ? 0 : at.since + dt;
  const lift =
    foot +
    (at.lift - at.foot - stepped) *
      Math.exp(-9 * smooth(-0.05, 0.5, since) * dt);
  const water = ground.water(now.x, now.z, ends + lift);
  const rest = eyeOver(ends + lift, water, floats);
  // Nothing pulls a body down faster than its weight. What brings a fall to an end goes into the knees, and takes some of the pace.
  const falls = Math.max(-DROP, at.rise - WEIGHT * dt);
  const y = Math.max(
    rest + (at.y - rest) * Math.exp(-dt / KNEES),
    at.y + falls * dt,
  );
  const rise = (y - at.y) / dt;
  const hit = at.rise < -1.8 ? Math.max(0, rise - at.rise) : 0;
  const dips =
    at.dips +
    (-SPRING * SPRING * at.dip - 1.5 * SPRING * at.dips) * dt -
    2 * SPRING * feel.give * hit;
  const dip = Math.max(-0.4, at.dip + dips * dt);
  return { y, rise, dip, dips, lift, foot, since, water, hit };
}

type Tired = Pick<Walker, "steps" | "breaths" | "effort" | "wet"> & {
  /** Meters a second that are taken in steps. */
  readonly treads: number;
};

function tired(
  { at, wish, heading, dt, deep, floats }: Moment,
  { goes, up }: { readonly goes: number; readonly up: number },
  gets: number,
): Tired {
  // Only what brings them on is a step, and not the trembling of somebody who pushes into a corner. Whoever goes faster takes longer steps far more than quicker ones: 2.1 a second at a walk, 2.7 at a run. Uphill they are shorter.
  const treads =
    Math.min(goes, 1.6 * gets) * smooth(0.15, 0.4, gets) * (1 - floats);
  const long = Math.max(0.45, 0.69 * treads ** 0.72) * lerp(1, 0.75, up);
  const isWork = heading.goes && wish.run && (treads > 1 || floats > 0.5);
  const effort =
    at.effort + (Number(isWork) - at.effort) * within(isWork ? 9 : 13, dt);
  const isIn = deep > 1;
  const drying = deep > 0.3 ? 9 : 2.5;
  const wet =
    at.wet + (Number(isIn) - at.wet) * within(isIn ? 1.5 : drying, dt);
  return {
    treads,
    steps: at.steps + (treads * dt) / long,
    breaths: at.breaths + (0.23 + 0.32 * effort) * dt,
    effort,
    wet,
  };
}

/** How steeply it goes up and down ahead, each 0 to 1. */
function climbs({ at, heading, ground, floor }: Moment): {
  readonly up: number;
  readonly down: number;
} {
  const { goes, ux, uz } = heading;
  if (!goes) return { up: smooth(0.08, 0.9, 0), down: smooth(0.08, 0.7, 0) };
  const ahead = ground.floor(at.x + ux * 0.8, at.z + uz * 0.8);
  const climb = (ahead - floor) / 0.8;
  return { up: smooth(0.08, 0.9, climb), down: smooth(0.08, 0.7, -climb) };
}

/** One moment of a person's walk. */
export function step(
  at: Walker,
  wish: Wish,
  dt: number,
  ground: Ground,
  feel: Feel = NATURAL,
): Walker {
  if (!(dt > 0)) return at;
  const moment = momentOf(at, wish, dt, ground);
  const { heading, deep, floats, slope } = moment;
  const { up, down } = climbs(moment);
  const going = { up, deep, wet: at.wet };
  const foot = onFoot(at.pace, wish, heading, going, dt);
  const swum = afloat(at, wish, heading, floats, feel, dt);
  const own: Pace = [
    lerp(foot[0], swum.pace[0], floats),
    lerp(foot[1], swum.pace[1], floats),
  ];
  const slides = at.slides + (slope.hold - at.slides) * within(0.15, dt);
  const { pace, side } = steered(moment, own, slides);
  const now = moved(moment, pace, side);
  const [mx, mz] = [now.x - at.x, now.z - at.z];
  const [far, long] = [Math.hypot(...pace) * dt, Math.hypot(mx, mz)];
  // Whoever is stopped loses the pace they had, and has to gather it again. Whoever slides along something keeps it.
  const keeps = far > 1e-6 ? smooth(0, 0.3, long / far) : 1;
  const held = lerp(1, keeps, within(0.12, dt));
  const eased = within(0.12, dt);
  const gets: Pace = [
    at.gets[0] + (mx / dt - at.gets[0]) * eased,
    at.gets[1] + (mz / dt - at.gets[1]) * eased,
  ];
  const { ux, uz } = heading;
  const gained = Math.min(
    (mx * ux + mz * uz) / dt,
    gets[0] * ux + gets[1] * uz,
  );
  const gathered = Math.hypot(...own);
  const { over, pushes } = climbing(moment, now, gained < 0.3 * gathered);
  const { water, hit, ...body } = standing(moment, now, over, feel);
  const goes = Math.min(gathered, long / dt);
  const { treads, ...rest } = tired(moment, { goes, up }, Math.hypot(...gets));
  const soft = 1 - Math.min(0.5, 0.05 * hit) * (1 - floats);
  const time = at.time + dt;
  const { swims, strokes } = swum;
  const stir = stirOf(treads, down, at.wet, deep);
  const eye = eyeOf(
    {
      ...rest,
      ...now,
      y: body.y + body.dip,
      yaw: wish.yaw,
      time,
      strokes,
      swims,
      treads,
      stir,
      deep,
      water,
    },
    feel,
  );
  return {
    ...now,
    ...body,
    ...rest,
    eye,
    pace: [own[0] * held * soft, own[1] * held * soft],
    gets,
    strokes,
    swims,
    floats,
    slides,
    over,
    pushes,
    time,
  };
}

/** The way a head looks up or down. */
export const LEVEL = -0.04;
/** After somebody was set down with their eyes on something high or low, their head comes back to level within a few steps once they walk on, softly at first. `walked` counts the seconds since. */
export function levelled(
  at: { readonly pitch: number; readonly walked: number },
  dt: number,
): { readonly pitch: number; readonly walked: number } {
  const walked = at.walked + dt;
  const by = within(0.7, dt) * smooth(0, 0.8, walked);
  return { pitch: at.pitch + (LEVEL - at.pitch) * by, walked };
}
