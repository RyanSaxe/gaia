// How a body gathers pace and loses it, on foot and in the water.

import { lerp, smooth } from "@gaia/numbers";
import type { Feel } from "./feel.ts";

/** What a person wants. `ahead` and `aside` run from -1 to 1. */
export interface Wish {
  readonly yaw: number;
  readonly ahead: number;
  readonly aside: number;
  readonly run: boolean;
  /** The pace of somebody who is led along a way, in meters a second. */
  readonly pace?: number;
  /** Whether they mean to climb over what comes next, and need not push against it first. */
  readonly climbs?: boolean;
}

/** Faster than people are, who walk briskly at 1.7 m a second: in a wide world a walk has to get somewhere. */
export const PACE = { walk: 4, run: 9 } as const;
/** At most so many meters a second faster each second, and the seconds in which most of the rest follows. */
const GATHER = { most: 8, rest: 0.32 } as const;
const SETTLE = { most: 12, rest: 0.22 } as const;
/** The same for somebody whose wish has weight of its own already: the body goes along with it closely, or it would be carried out of every bend. */
const LED = { most: 40, rest: 0.07 } as const;
/** A stroke: how long it takes, in seconds, and how hard it drives. */
const STROKE = {
  swim: { long: 1.9, drive: 2.05 },
  race: { long: 1.25, drive: 5 },
} as const;
/** The part of a stroke that pulls. */
const PULL = 0.38;
/** Water holds a body back by DRAG times its pace squared and CLING times its pace. */
const DRAG = 0.35;
const CLING = 0.2;

export type Pace = readonly [vx: number, vz: number];

/** How far something that nears its goal within `rest` seconds has come after `dt`. */
export const within = (rest: number, dt: number): number =>
  1 - Math.exp(-dt / rest);

/** A wish as a direction over the ground. */
export interface Heading {
  readonly goes: boolean;
  readonly ux: number;
  readonly uz: number;
  /** The share of the full pace: less to the side and least backward. */
  readonly share: number;
}

export function headingOf({ yaw, ahead, aside }: Wish): Heading {
  const long = Math.hypot(ahead, aside);
  const l = long || 1;
  const goes = Math.min(1, long) > 0.05;
  const share =
    Math.min(1, long) *
    (1 - 0.4 * Math.max(0, -ahead / l) - 0.15 * Math.abs(aside / l));
  if (!goes) return { goes, ux: 0, uz: 0, share };
  const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
  return {
    goes,
    ux: (-sin * ahead + cos * aside) / l,
    uz: (-cos * ahead - sin * aside) / l,
    share,
  };
}

/** What slows a walker down. */
export interface Going {
  /** How steeply it goes up, 0 to 1. */
  readonly up: number;
  /** How deep the water is, in meters. */
  readonly deep: number;
  /** How heavy with water they are, 0 to 1. */
  readonly wet: number;
}

/** Pace on foot, on its way from what it is to what is wanted. */
export function onFoot(
  [vx, vz]: Pace,
  wish: Wish,
  { ux, uz, share }: Heading,
  { up, deep, wet }: Going,
  dt: number,
): Pace {
  const full = wish.pace ?? (wish.run ? PACE.run : PACE.walk);
  const pace =
    share *
    full *
    lerp(1, 0.5, up) *
    lerp(1, 0.34, smooth(0.08, 1.2, deep)) *
    lerp(1, 0.78, wet);
  const [tx, tz] = [ux * pace, uz * pace];
  const [dx, dz] = [tx - vx, tz - vz];
  const l = Math.hypot(dx, dz);
  if (l === 0) return [vx, vz];
  const isFaster = Math.hypot(tx, tz) > Math.hypot(vx, vz);
  const own = isFaster ? GATHER : SETTLE;
  const { most, rest } = wish.pace === undefined ? own : LED;
  const by = Math.min(within(rest, dt), (most * dt) / l);
  return [vx + dx * by, vz + dz * by];
}

/** How somebody swims: from 0 to 1 how much, and the strokes swum. */
export interface Swimming {
  readonly swims: number;
  readonly strokes: number;
}

/** How hard an arm pulls at a moment of its stroke. Over a whole stroke this comes to 1. */
function pulls(stroke: number): number {
  const t = (stroke % 1) / PULL;
  return t < 1 ? (2 / PULL) * Math.sin(Math.PI * t) ** 2 : 0;
}

/** Afloat each stroke pulls and then lets go, and the water takes the pace away again. */
export function afloat(
  was: Swimming & { readonly pace: Pace },
  wish: Wish,
  { goes, ux, uz, share }: Heading,
  floats: number,
  feel: Feel,
  dt: number,
): Swimming & { readonly pace: Pace } {
  const { long, drive: full } = wish.run ? STROKE.race : STROKE.swim;
  const swims =
    was.swims +
    ((goes ? floats : 0) - was.swims) * within(goes ? 0.25 : 0.7, dt);
  const isAnew = goes && was.swims < 0.05 && was.strokes % 1 > 0.2;
  const begun = isAnew ? Math.ceil(was.strokes) : was.strokes;
  const isSwimming = goes || was.swims > 0.05;
  const strokes = begun + (isSwimming ? (floats * dt) / long : 0);
  const drive = goes ? share * full * lerp(1, pulls(begun), feel.pull) : 0;
  const [vx, vz] = was.pace;
  const keeps = 1 / (1 + (DRAG * Math.hypot(vx, vz) + CLING) * dt);
  const pace: Pace = [
    (vx + ux * drive * dt) * keeps,
    (vz + uz * drive * dt) * keeps,
  ];
  return { swims, strokes, pace };
}
