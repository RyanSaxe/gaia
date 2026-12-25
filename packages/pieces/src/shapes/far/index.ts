// Shapes as they are drawn from afar, where a pixel covers centimeters: only
// outline, big planes and color count, and nothing asks what the shape is.
//
// First goes what no one can see from outside and what is thinner than a fraction
// of a pixel. Then points that share an edge are joined. What was painted on the
// surface that went is averaged into the corners that stay, on the side it faced, so
// a wall keeps its color though its bricks are gone.

import type { Corners, Triangles } from "../corners.ts";
import type { Three } from "../triangle.ts";
import { Body, type FarHow } from "./body.ts";
import { Joins, dropLone } from "./joins.ts";
import { Paints } from "./paints.ts";
import { type Back, Sheets } from "./sheets.ts";
import { tintsOf } from "./tint.ts";

export type { Ramp } from "./body.ts";

/** A coarser shape, whose corners were added to those it came from. */
export interface Coarser {
  readonly triangles: Triangles;
  /** The connected piece of every triangle that came, in their order, and of every one that is left. */
  readonly from: Int32Array;
  readonly to: ReadonlyMap<number, readonly number[]>;
}

export const USUAL = { flat: 1, lockRim: false, least: 2.5, gaps: false };

/** Lets only one triangle stay between the same three points on each side, and gives those that have another on their back. */
function backToBack(body: Body): ReadonlySet<number> {
  const sheets = new Set<number>();
  const known = new Map<string, { triangle: number; sides: number }>();
  for (let t = 0; t < body.count; t++) {
    if (!body.stays(t)) continue;
    const [a, b, c]: Three = body.three(t);
    const key = [a, b, c].toSorted((x, y) => x - y).join();
    const rises = Number(a < b) + Number(b < c) + Number(c < a);
    const side = rises === 2 ? 1 : 2;
    const had = known.get(key);
    if (had === undefined) known.set(key, { triangle: t, sides: side });
    else if ((had.sides & side) > 0) body.merge(t);
    else {
      had.sides |= side;
      sheets.add(t);
      sheets.add(had.triangle);
    }
  }
  return sheets;
}

export function coarserOf(
  corners: Corners,
  triangles: Triangles,
  how: FarHow,
): Coarser {
  const body = new Body(corners, triangles, how);
  const from = Int32Array.from({ length: body.count }, (_, t) => body.piece(t));
  const sheets = how.gaps ? undefined : new Sheets(body);
  const tints = how.ramps === undefined ? [] : tintsOf(body);
  for (let t = 0; t < body.count; t++) {
    if (body.stays(t) && body.isSmall(body.pieceAt(body.point(t, 0)))) {
      body.lose(t);
    }
  }
  const joins = new Joins(body);
  joins.run();
  if (how.gaps) dropLone(body);
  const backs: readonly Back[] = sheets?.press() ?? [];
  const isSheet = backToBack(body);
  const paints = new Paints(body, (point) => joins.home(point), tints);
  return { from, ...paints.made(isSheet, backs) };
}
