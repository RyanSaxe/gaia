// The land in small pictures for the graphics card: how much of each palette every
// place shows, and how dry it looks.

import { clamp } from "@gaia/numbers";
import { NO_NOTES } from "@gaia/plan";
import { careFrom } from "./care.ts";
import type { MeasuredLand } from "./held.ts";

/** A square picture of the land round its middle. */
interface LandMap {
  /** Points along each side, and how many meters they cover together. */
  readonly n: number;
  readonly span: number;
}

/** One byte for each point: 0 fresh green, 255 land that has failed. */
interface DryMap extends LandMap {
  readonly data: Uint8Array;
}

/** The share of each palette in bytes, four palettes a point. The next four follow after all points. */
interface CountryMap extends LandMap {
  readonly shares: Uint8Array;
}

export interface LandMaps {
  readonly dry: DryMap;
  readonly countries: CountryMap;
}

const byteOf = (share: number): number => Math.round(clamp(share) * 255);

/** What `at` says of every point of a map. */
function eachPoint(
  { n, span }: LandMap,
  at: (x: number, z: number, point: number) => void,
): void {
  const middle = (i: number): number => ((i + 0.5) / n - 0.5) * span;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) at(middle(i), middle(j), j * n + i);
  }
}

function dryMapOf({ plan, held }: MeasuredLand): DryMap {
  const map = { n: 512, span: plan.size + 80 };
  const { dryness } = careFrom(plan, held.care, NO_NOTES);
  const data = new Uint8Array(map.n * map.n);
  eachPoint(map, (x, z, point) => {
    data[point] = byteOf(dryness(x, z));
  });
  return { ...map, data };
}

/** `names` are all palettes in the order of their numbers. */
function countryMapOf(
  { plan, paletteSharesAt }: MeasuredLand,
  names: readonly string[],
): CountryMap {
  const span = Math.max(256, plan.size + 128);
  const map = { n: clamp(Math.ceil(span / 2), 256, 768), span };
  const all = map.n * map.n;
  const fours = Math.ceil(names.length / 4);
  const shares = new Uint8Array(all * fours * 4);
  eachPoint(map, (x, z, point) => {
    for (const [name, share] of paletteSharesAt(x, z)) {
      const k = names.indexOf(name);
      if (k < 0) throw new Error(`There is no palette ${name}.`);
      shares[(Math.floor(k / 4) * all + point) * 4 + (k % 4)] = byteOf(share);
    }
  });
  return { ...map, shares };
}

export const landMaps = (
  land: MeasuredLand,
  palettes: readonly string[],
): LandMaps => ({
  dry: dryMapOf(land),
  countries: countryMapOf(land, palettes),
});
