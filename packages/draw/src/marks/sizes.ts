// Sizes on the film below which marks change how they are drawn, for one picture. A
// finer screen draws the same marks sharper and not denser, so most of them are told
// for a CSS pixel.

import { COVER } from "@gaia/pieces";
import type { Camera } from "../view/camera.ts";
import type { Look } from "./bags.ts";

/** Half the size, in pixels of the film, up to which a mark is drawn as one point. */
const POINT = {
  /** Any mark. */
  usual: 14,
  /** Plain marks more than some meters away. */
  plain: 44,
  beyond: 6,
  /** In CSS pixels: those of parts that are about as wide as high, and soft ones. A point has one depth, so a large soft one would vanish in part and come back at once. */
  compact: 22,
  soft: 6,
} as const;
/** The share of the largest point that the chip can draw, up to which marks of parts are points. */
const OF_LARGEST = 0.22;

/** Half the size in CSS pixels at which marks join the one above them, in parts, in the flowers among those, and in clumps. Flowers are bright and lie apart, so one sees sooner that some of them have become one. */
const JOINS = { parts: 1.1, flowers: 0.77, clumps: 1.6 } as const;
/** The same for a crown near by. */
const CROWN = 1.5;
/** Half the narrow side in CSS pixels at which soft marks shrink away: nobody can see them from there on. */
const STAINS_LEAVE = 0.5;

export interface Sizes {
  /** Pixels of the film, and of CSS, that one meter has at a distance of one. */
  readonly film: number;
  readonly css: number;
  /** Pixels of the film for a CSS pixel. */
  readonly fine: number;
  readonly point: Readonly<
    Record<"usual" | "plain" | "beyond" | "compact" | "soft", number>
  >;
  readonly joins: Readonly<Record<keyof typeof JOINS, number>>;
  /** How many times larger than others the marks of a crown join. */
  readonly crown: Readonly<Record<"parts" | "clumps", number>>;
  readonly stainsLeave: number;
  /** Blades of the ground: the least that one has, and at which it shrinks away. */
  readonly cover: Readonly<Record<"least" | "leave", number>>;
}

export function sizesOf(
  { pixels, lens }: Pick<Camera, "lens" | "pixels">,
  largestPoint: number,
): Sizes {
  const fine = Math.max(0.5, lens.fine);
  return {
    film: pixels,
    css: pixels / Math.max(1, lens.fine),
    fine,
    point: {
      ...POINT,
      compact: Math.min(POINT.compact * fine, largestPoint * OF_LARGEST),
      soft: POINT.soft * fine,
    },
    joins: {
      parts: JOINS.parts * fine,
      flowers: JOINS.flowers * fine,
      clumps: JOINS.clumps * fine,
    },
    crown: { parts: CROWN / JOINS.parts, clumps: CROWN / JOINS.clumps },
    stainsLeave: STAINS_LEAVE * fine,
    cover: { least: COVER.least, leave: COVER.leave * fine },
  };
}

/** The size at which marks of a look join, in parts or in clumps. */
export function joinsOf(
  { joins }: Pick<Sizes, "joins">,
  { bag }: Pick<Look, "bag">,
  isClumps: boolean,
): number {
  if (isClumps) return joins.clumps;
  return bag === "bloom" ? joins.flowers : joins.parts;
}
