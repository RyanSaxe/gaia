// Where one can stand in a world at all: on dry open ground, outside every garden.

import type { Plan, Point } from "@gaia/plan";
import type { HeightAt } from "../map/eye.ts";

/** Something that stands in a world. */
export type Thing = Pick<
  Plan["placed"][number],
  "kind" | "x" | "z" | "scale" | "turn"
> & { readonly entity: { readonly id: string } };

/** A sign beside a way, and half of its width. */
export interface Sign {
  readonly x: number;
  readonly z: number;
  readonly half?: number;
}

/** What of a world the search for a place looks at. */
export interface Country {
  readonly size: number;
  readonly placed: readonly Thing[];
  readonly ways: readonly { readonly points: readonly Point[] }[];
  readonly ground: Pick<Plan["ground"], "waters" | "streams">;
  readonly signs: readonly Sign[];
  /** Whether a place lies in somebody's garden or close to its fence. */
  readonly isGarden: (x: number, z: number) => boolean;
  readonly height: HeightAt;
}

/** Meters from the middle of a brook at which its bank is dry. */
const BANK = 4.2;
/** The share of a world's width within which one stands. */
const INSIDE = 0.46;
/** The steepest ground one is put on, over two meters. */
const STEEP = 1.1;

export function isInside(
  shore: readonly Point[],
  x: number,
  z: number,
): boolean {
  let isOdd = false;
  shore.forEach(([ax, az], i) => {
    const [bx, bz] = shore.at(i - 1) as Point;
    if (az > z === bz > z) return;
    if (x < ((bx - ax) * (z - az)) / (bz - az) + ax) isOdd = !isOdd;
  });
  return isOdd;
}

/** Meters from a place to a line. */
export function toLine(line: readonly Point[], x: number, z: number): number {
  let least = Infinity;
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1] as Point;
    const [bx, bz] = line[i] as Point;
    const [ux, uz] = [bx - ax, bz - az];
    const along = ((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz || 1);
    const t = Math.max(0, Math.min(1, along));
    least = Math.min(least, Math.hypot(x - ax - ux * t, z - az - uz * t));
  }
  return least;
}

const isWet = (
  { waters, streams }: Country["ground"],
  x: number,
  z: number,
): boolean =>
  waters.some(
    ({ at, radius, shore }) =>
      Math.hypot(x - at[0], z - at[1]) < radius * 1.6 && isInside(shore, x, z),
  ) || streams.some(({ points }) => toLine(points, x, z) < BANK);

export const slopeAt = (height: HeightAt, x: number, z: number): number =>
  Math.hypot(
    height(x + 1, z) - height(x - 1, z),
    height(x, z + 1) - height(x, z - 1),
  );

/** Whether one can stand at a place. */
export const isOpen = (country: Country, x: number, z: number): boolean =>
  Math.max(Math.abs(x), Math.abs(z)) <= country.size * INSIDE &&
  !isWet(country.ground, x, z) &&
  !country.isGarden(x, z) &&
  slopeAt(country.height, x, z) <= STEEP;
