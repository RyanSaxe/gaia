// Makes one yard of the land: its edges, its beds and its signs.

import type { YardPlace } from "@gaia/land";
import {
  DOORSTEP,
  FAR,
  MIDDLE,
  type Skin,
  type Use,
  together,
} from "@gaia/pieces";
import { type LaidRecord, laid } from "../laid.ts";
import { farUses } from "./afar.ts";
import { lookOf } from "./looks.ts";
import { regionPalette } from "./palettes.ts";
import { DAYLIGHT, type NewPart, type Site } from "./site.ts";

export interface YardOrder {
  readonly type: "yard";
  readonly place: YardPlace;
}

export interface YardMade {
  /** None where it has no edge, plant or bush. */
  readonly records: readonly LaidRecord[];
  /** The parts that lie in it, for the cell it belongs to. */
  readonly uses: readonly Use[];
  readonly parts: readonly NewPart[];
}

/** The pickets of a fence and the logs of a stack are small, and there are many. Without them only the rails would stand from afar. */
const LEAST = 0.5;

export const makeYard = ({ place }: YardOrder, site: Site): YardMade =>
  site.ground(["yard", place], () => yardOf(place, site));

function yardOf(place: YardPlace, site: Site): YardMade {
  const { paints, plan } = site;
  const { id, x, z, radius, region } = place;
  const paint = paints.yard(id, 0);
  const solids = paint === undefined ? [] : paints.yardSolids(id);
  const parts = site.justUsed();
  if (paint === undefined) return { records: [], uses: [], parts };
  const own = regionPalette(plan, region);
  const { look } = lookOf([paint], {
    packing: {
      body: "thing",
      seed: id.length * 131 + 1,
      factsFor: site.factsFor,
      gathering: "cover",
      isNearOnly: true,
      isJoined: true,
    },
    shaping: {
      isStill: true,
      levels: [DOORSTEP, MIDDLE, ...FAR],
      ramps: DAYLIGHT,
      least: LEAST,
    },
    dress: (skins) =>
      together(skins).map((skin): Skin => ({
        ...skin,
        palette: [own, own, 0],
      })),
  });
  return {
    records: [laid({ type: "yard", id, x, z, radius, look, solids })],
    uses: farUses(paint.placed),
    parts,
  };
}
