// Three numbers as a point or a direction. Nothing here changes its inputs.

import { lerp } from "./math.ts";

export type Vec3 = readonly [x: number, y: number, z: number];

const UP: Vec3 = [0, 1, 0];

export const add = (a: Vec3, b: Vec3): Vec3 => [
  a[0] + b[0],
  a[1] + b[1],
  a[2] + b[2],
];
export const sub = (a: Vec3, b: Vec3): Vec3 => [
  a[0] - b[0],
  a[1] - b[1],
  a[2] - b[2],
];
export const scale = (a: Vec3, k: number): Vec3 => [
  a[0] * k,
  a[1] * k,
  a[2] * k,
];
/** a + b * k */
export const along = (a: Vec3, b: Vec3, k: number): Vec3 => [
  a[0] + b[0] * k,
  a[1] + b[1] * k,
  a[2] + b[2] * k,
];
export const mix = (a: Vec3, b: Vec3, t: number): Vec3 => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
  lerp(a[2], b[2], t),
];
export const dot = (a: Vec3, b: Vec3): number =>
  a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const length = (a: Vec3): number => Math.hypot(a[0], a[1], a[2]);
export const distance = (a: Vec3, b: Vec3): number => length(sub(a, b));

/** Unit length. A zero vector becomes `fallback`. */
export function unit(a: Vec3, fallback: Vec3 = UP): Vec3 {
  const l = length(a);
  return l < 1e-9 ? fallback : [a[0] / l, a[1] / l, a[2] / l];
}

/** `a` with its part along the unit vector `n` removed, at unit length: the way `a` runs over a surface facing `n`. */
export const onto = (a: Vec3, n: Vec3, fallback: Vec3 = [1, 0, 0]): Vec3 =>
  unit(along(a, n, -dot(a, n)), fallback);

/** Turns about the upright axis. 0 faces +z and a quarter turn faces +x, so the way a thing faces is [sin t, 0, cos t]. */
export function turnY(a: Vec3, t: number): Vec3 {
  const c = Math.cos(t);
  const s = Math.sin(t);
  return [a[0] * c + a[2] * s, a[1], -a[0] * s + a[2] * c];
}

/** Turns `a` about the unit axis `k` by `t` radians. */
export function spin(a: Vec3, k: Vec3, t: number): Vec3 {
  const c = Math.cos(t);
  const s = Math.sin(t);
  const x = cross(k, a);
  const d = dot(k, a) * (1 - c);
  return [
    a[0] * c + x[0] * s + k[0] * d,
    a[1] * c + x[1] * s + k[1] * d,
    a[2] * c + x[2] * s + k[2] * d,
  ];
}
