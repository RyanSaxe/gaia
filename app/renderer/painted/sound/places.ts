// Looks up what the builder found out for the ear (`app/builder/earshot.ts`).

import { UNDERFOOT, type Underfoot } from "@gaia/land";
import { clamp, lerp } from "@gaia/numbers";
import type { EarshotRecord, Sheet } from "../../../builder/earshot.ts";

export type Places = Omit<EarshotRecord, "type">;

const nearest = ({ step, side }: Sheet, half: number, v: number): number =>
  clamp(Math.round((v + half) / step), 0, side - 1);

/** The number at the nearest point of a sheet, from 0 to 255. */
export function numberAt(
  { half }: Pick<Places, "half">,
  sheet: Sheet,
  x: number,
  z: number,
): number {
  const j = nearest(sheet, half, z);
  return sheet.data[j * sheet.side + nearest(sheet, half, x)] as number;
}

/** What lies between the points of a sheet, from 0 to 1. */
export function shareAt(
  { half }: Pick<Places, "half">,
  { step, side, data }: Sheet,
  x: number,
  z: number,
): number {
  const u = clamp((x + half) / step, 0, side - 1.001);
  const v = clamp((z + half) / step, 0, side - 1.001);
  const [i, j] = [Math.floor(u), Math.floor(v)];
  const at = (a: number, b: number): number =>
    data[(j + b) * side + i + a] as number;
  const along = (b: number): number => lerp(at(0, b), at(1, b), u - i);
  return lerp(along(0), along(1), v - j) / 255;
}

export const underAt = (places: Places, x: number, z: number): Underfoot =>
  UNDERFOOT[numberAt(places, places.under, x, z)] as Underfoot;

/** How well the land is kept at a place, from 0 to 1. */
export const healthAt = (places: Places, x: number, z: number): number =>
  shareAt(places, places.health, x, z);

const ROUND = [-1, 0, 1] as const;

/** Finds the entries of a list within `reach` meters of a place without asking all of them. Gives their numbers. */
export function nearIn(
  list: Float32Array,
  wide: number,
  reach: number,
): (x: number, z: number) => number[] {
  const drawers = new Map<string, number[]>();
  const place = (v: number): number => Math.floor(v / reach);
  const at = (n: number): readonly [x: number, z: number] => [
    list[n * wide] as number,
    list[n * wide + 1] as number,
  ];
  for (let n = 0; n * wide < list.length; n++) {
    const [x, z] = at(n);
    const key = `${place(x)},${place(z)}`;
    const own = drawers.get(key) ?? [];
    drawers.set(key, own);
    own.push(n);
  }
  return (x, z) => {
    const isNear = (n: number): boolean => {
      const [px, pz] = at(n);
      return Math.hypot(px - x, pz - z) < reach;
    };
    return ROUND.flatMap((a) =>
      ROUND.flatMap((b) =>
        (drawers.get(`${place(x) + a},${place(z) + b}`) ?? []).filter(isNear),
      ),
    );
  };
}
