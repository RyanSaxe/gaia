// What comes and goes with the person, by the index in the record of the land.

import { WHOLE } from "@gaia/draw";
import {
  CELL,
  type CellRecord,
  type LandRecord,
  RANGES,
} from "../../../builder/records.ts";
import { nameOf } from "./names.ts";
import { AHEAD, type Item, nearestOf } from "./near.ts";
import type { Place, Spot } from "./sight.ts";

/** Up to where something makes a difference. */
const RULES = {
  /** What a tree is drawn with until its cell is drawn as a whole: its marks as they were painted, and its own clumps. */
  tree: { until: WHOLE, wide: 10 },
  /** The finer clumps of a cell, from its middle on. */
  fine: { until: RANGES.coarse, wide: 45 },
} as const;

const middleOf = (i: number, j: number): Place => ({
  x: (i + 0.5) * CELL,
  z: (j + 0.5) * CELL,
});

const cellRound = ({ x, z }: Place): Place => ({
  x: Math.floor(x / CELL) * CELL,
  z: Math.floor(z / CELL) * CELL,
});

function placesOf(land: LandRecord): ReadonlyMap<string, readonly Spot[]> {
  const places = new Map<string, Spot[]>();
  for (const { build, stand } of land.things) {
    const own = places.get(build) ?? [];
    places.set(build, own);
    const at = { x: stand.at[0], z: stand.at[2] };
    own.push({ ...at, cell: cellRound(at) });
  }
  return places;
}

/** The files are named by the cell whose builds they hold. */
export function itemsOf(
  land: LandRecord,
  cells: readonly Pick<CellRecord, "i" | "j" | "fine" | "clumps">[],
): readonly Item[] {
  const places = placesOf(land);
  const builds = land.builds.flatMap(({ build, i, j, near, own, fine }) => {
    const at = places.get(build) ?? [];
    const common = { places: at, needs: [] };
    const clumps = (range: "own" | "fine"): string =>
      nameOf.clumps({ build, range });
    return [
      near && {
        ...common,
        ...RULES.tree,
        name: nameOf.near({ build }),
        file: `near_${i}_${j}`,
        bytes: near,
      },
      own && {
        ...common,
        ...RULES.tree,
        name: clumps("own"),
        file: `trees_${i}_${j}`,
        bytes: own,
      },
      // These have no place: the cells that name them need them.
      fine && {
        ...common,
        ...RULES.fine,
        name: clumps("fine"),
        file: `fine_${i}_${j}`,
        bytes: fine,
        places: [],
      },
    ].filter((item) => typeof item === "object");
  });
  const fines = cells.flatMap(({ i, j, clumps, fine }) => {
    if (!fine) return [];
    return {
      ...RULES.fine,
      name: nameOf.fine({ i, j }),
      file: `fine_${i}_${j}`,
      bytes: fine,
      places: [middleOf(i, j)],
      needs: (clumps?.builds ?? []).map((build) =>
        nameOf.clumps({ build, range: "fine" }),
      ),
    };
  });
  return [...builds, ...fines];
}

/** The most bytes of clumps that are near any place of a land so many meters wide. */
export function clumpBytes(items: readonly Item[], size: number): number {
  const clumps = items.filter(({ file }) => !file.startsWith("near_"));
  const byName = new Map(clumps.map((item) => [item.name, item]));
  const steps = Array.from(
    { length: Math.ceil(size / CELL) + 1 },
    (_, i) => i * CELL - size / 2,
  );
  const at = (x: number, z: number): number => {
    const near = new Set<Item>();
    for (const item of clumps) {
      if (nearestOf(item, { x, z }) >= item.until + AHEAD + CELL) continue;
      near.add(item);
      for (const name of item.needs) near.add(byName.get(name) as Item);
    }
    return [...near].reduce((sum, { bytes }) => sum + bytes, 0);
  };
  return Math.max(0, ...steps.flatMap((x) => steps.map((z) => at(x, z))));
}
