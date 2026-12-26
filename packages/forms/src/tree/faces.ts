// The variants of the small things a tree is made of, and the turns that lay
// them. A part knows only its key and variant. What differs from one use to the
// next, such as its shade, its color and how full it is, belongs to its place.

import { type Vec3, cross, oneOf, smooth } from "@gaia/numbers";
import type { Draw } from "../beds/chance.ts";
import { type Turn, normalized } from "../paint/turns.ts";
import { facing, fanned, turnTo } from "../shrub/sow.ts";
import { reachOf, wrapped } from "./growth.ts";

export const VARIANTS = 128;

export const anyVariant = (draw: Draw): number => Math.trunc(draw() * VARIANTS);

/** The way each variant faces of a part that has an outer side: spread evenly over all directions. */
export const FACES = fanned(VARIANTS, -1);

/** One of the ten variants that face most nearly toward `d`, and the turn about the upright that brings it there. Two parts side by side face different ways and draw different numbers, so they never share both. */
export function faced(
  d: Vec3,
  draw: Draw,
): { readonly variant: number; readonly turn: number } {
  const variant = oneOf(facing(FACES, d, 10), draw);
  const face = FACES[variant] as Vec3;
  // Straight up or down has no compass, so there any small turn will do.
  const flat = Math.min(reachOf(face), reachOf(d));
  const turn = wrapped(Math.atan2(face[2], face[0]) - Math.atan2(d[2], d[0]));
  return {
    variant,
    turn: turn * smooth(0.1, 0.35, flat) + (draw() - 0.5) * 0.3,
  };
}

/** The turn that lays the x of a part along one way and its y as near as can be to another. */
export function laidAlong(x: Vec3, toward: Vec3): Turn {
  const z = normalized(cross(x, toward));
  return turnTo(x, cross(z, x), z);
}
