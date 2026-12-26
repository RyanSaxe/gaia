// Which countries' colors a surface of the land takes. Where two countries meet
// each corner says how far it is on its way from one to the other.

import { clamp } from "@gaia/numbers";
import type { Skin } from "./skins.ts";

/** Two palettes, by their numbers, and the share of the second. */
export type Blend = readonly [first: number, second: number, share: number];
export type BlendAt = (x: number, z: number) => Blend;

/** How far from the middle of a surface its colors are tried, in meters. */
const TRIED = { least: 2, most: 40, share: 0.7 } as const;
/** Less than this of a second palette is none. */
const TRACE = 0.01;

const isOne = ([first, second, share]: Blend): boolean =>
  first === second || share < TRACE;

/** The palette of a surface that lies in one country, tried at its middle and on four sides. */
function onlyOne({ ball }: Skin, blendAt: BlendAt): number | undefined {
  const [x, , z, radius] = ball;
  const r = clamp(radius * TRIED.share, TRIED.least, TRIED.most);
  const middle = blendAt(x, z);
  if (!isOne(middle)) return undefined;
  const [only] = middle;
  const around = [
    [x + r, z],
    [x - r, z],
    [x, z + r],
    [x, z - r],
  ] as const;
  const isSame = around.every(([u, v]) => {
    const blend = blendAt(u, v);
    return blend[0] === only && isOne(blend);
  });
  return isSame ? only : undefined;
}

/** The two palettes that most of these places take, the lower number first. */
function mainTwo(
  blends: readonly Blend[],
): readonly [first: number, second: number] {
  const sums = new Map<number, number>();
  const add = (palette: number, by: number): void =>
    void sums.set(palette, (sums.get(palette) ?? 0) + by);
  for (const [first, second, share] of blends) {
    add(first, 1 - share);
    if (second !== first && share > 0.001) add(second, share);
  }
  const ranked = [...sums].toSorted((a, b) => b[1] - a[1]);
  const [most = 0, next = most] = ranked.map(([palette]) => palette);
  return next < most ? [next, most] : [most, next];
}

/** The share of `b` at a place, on a surface that knows only `a` and `b`. */
function shareOf([first, second, share]: Blend, a: number, b: number): number {
  if (a === b) return 0;
  if (first === a && second === b) return share;
  if (first === b) return 1 - share;
  return second === b ? share : 0;
}

/** Gives a surface of the land its colors: one mix for all, or one for each corner. A surface that has some keeps them. */
export function colored(skin: Skin, blendAt: BlendAt): Skin {
  if (skin.mixes !== undefined || skin.palette !== undefined) return skin;
  const only = onlyOne(skin, blendAt);
  if (only !== undefined) return { ...skin, palette: [only, only, 0] };
  const { corners, count, stride } = skin;
  const view = new DataView(corners.buffer, corners.byteOffset);
  const blends = Array.from({ length: count }, (_, i) => {
    const o = i * stride;
    return blendAt(view.getFloat32(o, true), view.getFloat32(o + 8, true));
  });
  const [a, b] = mainTwo(blends);
  const mixes = Float32Array.from(
    blends.flatMap((blend) => [a, b, shareOf(blend, a, b)]),
  );
  return { ...skin, mixes };
}

/** How a square of the land is colored, for what is drawn on it without colors of its own. */
export interface CellColors {
  readonly first: number;
  readonly second: number;
  /** The share of the second at its corners: least x and z, most x, most z, most of both. */
  readonly shares: readonly number[];
}

export function cellColors(
  x: number,
  z: number,
  size: number,
  blendAt: BlendAt,
): CellColors {
  const half = size / 2;
  const blends = [
    blendAt(x - half, z - half),
    blendAt(x + half, z - half),
    blendAt(x - half, z + half),
    blendAt(x + half, z + half),
  ];
  let [a, b] = blends[0] as Blend;
  for (const [first, second] of blends) {
    if (first !== a && b === a) b = first;
    if (second !== a && b === a) b = second;
  }
  if (b < a) [a, b] = [b, a];
  return {
    first: a,
    second: b,
    shares: blends.map((blend) => shareOf(blend, a, b)),
  };
}
