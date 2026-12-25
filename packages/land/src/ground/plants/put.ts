// How a small shared part of the ground is painted once in many variants and then put
// down. A part is painted in its own space, round its own root on level ground, from
// its key and variant alone, and the placement carries all that differs where it
// stands.

import {
  type Bag,
  type Place,
  type Planter,
  type Stroke,
  TINT,
  normalized,
  plan,
} from "@gaia/forms";
import type { Vec3 } from "@gaia/numbers";
import type { Draw } from "../../relief/stones.ts";

/** Where and how a part is put down. */
export type At = Omit<Place, "bag" | "size"> & { readonly size?: number };

/** The way of a brush that stands upright and turns to the eye. */
export const UPRIGHT: Vec3 = [0, 0, 0];
/** A turn round, as the ground reckons it. */
export const ROUND = 6.28;
/** Takes the ramp of the place it is put, and that place's own value. */
export const TINTED = { row: TINT, tone: 0 } as const;

/** The way grass leans over a whole hillside. It is painted into the parts, so grass is never turned far from it. */
export const LEAN = { x: 0.5, z: -0.28 } as const;

/** The way up, leaned toward x and z. */
export const leaned = (x: number, z: number): Vec3 => normalized([x, 1, z]);

/** One of `many` looks, a multiple of five, for the plot (i, j), never the look of any of the eight plots round it. */
export const lookAt = (
  i: number,
  j: number,
  many: number,
  draw: Draw,
): number =>
  ((((i + 2 * j) % 5) + 5) % 5) + 5 * Math.floor(draw() * Math.floor(many / 5));

/** What a variant of a plan of the ground looks like, made once. */
export const planned = <T>(
  key: string,
  variant: number,
  make: (draw: Draw) => T,
): T => plan(`ground:${key}`, variant, make);

/** Puts down one part. The first strokes are the last to go when a use shows only some of them, so the largest come first. */
export function put(
  planter: Planter,
  bag: Bag,
  key: string,
  variant: number,
  make: (draw: Draw) => readonly Stroke[],
  at: At,
): void {
  const strokes = planned(key, variant, make);
  planter.sow(`ground:${key}`, variant, strokes, {
    bag,
    own: 0,
    size: 1,
    ...at,
  });
}

/** Parts of one kind that differ in height stand a fixed ratio apart, and `size` covers the rest. */
export interface Ladder {
  readonly at: (step: number) => number;
  readonly of: (height: number) => {
    readonly step: number;
    readonly size: number;
  };
}
