// What a foot comes down on at any place, and how well the land is kept there. Whoever
// lets a person walk asks here, so a step sounds like the ground that is painted.

import { NEAR, troddenOn } from "./ground/index.ts";
import { leafy } from "./ground/skin.ts";
import type { Crossing } from "./ground/ways/tracks.ts";
import type { MeasuredLand } from "./held.ts";

/** All that a foot can come down on. */
export const UNDERFOOT = ["grass", "leaves", "earth", "stone", "wood"] as const;
export type Underfoot = (typeof UNDERFOOT)[number];

export interface Footfall {
  readonly under: (x: number, z: number) => Underfoot;
  /** How whole the land looks, from 0 to 1. */
  readonly care: (x: number, z: number) => number;
}

/** Meters between the points at which the ground is asked. */
const FINE = 0.5;
/** From how much wear on a way is bare, and from how much village on it is laid with stones. */
const BARE = 0.45;
const LAID = 0.5;
/** So far past the water and past its sides, in meters, a foot still hears a crossing. */
const PAST = 0.6;
const BESIDE = 0.35;

/** Whether a foot at a place is on a crossing. */
function isOn({
  x,
  z,
  turn,
  half,
  halfWay,
}: Crossing): (px: number, pz: number) => boolean {
  const along = Math.sin(turn);
  const across = Math.cos(turn);
  const wide = Math.max(halfWay / 2, 0.5) + BESIDE;
  return (px: number, pz: number): boolean => {
    const dx = px - x;
    const dz = pz - z;
    return (
      Math.abs(dx * along + dz * across) < half + PAST &&
      Math.abs(dx * across - dz * along) < wide
    );
  };
}

/** The ground of a land as feet know it. */
export function footfallOn(land: MeasuredLand): Footfall {
  const { ground, waysEach } = troddenOn(land);
  const near = waysEach(NEAR);
  const fine = waysEach(FINE);
  const decks = land.held.tracks.crossings.map((crossing) => ({
    isUnder: isOn(crossing),
    by: crossing.by,
  }));
  return {
    under: (x, z): Underfoot => {
      const deck = decks.find(({ isUnder }) => isUnder(x, z));
      if (deck !== undefined) return deck.by === "planks" ? "wood" : "stone";
      const spot = fine.field.spot(x, z);
      if (Math.max(near.wear(x, z), spot.worn) > BARE) {
        return fine.village(x, z) > LAID ? "stone" : "earth";
      }
      return leafy(spot) > 0.5 ? "leaves" : "grass";
    },
    care: (x, z) => ground.lie(x, z).quality,
  };
}
