// Ramps differ in brightness at the same light: straw is far paler than lawn, and
// every country has its own. Things that grow together must stay close in value, or
// dead grass burns like flames in green. This gives the shift of tone that brings one
// ramp near another's brightness.

import { clamp } from "@gaia/numbers";
import {
  type Colors,
  type Country,
  PALETTES,
  type Ramps,
  rampsAtNoon,
} from "@gaia/palettes";
import type { PaletteMix } from "../relief/regions.ts";
import type { Row } from "./covers.ts";

function brightness(ramp: Colors, v: number): number {
  const t = clamp(v) * (ramp.length - 1);
  const i = Math.min(ramp.length - 2, Math.floor(t));
  const of = (k: number): number => {
    const color = ramp[k] as number;
    return (
      0.3 * (color >> 16) + 0.59 * ((color >> 8) & 255) + 0.11 * (color & 255)
    );
  };
  return of(i) + (of(i + 1) - of(i)) * (t - i);
}

/** The shift that makes a ramp as bright as lawn in plain daylight. */
function evening(ramps: Ramps, row: Row): number {
  let shift = 0;
  for (const v of [0.45, 0.6, 0.72]) {
    const want = brightness(ramps.lawn, v);
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 20; i++) {
      const m = (lo + hi) / 2;
      if (brightness(ramps[row], m) < want) lo = m;
      else hi = m;
    }
    shift += (lo - v) / 3;
  }
  return shift;
}

/** How much of that each ramp of the ground takes. Trodden earth keeps its own light, so a way leads the eye. */
const HOW: Partial<Record<Row, number>> = {
  wild: 0.7,
  straw: 0.7,
  soil: 0.6,
  stone: 0.62,
  moss: 1,
  bark: 0.75,
};
const SHARES = Object.entries(HOW) as [Row, number][];

/** How many ramps are shifted. */
export const LIFTED = SHARES.length;
const PLACE = new Map(SHARES.map(([row], i) => [row, i]));

/** For each country, the shift of each lifted ramp. */
const LIFTS = new Map<string, readonly number[]>(
  (Object.keys(PALETTES) as Country[]).map((country) => {
    const ramps = rampsAtNoon(country);
    return [country, SHARES.map(([row, share]) => evening(ramps, row) * share)];
  }),
);

/** The shifts where two countries meet, by how much of each is here. */
export function liftsOf({ a, b, weight }: PaletteMix): readonly number[] {
  const first = LIFTS.get(a) as readonly number[];
  if (a === b) return first;
  const second = LIFTS.get(b) as readonly number[];
  const rest = 1 - weight;
  const all = rest + weight;
  return first.map((v, i) => (v * rest + (second[i] as number) * weight) / all);
}

/** The tone to add to a stroke or a wash of this ramp at a spot, so that it sits in the ground beside it. */
export function levelOf(
  { lifts }: { readonly lifts: ArrayLike<number> },
  row: Row,
): number {
  const i = PLACE.get(row);
  return i === undefined ? 0 : (lifts[i] as number);
}
