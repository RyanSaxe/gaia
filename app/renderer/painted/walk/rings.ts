// The rings that a body makes in the water.

import { smooth } from "@gaia/numbers";
import type { Ground } from "./ground.ts";
import type { Wish } from "./pace.ts";
import type { Walker } from "./walker.ts";

export interface Ring {
  readonly x: number;
  readonly z: number;
  /** 0 to 1. */
  readonly strength: number;
}

/** Shallower water than this shows no ring, in meters. */
const FILM = 0.06;
/** The part of a stroke after which the hand goes in. */
export const DIPS_IN = 0.12;
/** Somebody who floats and does nothing still stirs the water every so many seconds. */
export const BOBS = 3.1;

/** Whether a count has come to its next whole number. */
const isNext = (before: number, after: number): boolean =>
  Math.floor(after) > Math.floor(before);
/** Which foot or hand it is. */
const side = (count: number): number => (Math.floor(count) % 2 === 0 ? -1 : 1);

/** The ring that a body has just made, if it has: one with every stroke, where the hand goes in, a small one with every step in the shallows, and one where it falls in. */
export function ringOf(
  was: Walker,
  now: Walker,
  { yaw, run }: Wish,
  ground: Ground,
): Ring | undefined {
  const floor = ground.floor(now.x, now.z);
  const water = ground.water(now.x, now.z, floor);
  const deep = water === undefined ? 0 : water - floor;
  if (deep < FILM) return undefined;
  const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
  const at = (ahead: number, aside: number, strength: number): Ring => ({
    x: now.x - sin * ahead + cos * aside,
    z: now.z - cos * ahead - sin * aside,
    strength,
  });
  if (now.dips < was.dips - 0.08) return at(0.2, 0, 1);
  if (now.floats <= 0.5) {
    if (!isNext(was.steps, now.steps)) return undefined;
    const strength = 0.35 + 0.35 * smooth(0.1, 0.8, deep);
    return at(0.3, 0.14 * side(now.steps), strength);
  }
  if (now.swims > 0.05) {
    const hands = now.strokes + 1 - DIPS_IN;
    if (!isNext(was.strokes + 1 - DIPS_IN, hands)) return undefined;
    return at(0.75, 0.38 * side(hands), run ? 1 : 0.75);
  }
  return isNext(was.time / BOBS, now.time / BOBS)
    ? at(0.35, 0, 0.3)
    : undefined;
}
