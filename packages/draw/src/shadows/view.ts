// How the sun sees the land round a place. What it sees depends on the place and the
// sun alone, never on who looks or when, so a place always throws the same shadows.

import { type Vec3, cross, dot, scale, unit } from "@gaia/numbers";

/** Texels along each side of a shadow map, and the meters from its middle to a side. */
export const SIZE = 3072;
export const REACH = 76;
const TEXEL = (REACH * 2) / SIZE;
/** Texels for each meter. */
export const TEXELS = 1 / TEXEL;
/** Maps stand on a grid of so many meters. */
export const GRID = 16;

/** The middle of the square of the grid that a place lies in. */
export type Square = readonly [x: number, z: number];

/** One map: where it stands, and where its light comes from. */
export interface Spot {
  readonly square: Square;
  readonly sun: Vec3;
}

export interface SunView {
  /** Far off toward the sun. Marks turn toward it and not toward the eye. */
  readonly from: Vec3;
  /** From the world to the map, column by column, with the usual depth. */
  readonly matrix: Float32Array;
  /** The same from 0 to 1, as the light looks a place up. */
  readonly lookup: Float32Array;
}

/** Almost upright, so that a sun straight above has a way up too. */
const UP: Vec3 = [0, 1, 0.01];
/** Nothing that stands on the land is taller than this throws its shadow, in meters. */
const TALLEST = 42;
/** A low sun throws no shadow farther than this. */
const FARTHEST = 180;

const snapped = (meters: number): number => Math.round(meters / TEXEL) * TEXEL;

/** Any two squares under one sun share one grid of texels, so where two maps overlap they say the same. */
export function sunViewOf(
  { square, sun }: Spot,
  ground: (x: number, z: number) => number,
): SunView {
  const [x, z] = [snapped(square[0]), snapped(square[1])];
  const middle: Vec3 = [x, ground(x, z), z];
  const toSun = unit(sun);
  const right = unit(cross(UP, toSun));
  const up = cross(toSun, right);
  const reach = Math.min(FARTHEST, TALLEST / Math.max(0.14, sun[1]));
  const off = Math.max(REACH * 2.5, reach + 40);
  const deep = off + REACH * 2.5;
  const [u, v] = [right, up].map((axis) =>
    Math.round(dot(middle, axis) / TEXEL),
  ) as [number, number];
  const near = snapped(dot(middle, sun)) + off;
  const from: Vec3 = [0, 1, 2].map(
    (k) =>
      (right[k] as number) * u * TEXEL +
      (up[k] as number) * v * TEXEL +
      (sun[k] as number) * near,
  ) as unknown as Vec3;
  const rows = [
    [...scale(right, 1 / REACH), (-u * 2) / SIZE],
    [...scale(up, 1 / REACH), (-v * 2) / SIZE],
    [...scale(toSun, -2 / deep), (2 * dot(toSun, from)) / deep - 1],
  ] as const;
  const columns = [0, 1, 2, 3] as const;
  const place = columns.map((k) => (k === 3 ? 1 : 0));
  return {
    from,
    matrix: Float32Array.from(
      columns.flatMap((k) => [
        ...rows.map((row) => row[k]),
        place[k] as number,
      ]),
    ),
    lookup: Float32Array.from(
      columns.flatMap((k) => [
        ...rows.map((row) => 0.5 * row[k] + 0.5 * (place[k] as number)),
        place[k] as number,
      ]),
    ),
  };
}

/** Meters from the eye up to which something may lie in the shadow of a map. */
export const shadedUnder = (sun: Vec3): number =>
  Math.min(FARTHEST, REACH / Math.max(0.28, sun[1]) + 14);
