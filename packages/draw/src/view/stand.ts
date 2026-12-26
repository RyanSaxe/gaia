// A place that a thing stands at, as the eight numbers that shaders take for each
// thing they draw:
//
//   0  place 3, scale
//   4  turn, colors, lean, 1
//
// Colors are the first palette, 16 times the second and 256 times its share in
// thousandths. The last number is how much of it is there, and always all.

import { clamp, packSlope } from "@gaia/numbers";
import type { Blend, Stand } from "@gaia/pieces";

/** Numbers for each stand. */
export const PER_STAND = 8;
export const STAND_BYTES = PER_STAND * 4;

export const packedColors = ([first, second, share]: Blend): number =>
  first + 16 * second + 256 * Math.round(clamp(share) * 1000);

/** Writes a stand as number `i` of a list. A thing whose front looks `front` is turned back by it. */
export function writeStand(
  into: Float32Array,
  i: number,
  stand: Stand,
  front = 0,
): void {
  const { at, yaw, scale, lean, colors = [0, 0, 0] } = stand;
  into.set(
    [...at, scale, yaw - front, packedColors(colors), packSlope(lean), 1],
    i * PER_STAND,
  );
}

/** For what lies in the world's own meters. */
export const STILL: Float32Array = Float32Array.of(0, 0, 0, 1, 0, 0, 0, 1);
