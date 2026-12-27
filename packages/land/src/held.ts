// What is measured of a painted land once, for all threads.

import { type Files, NO_NOTES, type Plan } from "@gaia/plan";
import { type CareMap, careOf } from "./care.ts";
import { type Settled, settledIn } from "./settled.ts";
import { speakersOf } from "./ground/lie.ts";
import { type Tracks, tracksOf, wayTracks } from "./ground/ways/tracks.ts";
import {
  type GroundTables,
  type Land,
  type LandPlan,
  groundTables,
  landFrom,
} from "./relief/land.ts";
import { allShared } from "./relief/shared.ts";
import { type Waterside, watersideOf } from "./relief/waterside.ts";
import { yardFiles, yardTracks } from "./yards/lawn.ts";
import { plotsOf } from "./yards/plots.ts";
import { type PackedYards, packedYards } from "./yards/packed.ts";

/** Everything that is measured once. Its large tables lie in shared memory, so it can be posted to any thread. */
export interface Measured extends GroundTables {
  /** What stands at the edges of the water. */
  readonly waterside: Waterside;
  /** How cared for the land looks. */
  readonly care: CareMap;
  /** Which places and things have a say about the ground near them. */
  readonly speakers: Files;
  /** The ways of the plan, and the paths of yards after them. */
  readonly tracks: Tracks;
  readonly yards: PackedYards;
  /** Which yards are near a place. */
  readonly yardFiles: Files;
}

/** A land with all that was measured of it. */
export interface MeasuredLand extends Land {
  readonly held: Measured;
}

/** Measures the land of a plan. One thread does this, and hands it to all others. `before` is what was measured of the same land last time (`settledOf`). */
export function measured(plan: Plan, before?: Settled): Measured {
  const keep = settledIn(plan, before);
  const tables = groundTables(plan, before);
  const land = landFrom(plan, tables, NO_NOTES);
  const yards = plotsOf(land);
  return {
    ...tables,
    ...allShared({
      waterside: watersideOf(land),
      care: keep.care(careOf(plan, keep.voice)),
      speakers: speakersOf(plan),
      tracks: tracksOf(land, [...wayTracks(land), ...yardTracks(land, yards)]),
      yardFiles: yardFiles(yards),
      yards: packedYards(yards),
    }),
  };
}

/** The land of a plan, as any thread has it at once. Whoever makes pieces that are kept gives the notes. */
export const landOf = (
  plan: LandPlan,
  held: Measured,
  notes = NO_NOTES,
): MeasuredLand => ({ ...landFrom(plan, held, notes), held });
