// Small draws and the calm light that everything low and green is painted with.

import { type Vec3, along, dot, scale } from "@gaia/numbers";
import { SUN } from "../paint/light.ts";
import { normalized } from "../paint/turns.ts";

/** Gives the next random number, from 0 to 1. */
export type Draw = () => number;

export const UP: Vec3 = [0, 1, 0];

/** Up to half of `k` more or less than nothing. */
export const wobble = (draw: Draw, k: number): number => (draw() - 0.5) * k;

/** Each number strays by up to half of its own `k`. */
export const strayed = (draw: Draw, x: number, y: number, z: number): Vec3 => [
  wobble(draw, x),
  wobble(draw, y),
  wobble(draw, z),
];

/** The same for the level, with no draw for the height. */
export const level = (draw: Draw, k: number): Vec3 => [
  wobble(draw, k),
  0,
  wobble(draw, k),
];

/** Some way about `d`, which strays by up to half of `k` along each axis. */
export const about = (d: Vec3, k: number, draw: Draw): Vec3 =>
  normalized([
    d[0] + wobble(draw, k),
    d[1] + wobble(draw, k),
    d[2] + wobble(draw, k),
  ]);

/** What is left of a way when its part along the unit vector `axis` is taken out. */
export const squareTo = (a: Vec3, axis: Vec3): Vec3 =>
  along(a, axis, -dot(a, axis));

/** The way to the sun over the ground. */
export const SUN_SIDE = normalized([SUN[0], 0, SUN[2]]);

/** Straight across the sun. Leaves and petals take most of their light from here. */
export const ACROSS = normalized(squareTo(UP, SUN));

/** Turns a normal most of the way across the sun, so that sun and shade inside one mass stay close in value. `k` is how much of its form is kept. */
export const calm = (n: Vec3, k = 0.4): Vec3 =>
  normalized(along(scale(n, k), ACROSS, 0.85));

/** How far apart two places are, reckoned as three.js does, which `distance` differs from in the last digit. */
export function gapOf(a: Vec3, b: Vec3): number {
  const by: Vec3 = [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  return Math.sqrt(dot(by, by));
}
