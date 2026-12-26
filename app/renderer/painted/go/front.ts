// Where one comes to stand before a thing, on open ground from where it is seen: before
// its door or its front, or on the side one comes from where it has neither.

import type { Camera } from "@gaia/draw";
import { EYE, type Flat } from "../walk/ground.ts";
import type { Bit, Cell, Chart } from "./chart.ts";
import { type Target, awayFrom, pick } from "./pick.ts";
import { rayThrough } from "./ray.ts";

/** How many meters before a thing one comes to stand, so that it is well in view. */
const STANDS = { walls: 12, crown: 3.8, sign: 5, small: 2.5 } as const;
export function standsBefore({ kind, stature }: Target): number {
  if (kind === "sign") return STANDS.sign;
  return stature === "walls" || stature === "crown"
    ? STANDS[stature]
    : STANDS.small;
}

/** Shares of that distance, and angles aside from the front, the best first. */
const NEARER = [1, 0.8, 0.62] as const;
const ASIDE = [
  0, 0.25, -0.25, 0.5, -0.5, 0.8, -0.8, 1.2, -1.2, 1.8, -1.8, 2.5, -2.5, 3.14,
] as const;
/** Meters round a thing within which something else may hide it. */
const AROUND = 45;
/** What it costs a place that the thing isn't seen from it, more than any detour. */
const HIDDEN = 12;
/** Room that a body has to have at a place, in meters. */
const FREE = 0.05;

export interface Surroundings {
  readonly chart: Chart;
  readonly targets: readonly Target[];
  /** The way out of the door of each house, by its entity. */
  readonly doors: ReadonlyMap<string, Flat>;
  readonly floor: (x: number, z: number) => number;
}

/** The direction in which the front of a thing lies, for somebody who comes from a place. */
function frontOf(
  target: Target,
  from: Flat,
  doors: Surroundings["doors"],
): number {
  const door = target.id === undefined ? undefined : doors.get(target.id);
  const toward = (at: Flat): number =>
    Math.atan2(at.x - target.x, at.z - target.z);
  if (door) return toward(door);
  const hasFront = target.stature === "walls" || target.kind === "sign";
  return hasFront ? target.turn : toward(from);
}

/** The place in a direction at so many meters from the sides of a thing. */
function placeBefore(target: Target, angle: number, meters: number): Flat {
  const [s, c] = [Math.sin(angle), Math.cos(angle)];
  const at = (far: number): Flat => ({
    x: target.x + s * far,
    z: target.z + c * far,
  });
  let far = target.radius * target.scale + standsBefore(target);
  for (let i = 0; i < 4; i++) {
    const { x, z } = at(far);
    far += meters - awayFrom(x, z, target);
  }
  return at(far);
}

/** A place where one could stand, and how much speaks for it. */
interface Offer {
  readonly at: Flat;
  readonly worth: number;
}

/** Places round a thing, the best first unless they are a detour. */
function offersRound(target: Target, front: number, from: Flat): Offer[] {
  return NEARER.flatMap((near) =>
    ASIDE.map((aside) => {
      const meters = standsBefore(target) * near;
      const at = placeBefore(target, front + aside, meters);
      const way = Math.hypot(at.x - from.x, at.z - from.z);
      return { at, worth: -4 * Math.abs(aside) - 8 * (1 - near) - 0.06 * way };
    }),
  );
}

/** Whether a thing is the first that somebody meets who looks at it from a height at a place. */
function isSeen(
  target: Target,
  { x, z }: Flat,
  y: number,
  { targets, floor }: Pick<Surroundings, "floor" | "targets">,
): boolean {
  const middle =
    floor(target.x, target.z) +
    target.height * target.scale * (target.stature === "walls" ? 0.3 : 0.5);
  const [dx, dz] = [x - target.x, z - target.z];
  const far = Math.hypot(dx, dz);
  const eye = {
    at: [x, y, z],
    yaw: Math.atan2(dx, dz),
    pitch: Math.atan2(middle - y, far),
  } as const;
  const ray = rayThrough({ eye, lens: STRAIGHT }, { x: 0.5, y: 0.5 });
  return pick(ray, targets, floor, { reach: far + 5 }) === target;
}

const isOpen = ({ kind, wades, px, pz }: Cell): boolean =>
  kind === "free" && !wades && Math.hypot(px, pz) <= FREE;

/** Finds the place in small pieces. Without any it is the thing itself, and one goes as near as one gets. */
export function* placeToSee(
  target: Target,
  from: Flat,
  { chart, targets, doors, floor }: Surroundings,
): Bit<Flat> {
  const isNear = ({ x, z }: Target): boolean =>
    Math.hypot(x - target.x, z - target.z) < AROUND;
  const around = { targets: targets.filter(isNear), floor };
  let best: Offer | undefined;
  const front = frontOf(target, from, doors);
  for (const { at, worth } of offersRound(target, front, from)) {
    yield;
    if (best && worth + 0.01 < best.worth) continue;
    const cell = yield* chart.ask(at.x, at.z);
    if (!isOpen(cell)) continue;
    const isHidden = !isSeen(target, at, cell.y + EYE, around);
    const own = worth - (isHidden ? HIDDEN : 0);
    if (!best || own > best.worth) best = { at, worth: own };
  }
  return best?.at ?? target;
}

/** Only the middle of the picture is asked for, so its form doesn't matter. */
const STRAIGHT: Camera["lens"] = {
  upright: 0.6,
  near: 0.1,
  far: 1000,
  width: 1,
  height: 1,
  fine: 1,
};
