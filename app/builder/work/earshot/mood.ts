// How a place is doing, from two things the world already knows: how well its land is
// kept, and how much depends on what stands there.

import { smooth } from "@gaia/numbers";
import { type Placed, importanceStep } from "@gaia/plan";

export type Standing = Pick<Placed, "kind" | "entity" | "x" | "z"> & {
  readonly seat?: Placed["seat"];
};

const MOST = 4;
/** From trivial at 0 to vital at 1. */
export const sizeOf = ({ entity }: Pick<Placed, "entity">): number =>
  importanceStep(entity) / MOST;

const isLandmark = ({ kind, seat }: Pick<Standing, "kind" | "seat">): boolean =>
  seat === "heart" || kind === "landmark";

/** How much depends on a house or landmark, from 0 to 1. */
export const greatness = (one: Standing): number =>
  isLandmark(one) ? 0.25 + 0.75 * sizeOf(one) : 0.62 * sizeOf(one);

/** How far the weight of a house or landmark is felt, in meters. */
const reachOf = (one: Standing): number =>
  isLandmark(one) ? 14 + 27 * sizeOf(one) : 11 + 13 * sizeOf(one);

/** Care is asked at a place and at six more round it, so many meters off: a hole in good land is no ruin yet. */
const ROUND = 11;
const ASKED = [
  [0, 0],
  ...Array.from({ length: 6 }, (_, k): [number, number] => [
    ROUND * Math.sin((k * Math.PI) / 3),
    ROUND * Math.cos((k * Math.PI) / 3),
  ]),
] as const;

/** 0 where the land lies in ruin and 1 where it thrives. `care` is how whole it looks. */
export function healthFrom(
  care: (x: number, z: number) => number,
): (x: number, z: number) => number {
  return (x, z) => {
    const sum = ASKED.reduce((all, [a, b]) => all + care(x + a, z + b), 0);
    return smooth(0.12, 0.9, sum / ASKED.length);
  };
}

/** 0 in open land and 1 at the foot of the greatest thing. */
export function weightFrom(
  standing: readonly Standing[],
): (x: number, z: number) => number {
  const all = standing.map((one) => ({
    x: one.x,
    z: one.z,
    great: greatness(one),
    reach: reachOf(one),
  }));
  return (x, z) => {
    let most = 0;
    for (const { x: ox, z: oz, great, reach } of all) {
      const off = Math.hypot(ox - x, oz - z);
      most = Math.max(most, great * smooth(reach * 1.5, reach * 0.5, off));
    }
    return most;
  };
}
