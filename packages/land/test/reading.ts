import type { Land } from "@gaia/land";

/** A square of 48 meters, by its place among the squares. */
export type Square = readonly [i: number, j: number];

/** Heights and cliffs all over a square, as many as its own points. */
export function readOf(land: Land, [i, j]: Square): number[] {
  const step = 0.75;
  return Array.from({ length: 64 * 64 }, (_, k) => {
    const x = i * 48 + (k % 64) * step;
    const z = j * 48 + Math.floor(k / 64) * step;
    return land.height(x, z) + 1000 * land.cliff(x, z);
  });
}
