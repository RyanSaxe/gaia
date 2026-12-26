// How far each volume of a home has come down.

import type { Stream } from "@gaia/numbers";
import type { Care } from "./care.ts";
import type { HomePlan } from "./plan.ts";
import type { Both, Side, Volume } from "./volumes.ts";

export interface Ruin {
  /** How hard the years were on it, about 1. */
  readonly fate: number;
  /** How much of its roof is gone, and how far its walls are broken. */
  readonly gone: number;
  readonly broke: number;
  /** How likely each of its gables still stands. */
  readonly stands: number;
  /** The end that kept some of its roof, and how much of the length that is. */
  readonly kept?: { readonly end: Side; readonly share: number };
  /** Which gables still stand, where its walls are broken. */
  readonly up?: Both<boolean>;
}
export type Ruins = ReadonlyMap<Volume, Ruin>;

/** Of what the years haven't touched. */
export const WHOLE: Ruin = { fate: 1, gone: 0, broke: 0, stands: 1 };

/** The great rooms outlast the sheds. */
const isWeak = ({ skin, id }: Volume): boolean =>
  skin === "rough" || skin === "posts" || id === "outshut" || id === "part 1";

function failing(v: Volume, fate: number): Ruin {
  const isDown = isWeak(v) && fate > 0.9;
  const gone = Math.min(0.72, 0.42 * fate) + (isDown ? 0.5 : 0);
  return { fate, gone, broke: isDown ? 0.75 : 0, stands: 1 };
}

/** In a ruin one corner may keep a little of its roof. The end that does has its walls too. */
function ruined(
  v: Volume,
  i: number,
  fate: number,
  last: number,
  rand: Stream,
): Ruin {
  const stands = i < 2 ? 0.85 : 0.4;
  // A tower stands longest.
  if (v.id === "tower" && last > 0.5) {
    return { fate, gone: 0.68, broke: 0, stands };
  }
  if (i > 0 || last >= 0.45) return { fate, gone: 1, broke: 1, stands };
  const end = rand.next() < 0.5 ? -1 : 1;
  const kept = { end, share: rand.range(0.3, 0.46) } as const;
  return { fate, gone: 0.8, broke: 1, stands, kept };
}

/** The volumes that are left, and how far each has come down. */
export function decayed(
  plan: HomePlan,
  { broken }: Care,
  rand: Stream,
): { readonly plan: HomePlan; readonly ruins: Ruins } {
  const last = rand.next();
  // A turret hung on a corner falls with it.
  const volumes = plan.volumes.filter((v) => broken <= 0.8 || !v.hangs);
  const ruins = new Map<Volume, Ruin>();
  for (const [i, v] of volumes.entries()) {
    const fate = rand.range(0.6, 1.3);
    if (broken <= 0) ruins.set(v, { ...WHOLE, fate });
    else if (broken < 0.8) ruins.set(v, failing(v, fate));
    else ruins.set(v, ruined(v, i, fate, last, rand));
  }
  return { plan: { ...plan, volumes }, ruins };
}
