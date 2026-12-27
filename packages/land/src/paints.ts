// Everything of a land that is painted, piece by piece in world space. Any piece may be
// asked for in any order, and always comes out the same.

import type { Paint, Parts, Post } from "@gaia/forms";
import type { Square } from "./ground/dice.ts";
import { coverOn } from "./ground/index.ts";
import type { MeasuredLand } from "./held.ts";
import { type Relief, reliefOn } from "./relief/index.ts";
import type { Near } from "./relief/stones.ts";
import { farWoodsOn } from "./woods/index.ts";
import { yardPaint, yardSolids } from "./yards/index.ts";
import { type YardPlace, yardsOf } from "./yards/packed.ts";
import type { Yard } from "./yards/yard.ts";

export interface Paints extends Relief {
  /** What grows on a square of ground, and the ways through it. A painter keeps some 90 meters of ground at a time, so a wider square is slow. */
  readonly cell: (q: Square) => Paint;
  readonly yards: readonly YardPlace[];
  /** One yard, by its id: its edges, its beds, and its signs but from far off. Nothing where it has no edge, plant or bush. */
  readonly yard: (id: string, detail: Near) => Paint | undefined;
  /** The edges that stop a walker in a yard, in world space. Every path and gate is left open, and signs stop nobody. */
  readonly yardSolids: (id: string) => readonly Post[];
  /** The woods and meadows on the hills past the land's edge. */
  readonly farWoods: () => Paint;
}

/** The painter of a land for one thread. `parts` holds the shared parts it has painted so far, and every piece adds those it is the first to use. */
export function paintsOf(land: MeasuredLand, parts: Parts): Paints {
  const cover = coverOn(land, parts);
  const { yards } = land.held;
  const yardAt = yardsOf(yards, land.notes);
  const numbers = new Map(yards.places.map(({ id }, i) => [id, i]));
  const yardOf = (id: string): Yard => {
    const i = numbers.get(id);
    if (i === undefined) throw new Error(`No yard belongs to ${id}.`);
    return yardAt(i);
  };
  return {
    ...reliefOn(land, cover.skin, parts),
    cell: cover.cell,
    yards: yards.places,
    yard: (id, detail) => yardPaint(yardOf(id), land, parts, detail),
    yardSolids: (id) => yardSolids(yardOf(id), land, parts),
    farWoods: () => farWoodsOn(land, parts),
  };
}
