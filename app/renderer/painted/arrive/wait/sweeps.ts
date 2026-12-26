// How a painter fills a house: first its whole shape in one quiet color, so that no grass
// shows through, then each plane at once, its edges cut in clean and straight.

import { type Point, type Way, apart } from "../hand/lines.ts";
import { type Mask, maskOf, piecesOf } from "../hand/mask.ts";
import { ringsOf } from "../hand/outline.ts";
import type { Grid } from "../hand/raster.ts";
import type { Color } from "../hand/stroke.ts";
import type { Plane } from "./planes.ts";

/** One go of a brush, in spots: along a line, or over the plane that its way goes round. */
export interface Sweep {
  readonly way: Way;
  readonly width: number;
  readonly color: Color;
}

/** A plane goes a little over the next one, so that no gap is left between them. In spots, as all lengths here. */
const OVER = 2.4;
/** Walls and eaves are straight: what bends less than `slack` is one side. */
const OUTLINE = { soft: 0.6, slack: 1.25 } as const;
/** How deep the first color of the whole shape is beside the mean of its planes. */
const FIRST = 0.8;

/** The same ring, but its longest side comes first. The hairs of the brush run along it. */
function fromLongest(ring: Way): Way {
  const longOf = (i: number): number =>
    apart(ring[i] as Point, ring[(i + 1) % ring.length] as Point);
  let first = 0;
  for (let i = 1; i < ring.length; i++) {
    if (longOf(i) > longOf(first)) first = i;
  }
  return [...ring.slice(first), ...ring.slice(0, first)];
}

const nearer = (a: Point, b: Point): Point => [
  a[0] * 0.75 + b[0] * 0.25,
  a[1] * 0.75 + b[1] * 0.25,
];
/** Where a ring turns less than this it is a bend and no corner. */
const BEND = 0.75;
/** Domes and round towers have no corners: cuts off those at which a ring turns only a little. */
function rounded(ring: Way): Way {
  const at = (i: number): Point =>
    ring[(i + ring.length) % ring.length] as Point;
  return ring.flatMap((point, i) => {
    const [before, after] = [at(i - 1), at(i + 1)];
    const comes = Math.atan2(point[1] - before[1], point[0] - before[0]);
    const goes = Math.atan2(after[1] - point[1], after[0] - point[0]);
    const turn = Math.abs(
      Math.atan2(Math.sin(goes - comes), Math.cos(goes - comes)),
    );
    return turn < BEND
      ? [nearer(point, before), nearer(point, after)]
      : [point];
  });
}

/** All strokes for a plane. */
export function sweepsOver(
  { spots, color }: Pick<Plane, "spots" | "color">,
  grid: Grid,
): Sweep[] {
  const mask = new Uint8Array(grid.width * grid.height);
  for (const i of spots) mask[i] = 1;
  return ringsOf(mask, grid, OUTLINE).map((ring) => ({
    way: fromLongest(rounded(ring)),
    width: OVER,
    color,
  }));
}

/** What a shape goes round without covering it, such as the lawn inside a wall. */
export function holesIn(shape: Mask, grid: Grid): (readonly number[])[] {
  const isOpen = maskOf(shape.length, (i) => shape[i] === 0);
  return piecesOf(isOpen, grid)
    .filter(
      ({ x, y, width, height, spots }) =>
        spots.length >= LEAST_HOLE &&
        x > 0 &&
        y > 0 &&
        x + width < grid.width &&
        y + height < grid.height,
    )
    .map(({ spots }) => spots);
}
const LEAST_HOLE = 60;

/** The whole shape in one color that suits all its planes. */
export function firstOver(planes: readonly Plane[], grid: Grid): Sweep[] {
  const spots = planes.flatMap((plane) => plane.spots);
  const mean = (k: 0 | 1 | 2): number =>
    (planes.reduce((sum, p) => sum + p.color[k] * p.spots.length, 0) /
      spots.length) *
    FIRST;
  return sweepsOver({ spots, color: [mean(0), mean(1), mean(2)] }, grid);
}
