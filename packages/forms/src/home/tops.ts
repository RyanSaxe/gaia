// Walls are raised before anyone knows how the roof over them sags, so they end a
// hand below it. Here each is carried on up into the coat of its roof.

import { type Vec3, clamp, lerp, smooth } from "@gaia/numbers";
import { gridOf } from "../surface.ts";
import { type Share, coatAbove } from "./coat.ts";
import type { RoofSheet } from "./roofsheet.ts";
import { allFacing } from "./sheets.ts";
import type { Site } from "./site.ts";
import { placeIn } from "./space.ts";
import type { Side, Slope, Span } from "./volumes.ts";
import type { Wall } from "./walls.ts";

/** A stretch of a wall under one slope of its roof. */
interface Gap {
  readonly wall: Wall;
  readonly sheet: RoofSheet;
  readonly from: number;
  readonly to: number;
  /** How much of the gap is closed at a place along the wall. */
  readonly share: (x: number) => number;
}

/** Closes the walls of a span up to the sheets of its roof. Where the walls have come down, the gap is part of the ruin. */
export function closeWalls(
  site: Site,
  v: Span,
  sheets: ReadonlyMap<Side, RoofSheet>,
  grown: ReadonlyMap<Wall, Share>,
): void {
  if (site.isBroken(v)) return;
  for (const wall of site.walls) {
    const grownAt = grown.get(wall);
    if (wall.volume !== v || grownAt === undefined) continue;
    for (const [s, sheet] of sheets) {
      const gap = underGable(wall, v, s, sheet) ?? underEave(wall, v, s, sheet);
      if (gap !== undefined) close(site, gap, grownAt);
    }
  }
}

/** Under a hip the eave hangs lower than the wall is high, and hides the gap. */
const isHipped = (v: Span, end: Side): boolean => v.hip[end] >= 1;

function underGable(
  wall: Wall,
  v: Span,
  s: Side,
  sheet: RoofSheet,
): Gap | undefined {
  const { end } = wall;
  if (end === undefined || isHipped(v, end)) return undefined;
  const { reach } = v.slopes[s] as Slope;
  const first = clamp(v.downHip(end, v.l / 2)) * reach;
  if (first >= v.wide[s]) return undefined;
  const along = (out: number): number => end * (s * out - v.cx);
  const [from, to] = [along(first), along(v.wide[s])];
  return { wall, sheet, from, to, share: () => 1 };
}

/** The wall below an eave is closed as far as the gables beside it, so none of them ends in a free edge at the corner. */
function underEave(
  wall: Wall,
  v: Span,
  s: Side,
  sheet: RoofSheet,
): Gap | undefined {
  if (wall.side !== s) return undefined;
  const half = v.l / 2;
  const share = (x: number): number => {
    const end = -s * x < 0 ? -1 : 1;
    return isHipped(v, end) ? smooth(half, half - 1, Math.abs(x)) : 1;
  };
  return { wall, sheet, from: -half, to: half, share };
}

function close(site: Site, gap: Gap, grownAt: Share): void {
  const { wall, sheet, from, to, share } = gap;
  const [least, most] = [Math.min(from, to), Math.max(from, to)];
  /** As high as the middle of the coat of the roof, over its own stretch of the wall. */
  const headAt = (x: number): number => {
    if (x < least - 0.001 || x > most + 0.001) return wall.line(x);
    const [t, k] = sheet.asked.uv(placeIn(wall.frame, x, 0, 0));
    const [, y] = placeIn(wall.back, ...sheet.at(t, k));
    const [foot, head] = [wall.line(x), y - sheet.under(t, k) / 2];
    return foot + Math.max(0, head - foot) * share(x);
  };
  const strip = gridOf(
    (a, b): Vec3 => {
      const x = lerp(from, to, a);
      const y = lerp(wall.line(x) - 0.03, headAt(x), b);
      // Behind the face of the wall, whose edge lies over it.
      return placeIn(wall.frame, x, y, -0.005);
    },
    Math.ceil(Math.abs(to - from) / 0.2),
    1,
  );
  coatAbove(site, wall, allFacing(strip, wall.n), headAt, grownAt);
}
