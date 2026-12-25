// Everything of a land that is painted, piece by piece in world space. Any piece may be
// asked for in any order, and always comes out the same.

import type { Paint, Parts } from "@gaia/forms";
import type { Square } from "./ground/dice.ts";
import { coverOn } from "./ground/index.ts";
import type { MeasuredLand } from "./held.ts";
import { type Relief, reliefOn } from "./relief/index.ts";
import { farWoodsOn } from "./woods/index.ts";

export interface Paints extends Relief {
  /** What grows on a square of ground, and the ways through it. A painter keeps some 90 meters of ground at a time, so a wider square is slow. */
  readonly cell: (q: Square) => Paint;
  /** The woods and meadows on the hills past the land's edge. */
  readonly farWoods: () => Paint;
}

/** The painter of a land for one thread. `parts` holds the shared parts it has painted so far, and every piece adds those it is the first to use. */
export function paintsOf(land: MeasuredLand, parts: Parts): Paints {
  const cover = coverOn(land, parts);
  return {
    ...reliefOn(land, cover.skin, parts),
    cell: cover.cell,
    farWoods: () => farWoodsOn(land, parts),
  };
}
