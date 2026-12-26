// Turns the paint of a piece into what is drawn of it.

import type { Bag, Paint } from "@gaia/forms";
import {
  type Look,
  type Packing,
  type Shaping,
  type Skin,
  type Strokes,
  packed,
  shaped,
} from "@gaia/pieces";
import type { Keep } from "../keep.ts";

interface Looking {
  readonly packing: Packing;
  readonly shaping: Shaping;
  /** What becomes of its surfaces before they are shaped. */
  readonly dress?: (skins: readonly Skin[]) => readonly Skin[];
  /** Where the shapes of its surfaces are kept, if it isn't kept as a whole. */
  readonly keep?: Keep;
}

/** The marks of each bag for farthest away, before they were packed. */
export type FarStrokes = readonly (readonly [bag: Bag, strokes: Strokes])[];

/** What is drawn of some paint, and its marks for farthest away, before they were packed. */
export function lookOf(
  paints: readonly Paint[],
  { packing, shaping, dress, keep }: Looking,
): {
  readonly look: Look;
  readonly strokes: FarStrokes;
} {
  const { skins, bags, sweeps, low, high, placements } = packed(
    paints,
    packing,
  );
  const own = dress === undefined ? skins : dress(skins);
  const strokes = Object.entries(bags).flatMap(([bag, { farStrokes }]) =>
    farStrokes === undefined ? [] : [[bag as Bag, farStrokes] as const],
  );
  const kept = Object.entries(bags).map(
    ([bag, { farStrokes: _, ...levels }]) => [bag, levels] as const,
  );
  const shapes =
    keep === undefined
      ? shaped(own, shaping)
      : keep.piece(["shapes", own, shaping], () => shaped(own, shaping));
  const look = {
    ...shapes,
    bags: Object.fromEntries(kept),
    sweeps,
    low,
    high,
    ...(placements && { placements }),
  };
  return { look, strokes };
}
