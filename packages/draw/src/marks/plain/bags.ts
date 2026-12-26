// The bags of plain marks that somebody holds, each with its levels from the finest on.

import type { Bag } from "@gaia/forms";
import type { PackedBag } from "@gaia/pieces";
import { LOOK_OF, type Look } from "../bags.ts";
import type { Pages } from "../chip/strip.ts";
import type { Rank } from "./fades.ts";
import { type Level, bytesOfLevel, holdLevel } from "./level.ts";

/** The levels of a bag as the files have them. */
export type Bags = Partial<Record<Bag, Omit<PackedBag, "farStrokes">>>;

export interface RankedLevel extends Level {
  readonly rank: Rank;
}

export interface HeldBag {
  readonly look: Look;
  /** Half the size of a usual mark as it was painted, in meters. */
  readonly radius: number;
  readonly levels: readonly RankedLevel[];
}

const RANKS = ["near", "middle", "far"] as const;

export function holdBags(pages: Pages, bags: Bags): HeldBag[] {
  return Object.entries(bags).map(([bag, { radius, ...levels }]) => ({
    look: LOOK_OF[bag as Bag],
    radius,
    levels: RANKS.flatMap((rank) => {
      const marks = levels[rank];
      return marks ? [{ ...holdLevel(pages, marks), rank }] : [];
    }),
  }));
}

const levelsOf = (bags: readonly HeldBag[]): readonly Level[] =>
  bags.flatMap(({ levels }) => levels);

export const bytesOfBags = (bags: readonly HeldBag[]): number =>
  levelsOf(bags).reduce((sum, level) => sum + bytesOfLevel(level), 0);

export function giveBags(pages: Pages, bags: readonly HeldBag[]): void {
  for (const { spot } of levelsOf(bags)) pages.give(spot);
}

/** The bags of a thing with the finest levels that came later. */
export function withNear(
  own: readonly HeldBag[],
  near: readonly HeldBag[],
): readonly HeldBag[] {
  const joined = own.map((bag) => {
    const finer = near.find(({ look }) => look === bag.look);
    return finer ? { ...bag, levels: [...finer.levels, ...bag.levels] } : bag;
  });
  const others = near.filter(
    ({ look }) => !own.some((bag) => bag.look === look),
  );
  return [...joined, ...others];
}
