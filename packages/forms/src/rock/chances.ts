// Small draws that every painter of a stone makes.

import type { Stream, Vec3 } from "@gaia/numbers";

/** Up to half of `k` more or less than nothing. */
export const wobble = (r: Stream, k: number): number => (r.next() - 0.5) * k;

/** Some direction, no longer than `k` along each axis. */
export const anyWay = (r: Stream, k = 1): Vec3 => [
  wobble(r, 2 * k),
  wobble(r, 2 * k),
  wobble(r, 2 * k),
];

/** The same as `wobble`, for a part's own draws. */
export const roll = (draw: () => number, k: number): number =>
  (draw() - 0.5) * k;

/** A level direction at an angle. */
export const levelAt = (a: number): Vec3 => [Math.cos(a), 0, Math.sin(a)];

/** The lawn's own tone, so what grows from it belongs to it. */
export const LAWN = -0.1;
