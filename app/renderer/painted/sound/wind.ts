// The wind as one hears it: how it streams by the ear, how it bends grass, and how dry
// grass hisses in it.

import { clamp, smooth } from "@gaia/numbers";
import { type Gusts, WIND, gustAt } from "./gust.ts";
import type { Places } from "./places.ts";
import { WIDE } from "../../../builder/earshot.ts";
import { decibels, loud } from "./space.ts";

export type WindSound = "soft" | "swish" | "dry";
export interface Voice {
  readonly sound: WindSound;
  /** The way it comes from, clockwise from north in radians. */
  readonly toward: number;
  /** Where in its recording it begins, from 0 to 1, so that no two say the same. */
  readonly from: number;
}

const SIXTH = Math.PI / 3;
/** The voices of the wind, all round a listener. */
export const VOICES: readonly Voice[] = [
  { sound: "soft", toward: SIXTH, from: 0 },
  { sound: "swish", toward: 2 * SIXTH, from: 0.13 },
  { sound: "dry", toward: 2 * SIXTH, from: 0.31 },
  { sound: "soft", toward: 3 * SIXTH, from: 0.36 },
  { sound: "swish", toward: 4 * SIXTH, from: 0.62 },
  { sound: "dry", toward: 4 * SIXTH, from: 0.83 },
  { sound: "soft", toward: 5 * SIXTH, from: 0.71 },
];
/** How far from the ear each voice is at home, in meters. A gust is heard before it arrives. */
const ROUND = 9;

export interface Stand {
  readonly x: number;
  readonly z: number;
  /** In meters a second. */
  readonly pace: number;
  /** The picture's clock in seconds. */
  readonly time: number;
  /** 0 open sky to 1 closed crowns. */
  readonly crowns: number;
  /** 0 ruined land to 1 well kept. */
  readonly health: number;
}

/** A house closer than this keeps the wind off, in meters. */
const LEE = 20;

const between = (a: number, b: number): number =>
  Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

/** The walls that stand near on each side, 0 open to 1 closed. */
function wallsAt(
  houses: Float32Array,
  x: number,
  z: number,
): (toward: number) => number {
  const near: (readonly [toward: number, close: number])[] = [];
  for (let k = 0; k < houses.length; k += WIDE.houses) {
    const dx = (houses[k] as number) - x;
    const dz = (houses[k + 1] as number) - z;
    const far = Math.hypot(dx, dz);
    if (far < LEE) near.push([Math.atan2(dx, -dz), smooth(LEE, 9, far)]);
  }
  return (toward) =>
    near.reduce(
      (most, [a, close]) =>
        Math.max(most, close * smooth(1, 0.35, between(a, toward))),
      0,
    );
}

const UPWIND = Math.atan2(-WIND[0], WIND[1]);
/** Above this level, in dB, all voices together are eased back by that share, so a strong gust stays a wind that one can talk in. */
const FULL = 3;
const EASED = 0.65;

/** What a voice says of a gust, given how much is in its way, in dB. */
const SAYS: Readonly<
  Record<WindSound, (gust: number, lee: number, at: Stand) => number>
> = {
  soft: (gust, lee, { pace, health }) => {
    const own = -3.5 * clamp(1 - pace / 4);
    return 1.4 * loud(-11 + 13 * gust ** 0.8 - 7 * (1 - health) + lee + own);
  },
  swish: (gust, lee, { crowns, health }) =>
    1.7 *
    loud(-16 + 17 * gust + lee) *
    (1 - 0.7 * crowns) *
    (1 - 0.6 * (1 - health)),
  dry: (gust, lee, { health }) =>
    1.55 * loud(-15 + 20 * gust ** 1.2 + lee) * smooth(0.1, 0.9, 1 - health),
};

/** How loud every voice of the wind is, in the order of `VOICES`, as a share of its recording. */
export function levelsAt(
  { lists }: Pick<Places, "lists">,
  gusts: Gusts,
  at: Stand,
): number[] {
  const wall = wallsAt(lists.houses, at.x, at.z);
  const all = VOICES.map(({ sound, toward }) => {
    const gust = gustAt(
      gusts,
      at.x + Math.sin(toward) * ROUND,
      at.z - Math.cos(toward) * ROUND,
      at.time,
    );
    const into = 0.75 + 0.25 * Math.cos(toward - UPWIND);
    const lee = -13 * wall(toward) - 9 * at.crowns;
    return into * SAYS[sound](gust, lee, at);
  });
  const sum = decibels(all.reduce((s, v) => s + v * v, 1e-9));
  const back = loud(-EASED * Math.max(0, sum - FULL));
  return all.map((v) => v * back);
}
