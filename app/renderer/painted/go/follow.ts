// How somebody goes along a way that was found: they see a bend coming and slow down for
// it, take it in a curve, run where it is far, and let the last steps run out. The body
// has a course of its own that only turns as fast as a body can, and a pace that is
// planned ahead, so neither ever jumps, whatever the way does or if it is another one all
// at once. This only wishes; the body stays the walk's own.

import { clamp, lerp, smooth } from "@gaia/numbers";
import type { Flat } from "../walk/ground.ts";
import type { Walker } from "../walk/walker.ts";
import type { Tight } from "./chart.ts";
import type { Way } from "./way.ts";

/** Meters a second for a few steps and for a long way, a little more than by key, since nobody holds a key down for it, and the two lengths of way between which it grows. */
export const PACES = { short: 4.8, long: 10, from: 7, to: 22 } as const;
/** Meters between two points of a way that is gone. */
const STEP = 0.4;
/** How hard a body leans into a bend, gathers pace and loses it, in meters a second each second. */
const LEAN = 12;
const GATHERS = 8;
const BRAKES = 5.8;
/** The slowest one goes through a bend, however sharp it is: nobody stops at a gate. */
const LEAST = 2.2;
/** How fast one climbs over something low, and goes where there is little room to both sides, or hardly any. */
const CLIMBS = 2.4;
const NARROW = 6;
const SQUEEZE = 3.3;
/** The seconds without getting on after which somebody is stuck, and without getting nearer, whatever they do. Climbing over a wall takes less. */
const PATIENCE = 1.4;
const LOST = 4;
/** The seconds until the body has come round to where one steers it. */
const LAG = 0.2;
/** Course and pace are worked out in moments this short, in seconds, so that they don't depend on the pictures. */
const MOMENT = 0.004;

export interface Going {
  /** The way in equal steps, and how fast its bends let one be at each of them. */
  readonly points: readonly Flat[];
  readonly most: readonly number[];
  /** How many meters along the way something low is climbed over. */
  readonly climbs: readonly number[];
  /** How far along one is, in meters. */
  readonly at: number;
  /** How fast one goes where nothing is in the way, in meters a second. 0: one waits to be told the way. */
  readonly cruise: number;
  /** The direction the body goes in, and how fast that turns. Undefined until somebody has set off. */
  readonly course: number | undefined;
  readonly swing: number;
  /** The pace it wants, and how fast that grows. */
  readonly pace: number;
  readonly push: number;
  /** The seconds since one last got on, and since one was nearer than ever before. */
  readonly halts: number;
  readonly since: number;
}

/** What to wish for now. */
export interface Lead {
  readonly on: Going;
  readonly yaw: number;
  readonly pace: number;
  readonly climbs: boolean;
  /** The direction the eye would look by itself, if any. */
  readonly look?: number;
  /** Meters to go. */
  readonly left: number;
  readonly isThere: boolean;
  readonly isStuck: boolean;
  /** Whether one has been carried so far off that the way has to be found again from here. */
  readonly isAstray: boolean;
}

export const wrap = (angle: number): number =>
  Math.atan2(Math.sin(angle), Math.cos(angle));
export const gap = (a: Flat, b: Flat): number =>
  Math.hypot(a.x - b.x, a.z - b.z);
/** The yaw of somebody who looks from a to b. */
export const bearing = (a: Flat, b: Flat): number =>
  Math.atan2(a.x - b.x, a.z - b.z);
const between = (a: Flat, b: Flat, t: number): Flat => ({
  x: a.x + (b.x - a.x) * t,
  z: a.z + (b.z - a.z) * t,
});
export const speedOf = ({ gets }: Walker): number => Math.hypot(...gets);

/** A way in equal steps, and its length. */
function paced(corners: readonly Flat[]): {
  readonly points: readonly Flat[];
  readonly long: number;
} {
  const points: Flat[] = [corners[0] as Flat];
  let long = 0;
  for (const [k, b] of corners.slice(1).entries()) {
    const a = corners[k] as Flat;
    const side = gap(a, b);
    while (long + side >= STEP * points.length) {
      points.push(between(a, b, (STEP * points.length - long) / side));
    }
    long += side;
  }
  const end = corners.at(-1) as Flat;
  if (gap(points.at(-1) as Flat, end) > 0.05) points.push(end);
  return { points, long };
}

/** How fast each bend can be taken. How sharply it bends is felt over a stride to both sides. Where a circle of that bend asks for more than a body leans, one is slower. */
function bends(points: readonly Flat[]): number[] {
  const STRIDE = 2;
  const last = points.length - 1;
  return points.map((p, k) => {
    if (k < 1 || k >= last) return Infinity;
    const a = points[Math.max(0, k - STRIDE)] as Flat;
    const b = points[Math.min(last, k + STRIDE)] as Flat;
    const turn = Math.abs(wrap(bearing(a, p) - bearing(p, b)));
    const bend = turn / ((gap(a, p) + gap(p, b)) / 2);
    return Math.max(LEAST, Math.sqrt(LEAN / Math.max(1e-3, bend)));
  });
}

const narrowness = (at: Flat, tight: readonly Tight[]): number =>
  tight
    .filter((place) => gap(place, at) < 0.6)
    .reduce(
      (most, { air }) => Math.min(most, air < 0.2 ? SQUEEZE : NARROW),
      Infinity,
    );

/** Which of some points lies nearest to a place. */
const nearestTo = (place: Flat, points: readonly Flat[]): number =>
  points.reduce(
    (best, p, k) =>
      gap(p, place) < gap(points[best] as Flat, place) ? k : best,
    0,
  );

/** Begins a way. Whoever is already on one goes over to it with the course and the pace they have. Who hurries takes the long pace however short it is. */
export function onTheWay(
  { points: corners, climbs, tight }: Way,
  walker: Walker,
  was?: Going,
  isHurry = false,
): Going {
  const { points, long } = paced(corners);
  const over = climbs.map((place) => STEP * nearestTo(place, points));
  const most = bends(points).map((bend, k) => {
    const isOver = over.some((place) => Math.abs(place - STEP * k) < 1);
    const narrow = narrowness(points[k] as Flat, tight);
    return Math.min(bend, isOver ? CLIMBS : Infinity, narrow);
  });
  const goes = speedOf(walker);
  const [gx, gz] = walker.gets;
  const far = isHurry ? 1 : smooth(PACES.from, PACES.to, long);
  const course = goes > 0.5 ? Math.atan2(-gx, -gz) : undefined;
  const { swing, pace, push } = was ?? { swing: 0, pace: goes, push: 0 };
  return {
    points,
    most,
    climbs: over,
    at: 0,
    cruise: lerp(PACES.short, PACES.long, far),
    course: was?.course ?? course,
    swing,
    pace,
    push,
    halts: 0,
    since: 0,
  };
}

/** A way that is measured in meters. */
class Path {
  readonly #points: readonly Flat[];
  readonly long: number;

  constructor(points: readonly Flat[]) {
    this.#points = points;
    const [a, b] = points.slice(-2) as [Flat, Flat];
    this.long = (points.length - 2) * STEP + gap(a, b);
  }

  at(meters: number): Flat {
    const last = this.#points.length - 1;
    const f = clamp(meters / STEP, 0, last);
    const i = Math.min(last - 1, Math.floor(f));
    const [a, b] = [this.#points[i] as Flat, this.#points[i + 1] as Flat];
    return between(a, b, f - i);
  }

  /** Which way it leads there. */
  course(meters: number): number {
    const from = this.at(Math.min(this.long - STEP, meters - STEP));
    return bearing(from, this.at(Math.max(STEP, meters + STEP)));
  }

  /** The nearest place not far ahead, and how far off it is. Going back along the way counts for nothing. */
  nearest(
    from: number,
    place: Flat,
  ): { readonly at: number; readonly off: number } {
    let [at, off] = [from, gap(this.at(from), place)];
    const end = Math.min(this.long, from + 5) + STEP / 2;
    for (let s = from + STEP / 2; s < end; s += STEP / 2) {
      const d = gap(this.at(s), place);
      if (d < off) [at, off] = [Math.min(this.long, s), d];
    }
    return { at, off };
  }
}

/** Where somebody is on their way. */
interface Place {
  readonly path: Path;
  readonly walker: Walker;
  readonly speed: number;
  /** Meters along the way, beside it and to go. */
  readonly at: number;
  readonly off: number;
  readonly left: number;
}

/** The course one steers: the direction the way will have when the body gets round to it, and back to it by as much as one is beside it. */
function steers({ cruise, course }: Going, place: Place): number | undefined {
  const { path, walker, speed, at, off, left } = place;
  if (left <= 0.6 || (cruise === 0 && off >= 1.3)) return course;
  const here = path.at(at);
  const ahead = path.course(at);
  const beside =
    (walker.x - here.x) * Math.cos(ahead) -
    (walker.z - here.z) * Math.sin(ahead);
  const back = Math.atan((3 * beside) / (0.8 + 0.5 * speed));
  return wrap(path.course(at + LAG * speed) + back);
}

/** The pace that the bends ahead, the end and the turning still to do allow, each seen as early as it takes to slow down for it. */
function allowed(
  { most, cruise, pace }: Going,
  { at, off, left, speed }: Place,
  turning: number,
  faces: number,
): number {
  const end = Math.max(0, left - 0.12 * speed);
  let may = Math.min(cruise, Math.sqrt(1.3 * BRAKES * end));
  const sees = (pace * pace) / (1.4 * BRAKES) + 1;
  let far = 0;
  for (const bend of most.slice(Math.floor(at / STEP))) {
    if (far >= sees) break;
    const slows = 1.4 * BRAKES * Math.max(0, far - 0.12 * pace);
    may = Math.min(may, Math.sqrt(bend ** 2 + slows));
    far += STEP;
  }
  // Beside the way nobody knows what stands there.
  if (off > 0.45) may = Math.min(may, 4.2);
  may *= 1 - 0.75 * clamp((turning - 0.5) / 1.3);
  return may * (1 - 0.55 * clamp((Math.abs(faces) - 1) / 1.4));
}

/** One moment on the way. `faces` is how far the head still has to turn, for whoever does not look aside on their own: they come round first and set off meanwhile. */
export function along(on: Going, walker: Walker, dt: number, faces = 0): Lead {
  if (on.points.length < 2) {
    return {
      on,
      yaw: 0,
      pace: 0,
      climbs: false,
      left: 0,
      isThere: true,
      isStuck: false,
      isAstray: false,
    };
  }
  const path = new Path(on.points);
  const speed = speedOf(walker);
  const { at, off } = path.nearest(on.at, walker);
  // A hand's width beside the goal is there as well.
  const left = path.long - at + (off > 0.8 ? off : 0);
  const place = { path, walker, speed, at, off, left };
  const want = steers(on, place) ?? 0;
  const next = moved(on, place, { want, faces, dt });
  const { course, pace, halts, since } = next;
  const gaze = path.at(at + Math.max(4, 1.1 * speed));
  return {
    on: { ...next, course: wrap(course) },
    yaw: course,
    pace,
    climbs: on.climbs.some((over) => over > at - 0.6 && over < at + 1.4),
    ...(left > 1.5 && { look: bearing(walker, gaze) }),
    left,
    isThere: left < 0.12 + 0.12 * speed && pace < 0.9,
    isStuck: halts > PATIENCE || since > LOST,
    isAstray: off > 1.3 && !walker.over,
  };
}

/** Course and pace after a moment. */
function moved(
  on: Going,
  place: Place,
  {
    want,
    faces,
    dt,
  }: { readonly want: number; readonly faces: number; readonly dt: number },
): Going & { readonly course: number } {
  const { walker, speed, at } = place;
  const parts = Math.max(1, Math.ceil(dt / MOMENT));
  const h = dt / parts;
  let { course = want, swing, pace, push } = on;
  const leans = Math.min(4.5, (1.6 * LEAN) / Math.max(1.2, speed));
  for (let k = 0; k < parts; k++) {
    const pull = clamp(wrap(want - course) * 9, -leans, leans);
    swing += (pull - swing) * 30 * h;
    course += swing * h;
  }
  const may = allowed(on, place, Math.abs(wrap(want - course)), faces);
  for (let k = 0; k < parts; k++) {
    const wish = clamp((may - pace) * 6, -1.5 * BRAKES, GATHERS);
    push += (wish - push) * 11 * h;
    pace = Math.max(0, pace + push * h);
  }
  const [gx, gz] = walker.gets;
  const gains = -(gx * Math.sin(course) + gz * Math.cos(course));
  const isOn =
    walker.over !== undefined ||
    gains > Math.min(0.5, 0.3 * pace) ||
    pace < 0.4;
  const halts = isOn ? 0 : on.halts + dt;
  const since = at > on.at + 1e-3 ? 0 : on.since + dt;
  return { ...on, at, course, swing, pace, push, halts, since };
}

/** What somebody who is on a way still goes of it when they are called elsewhere: as far as they need to slow down for a sharp turn, since of this way they know that nothing stands on it. */
export function runsOut({ at, points }: Going, speed: number): readonly Flat[] {
  const slows = (speed * speed - 9) / (2 * BRAKES);
  const from = Math.floor(at / STEP);
  const to = Math.min(
    points.length - 1,
    Math.ceil((at + Math.max(0.45 * speed, slows)) / STEP),
  );
  return points.filter(
    (_, k) => k >= from && k <= to && ((to - k) % 4 === 0 || k === from),
  );
}

/** How the turn of a head gathers and ebbs, and the fastest that a person likes to look round: 72 degrees a second. */
const SOFT = 2.6;
const FASTEST = 1.26;

/** A head on its way to a direction that is `off` radians aside, turning at `rate` radians a second. */
export function headToward(
  was: number,
  off: number,
  dt: number,
): { readonly rate: number; readonly by: number } {
  let [rate, by] = [was, 0];
  const parts = Math.max(1, Math.ceil(dt / MOMENT));
  const h = dt / parts;
  for (let k = 0; k < parts; k++) {
    const pull = clamp(((off - by) * SOFT) / 2, -FASTEST, FASTEST);
    rate += (pull - rate) * 2 * SOFT * h;
    by += rate * h;
  }
  return { rate, by };
}
