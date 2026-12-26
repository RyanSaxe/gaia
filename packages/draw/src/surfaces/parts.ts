// What a spot of a house is a part of. A finished house only knows the paint of its
// surfaces. That and how a surface lies tell the parts apart that a painter of houses
// has to know.

import { RAMPS, type Ramp } from "@gaia/palettes";
import type { Dyes } from "../light/dyes.ts";

/** Parts by their numbers. */
export const PARTS = [
  "none",
  "wall",
  "roof",
  "wood",
  "stone",
  "door",
  "window",
  "leaves",
  "ground",
] as const;
export type Part = (typeof PARTS)[number];

export const numberOf = (part: Part): number => PARTS.indexOf(part);

/** What each ramp stands for on a surface where nothing else tells. */
const PART_OF: Readonly<Record<Ramp, Part>> = {
  ochre: "wall",
  cream: "wall",
  rosy: "wall",
  white: "wall",
  bone: "wall",
  clay: "roof",
  slate: "roof",
  thatch: "roof",
  timber: "wood",
  bark: "wood",
  stone: "stone",
  lichen: "stone",
  lead: "stone",
  rust: "stone",
  // Doors and shutters are what has the bright paints.
  sky: "door",
  gold: "door",
  canna: "door",
  blue: "door",
  rose: "door",
  coral: "door",
  poppy: "door",
  sun: "door",
  lily: "door",
  daisy: "door",
  violet: "door",
  blossom: "door",
  glass: "window",
  glassHigh: "window",
  glassLow: "window",
  dark: "window",
  room: "window",
  lamp: "window",
  leaf: "leaves",
  deep: "leaves",
  ivy: "leaves",
  moss: "leaves",
  crown: "leaves",
  oak: "leaves",
  birch: "leaves",
  woods: "leaves",
  mist: "leaves",
  lawn: "ground",
  wild: "ground",
  soil: "ground",
  earth: "ground",
  straw: "ground",
  water: "ground",
  foam: "ground",
};

/** The part that each row of the ramps stands for. */
export const PART_OF_ROW: readonly number[] = RAMPS.map((ramp) =>
  numberOf(PART_OF[ramp]),
);

/** Marks with leaves have the last dye, which has every color in full: where only some samples of a pixel are leaves, no other dye comes out. */
export const LEAF_DYE = 7;
/** Most marks lie on a surface that tells the part. These are for those that stand free. */
const DYED = ["wall", "roof", "wood", "stone", "window", "ground"] as const;
export const partOfDye = (dye: number): number => {
  const part = dye === LEAF_DYE ? "leaves" : DYED[dye - 1];
  return part === undefined ? 0 : numberOf(part);
};
/** What a mark of a ramp shows. Whatever grows has bright paints as well. */
const dyeOf = (ramp: Ramp): number => {
  const dye = DYED.indexOf(PART_OF[ramp] as (typeof DYED)[number]);
  return dye < 0 ? LEAF_DYE : dye + 1;
};
export const MARK_DYES: Dyes = Object.fromEntries(
  RAMPS.map((ramp) => [ramp, dyeOf(ramp)]),
);
