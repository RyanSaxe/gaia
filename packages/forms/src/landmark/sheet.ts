// Walls and roofs as sheets. A sheet gives a place for every t and v: t runs from
// 0 to 1 from left to right as seen from outside, and v runs up it in meters. Walls
// are cut by fields: where one is above zero there is stone, so one cut makes
// doors, windows, breaches and the broken top of a ruin.

import {
  TAU,
  type Vec3,
  along,
  clamp,
  cross,
  drawsFrom,
  fbm,
  lerp,
  noise,
  smooth,
  sub,
} from "@gaia/numbers";
import { UP, wobble } from "../beds/chance.ts";
import { placeIn } from "../home/space.ts";
import { normalized } from "../paint/turns.ts";
import { Matrix4, Vector3 } from "../three.ts";

/** What stones can be laid on. */
export interface Face {
  /** Whether it runs all the way round and meets itself. */
  readonly isClosed: boolean;
  /** How long it is at a height, in meters. */
  long(v: number): number;
  at(t: number, v: number): Vec3;
  normal(t: number, v: number): Vec3;
}

export interface Sheet extends Face {
  readonly frame: Matrix4;
  readonly low: number;
  readonly high: number;
  /** Whether it is known how far it is from its axis, and how far that is. */
  readonly isRound: boolean;
  radius(v: number): number;
  /** Finds t and v again. */
  find(p: Vec3): readonly [t: number, v: number];
  /** A frame on it: x along it, y up and z out of it. */
  frameAt(t: number, v: number, out?: number): Matrix4;
}

/** A number for each place on a wall. Where it is said to be room, that is the meters to an edge, below zero where there is no wall. */
export type Field = (t: number, v: number) => number;

/** The outline of something round, from its foot up. */
export type Profile = readonly (readonly [radius: number, height: number])[];

interface Shape {
  /** A place of it in its own frame. */
  readonly at: (t: number, v: number) => Vec3;
  readonly low: number;
  readonly high: number;
  readonly long: (v: number) => number;
  readonly isClosed: boolean;
  readonly find: (p: Vec3) => readonly [t: number, v: number];
  readonly radius?: (v: number) => number;
}

/** Any sheet that is given by its own function, such as a roof. */
export function sheetOf(frame: Matrix4, shape: Shape): Sheet {
  const back = frame.clone().invert();
  const { low, high, long, isClosed, radius } = shape;
  const at = (t: number, v: number): Vec3 => placeIn(frame, ...shape.at(t, v));
  const normal = (t: number, v: number): Vec3 => {
    const a = sub(at(t + 0.004, v), at(t - 0.004, v));
    const above = at(t, Math.min(high, v + 0.03));
    return normalized(cross(a, sub(above, at(t, Math.max(low, v - 0.03)))));
  };
  return {
    frame,
    low,
    high,
    long,
    isClosed,
    isRound: radius !== undefined,
    radius: radius ?? ((): number => Infinity),
    at,
    normal,
    find: (p) => shape.find(placeIn(back, ...p)),
    frameAt: (t, v, out = 0): Matrix4 => {
      const n = normal(t, v);
      const z = normalized([n[0], 0, n[2]]);
      const basis = [cross(UP, z), UP, z].map((a) => new Vector3(...a));
      return new Matrix4()
        .makeBasis(...(basis as [Vector3, Vector3, Vector3]))
        .setPosition(...along(at(t, v), z, out));
    },
  };
}

/** Eases from one radius of a profile to the next. */
const easedBy =
  (profile: Profile) =>
  (y: number): number => {
    const next = profile.findIndex(([, high]) => y <= high);
    const last = profile.at(-1) as Profile[number];
    if (next <= 0) return (next < 0 ? last : (profile[0] as typeof last))[0];
    const [a, y0] = profile[next - 1] as Profile[number];
    const [b, y1] = profile[next] as Profile[number];
    const k = (y - y0) / Math.max(1e-6, y1 - y0);
    const isShort = y1 - y0 < 0.5;
    return lerp(a, b, isShort ? k : smooth(0, 1, k) * 0.5 + k * 0.5);
  };

interface Round {
  readonly seed: number;
  /** How far it is from perfectly round. */
  readonly uneven?: number;
  /** Where it begins, as an angle from the way it faces, and how much of a whole turn it takes. */
  readonly from?: number;
  readonly sweep?: number;
}

/** A round wall. At t = 0 it faces along the z of its frame. */
export function drumOf(
  frame: Matrix4,
  profile: Profile,
  { seed, uneven = 0.012, from = 0, sweep = 1 }: Round,
): Sheet {
  const radius = easedBy(profile);
  const reach = (a: number, y: number): number =>
    radius(y) *
    (1 +
      uneven *
        (noise(Math.cos(a) * 1.7 + seed, Math.sin(a) * 1.7 + y * 0.22) - 0.5) *
        2);
  return sheetOf(frame, {
    at: (t, y) => {
      const a = from + t * TAU * sweep;
      const q = reach(a, y);
      return [Math.sin(a) * q, y, Math.cos(a) * q];
    },
    low: (profile[0] as Profile[number])[1],
    high: (profile.at(-1) as Profile[number])[1],
    long: (y) => TAU * sweep * radius(y),
    isClosed: sweep === 1,
    find: ([x, y, z]) => [turnOf(Math.atan2(x, z) - from) / sweep, y],
    radius,
  });
}

/** A straight wall that stands at the origin of its frame and faces along its z. */
export const flatOf = (
  frame: Matrix4,
  wide: number,
  low: number,
  high: number,
  seed: number,
): Sheet =>
  sheetOf(frame, {
    at: (t, y) => [
      (t - 0.5) * wide,
      y,
      0.05 * (noise(t * wide * 0.5 + seed, y * 0.4) - 0.5),
    ],
    low,
    high,
    long: () => wide,
    isClosed: false,
    find: ([x, y]) => [x / wide + 0.5, y],
  });

/** The place in a turn, from 0 to 1. */
export const turned = (t: number): number => ((t % 1) + 1) % 1;
/** The same for an angle from the way it faces. */
export const turnOf = (angle: number): number => turned(angle / TAU);

/** The way along a sheet at a place, by the two places `step` before and after it. */
export function wayAlong(face: Face, t: number, v: number, step: number): Vec3 {
  const before = face.at(Math.max(0, t - step), v);
  return normalized(sub(face.at(Math.min(1, t + step), v), before));
}

/** The ground plan of a sheet in meters, for a pattern that runs round it without a seam. */
export function planOn(
  sheet: Pick<Face, "isClosed">,
  t: number,
  long: number,
): readonly [x: number, z: number] {
  if (!sheet.isClosed) return [t * long, 0];
  return [Math.cos(t * TAU) * long * 0.16, Math.sin(t * TAU) * long * 0.16];
}

/** An opening in a wall: its middle and its foot, and how wide and high it is. */
export interface Opening {
  readonly t: number;
  readonly v: number;
  readonly w: number;
  readonly h: number;
  readonly isArched: boolean;
  /** What fills it. A bare one is only an arch of stone, and a niche is a blind arch with a small window at its heart. */
  readonly kind: "window" | "slit" | "door" | "bare" | "niche";
  /** Whether a doorway is built out before it. */
  readonly hasPortal?: boolean;
}

/** Meters from a place on a wall to the edge of an opening, below zero inside it. */
export function awayFrom(
  sheet: Sheet,
  { t: middle, v: foot, w, h, isArched }: Opening,
  t: number,
  v: number,
  grow: number,
): number {
  const off = Math.max(foot - v, v - foot - h);
  // Far above or below it is near enough for anyone who asks.
  if (off > 2.5) return off - grow;
  let d = t - middle;
  if (sheet.isClosed) d -= Math.round(d);
  const x = Math.abs(d) * sheet.long(foot + h / 2);
  const y = v - foot;
  const spring = h - w / 2;
  if (isArched && y > spring) {
    return Math.hypot(x, y - spring) - w / 2 - grow;
  }
  return Math.max(x - w / 2, y - h, -y) - grow;
}

/** How high something stands at each place round it. */
export type Top = (t: number) => number;

interface Breaking {
  /** Where the one great breach is, and how much of the wall it takes. */
  readonly breach: number;
  readonly wide?: number;
  /** How high a course is, and how long a block. */
  readonly course?: number;
  readonly block?: number;
}

/**
 * The broken top of a wall: a long fall into one great breach and up again, in steps
 * of stones of many sizes. Nothing stands higher above its neighbors than three
 * times its own width, because a thinner piece would have fallen long ago.
 */
export function brokenTop(
  sheet: Pick<Sheet, "isClosed" | "long" | "high">,
  seed: number,
  low: number,
  high: number,
  { breach, wide = 0.2, course = 0.42, block = 0.9 }: Breaking,
): Top {
  const { isClosed } = sheet;
  const at = (t: number): number => {
    const a = t * TAU;
    const x = isClosed ? Math.cos(a) * 0.95 : t * 2.6;
    const z = isClosed ? Math.sin(a) * 0.95 : 0;
    const n = fbm(x + seed, z + seed * 0.37, 2);
    let d = Math.abs(t - breach);
    if (isClosed) d = Math.min(d, 1 - d);
    const gap = 1 - smooth(wide * 0.2, wide * 1.1, d + (n - 0.5) * 0.12);
    return lerp(
      lerp(low, high, smooth(0.3, 0.68, n)),
      low * 0.35 + 0.15 * high * n,
      gap,
    );
  };
  const long = sheet.long(sheet.high * 0.5);
  const count = Math.max(24, Math.min(220, Math.round(long / 0.16)));
  const draw = drawsFrom(seed * 7 + 3);
  const heights: number[] = [];
  // Stones of unequal length, each at the height of the course it was laid in.
  while (heights.length < count) {
    const share = (block * (0.45 + 1.1 * draw())) / long;
    const n = Math.max(2, Math.round(share * count));
    const middle = (heights.length + n / 2) / count;
    const v = at(middle) + wobble(draw, course) * 1.5;
    for (let k = 0; k < n && heights.length < count; k++) {
      heights.push(Math.round(v / course) * course + wobble(draw, 0.04));
    }
  }
  return steady(heights, long, isClosed);
}

/** Takes down whatever stands higher than its width allows, from heights along a wall. */
function steady(
  heights: readonly number[],
  long: number,
  isClosed: boolean,
): Top {
  const count = heights.length;
  const get = (of: readonly number[], i: number): number =>
    of[isClosed ? (i + 4 * count) % count : clamp(i, 0, count - 1)] as number;
  const about = (
    of: readonly number[],
    k: number,
    pick: (a: number, b: number) => number,
    first: number,
  ): number[] =>
    of.map((_, i) => {
      let best = first;
      for (let j = -k; j <= k; j++) best = pick(best, get(of, i + j));
      return best;
    });
  const out = [...heights];
  for (let w = 0.4; w < Math.min(long * 0.4, 5); w *= 1.45) {
    const k = Math.max(1, Math.round((w / long) * count * 0.5));
    const low = about(heights, k, Math.min, 1e9);
    const open = about(low, k, Math.max, -1e9);
    for (let i = 0; i < count; i++) {
      out[i] = Math.min(out[i] as number, (open[i] as number) + w * 1.1);
    }
  }
  return (t) => {
    const x = (isClosed ? turned(t) : clamp(t)) * count - 0.5;
    const i = Math.floor(x);
    return lerp(get(out, i), get(out, i + 1), smooth(0.1, 0.9, x - i));
  };
}

/** The broken top of a wall that stands on another broken wall: only what still has the lower one under it. */
export const standingOn = (
  sheet: Sheet,
  isHeld: (t: number) => boolean,
  top: Top,
): Top =>
  steady(
    Array.from({ length: 200 }, (_, i) => {
      const t = i / 200 + 0.0025;
      return isHeld(t) ? Math.max(-0.3, top(t)) : -0.5;
    }),
    sheet.long(sheet.high * 0.5),
    true,
  );
