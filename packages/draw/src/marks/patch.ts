// The colors of a rectangle of the land, for marks that lie on it without colors of
// their own.

import type { CellColors } from "@gaia/pieces";

/** `CellColors` and the rectangle at whose corners they are told, in meters. */
export interface Patch extends CellColors {
  readonly low: readonly [x: number, z: number];
  readonly high: readonly [x: number, z: number];
}

/** The same as a row holds it. */
export interface Country {
  readonly first: number;
  readonly second: number;
  /** Its least x and z, and one over its width and depth. The width is below zero where more than two countries meet: then a mark asks the map of the countries. */
  readonly box: Float32Array;
  readonly shares: Float32Array;
}

export function countryOf(
  { first, second, shares, low, high }: Patch,
  isCrowded: boolean,
): Country {
  const across = (a: 0 | 1): number => 1 / Math.max(1e-3, high[a] - low[a]);
  const wide = isCrowded ? -across(0) : across(0);
  return {
    first,
    second,
    box: Float32Array.of(...low, wide, across(1)),
    shares: Float32Array.from(shares),
  };
}
