// The gusts of the picture, for the ear: the same noise, the same clock, the same way.
// So a gust is heard where one sees it bend the grass.

import { clamp, lerp } from "@gaia/numbers";

/** The way every wind blows, along x and z. */
export const WIND = [0.864, -0.503] as const;
/** What `wind()` of the shaders reads of the noise picture: how much of it lies on a meter, and how much passes in a second. */
const SPREAD = 0.012;
const PASSES = 0.037;
/** The noise picture has so many points along each side, and meets itself at its edges. */
export const GUSTS = 256;

/** The first channel of the noise picture, `GUSTS` by `GUSTS` numbers. */
export type Gusts = Uint8Array;

/** How strong the wind is at a place and a time in seconds, from 0 to 1. */
export function gustAt(
  gusts: Gusts,
  x: number,
  z: number,
  time: number,
): number {
  const u = x * SPREAD - time * WIND[0] * PASSES;
  const v = z * SPREAD - time * WIND[1] * PASSES;
  // The numbers of a picture stand in the middle of its points.
  const a = (u - Math.floor(u)) * GUSTS - 0.5;
  const b = (v - Math.floor(v)) * GUSTS - 0.5;
  const [i, j] = [Math.floor(a), Math.floor(b)];
  const last = GUSTS - 1;
  const at = (p: number, q: number): number =>
    gusts[((j + q) & last) * GUSTS + ((i + p) & last)] as number;
  const along = (q: number): number => lerp(at(0, q), at(1, q), a - i);
  return clamp((lerp(along(0), along(1), b - j) / 255) * 1.4 - 0.35);
}
