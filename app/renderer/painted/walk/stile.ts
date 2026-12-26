// The way over something low: a fence, a wall of a garden, a trough. Only things are
// climbed over and never the land.

import {
  type Flat,
  type Ground,
  LOW,
  STEEP,
  STEP,
  type Way,
  hasRoom,
  slopeAt,
} from "./ground.ts";

export interface Stile extends Way {
  /** How high the feet have to go. */
  readonly high: number;
  /** How many meters are left of how many. */
  readonly left: number;
  readonly long: number;
  /** Whether the body is above it yet. */
  readonly on: boolean;
}

/** Nothing deeper than this is climbed over, in meters. */
const BROAD = 4;
/** How high the feet can go. */
const REACH = LOW - STEP;
/** Where something higher stands behind it, there may be a way over its shoulder. */
const TURNS = [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2];

/** How high something is: the least from which a body has room above it. */
function heightAt(ground: Ground, [x, z]: readonly [number, number]): number {
  let [low, high] = [0, REACH];
  for (let k = 0; k < 4; k++) {
    const h = (low + high) / 2;
    if (hasRoom(ground, x, z, h)) high = h;
    else low = h;
  }
  return high;
}

/** The way over what stands before a body that wants to go along `way`, if it is low enough all the way and has free ground behind it. All the ground under the way has to be such as holds whoever walks there, and rise no faster. */
function straightOver(ground: Ground, at: Flat, way: Way): Stile | undefined {
  const { dx, dz } = way;
  const foot = ground.floor(at.x, at.z);
  const place = (s: number): readonly [number, number] => [
    at.x + dx * s,
    at.z + dz * s,
  ];
  const isOpen = (s: number): boolean =>
    hasRoom(ground, ...place(s), REACH) &&
    ground.floor(...place(s)) - foot <= STEEP[0] * s + 0.1 &&
    slopeAt(ground, ...place(s)).hold === 0;
  let met = 0;
  for (let s = 0.15; s < BROAD; s += 0.15) {
    if (!isOpen(s)) return undefined;
    if (!hasRoom(ground, ...place(s))) met ||= s;
    else if (met > 0) {
      const high = heightAt(ground, place((met + s) / 2)) + STEP;
      // Up there the head needs room as well, under eaves and boughs.
      for (let q = 0; q < s; q += 0.3) {
        if (!hasRoom(ground, ...place(q), high)) return undefined;
      }
      return { high, dx, dz, left: s, long: s, on: false };
    }
  }
  return undefined;
}

export function stileBefore(
  ground: Ground,
  at: Flat,
  { dx, dz }: Way,
): Stile | undefined {
  for (const turn of TURNS) {
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    const way = { dx: dx * c - dz * s, dz: dz * c + dx * s };
    const found = straightOver(ground, at, way);
    if (found) return found;
  }
  return undefined;
}

/** What is left of the way over something after a body has moved, or nothing when it ends. Whoever only brushed the thing was never above it, so the way itself has an end as well. */
export function goneOver(
  over: Stile,
  [mx, mz]: readonly [number, number],
  isFree: boolean,
): Stile | undefined {
  const left = over.left - mx * over.dx - mz * over.dz;
  if (left < -0.5 || left > over.long + 0.5) return undefined;
  if (isFree && (over.on || left <= 0)) return undefined;
  return { ...over, left, on: over.on || !isFree };
}
