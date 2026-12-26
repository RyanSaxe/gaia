// What comes and goes with the person, by the index in the record of the land.

import { WHOLE } from "@gaia/draw";
import {
  CELL,
  type CellRecord,
  type CloseIndex,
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

/** Finds in the index of the land where a record lies, if there is such a one. */
function finderIn({
  names,
  places,
}: CloseIndex): (name: string) => Pick<Item, "bytes" | "name" | "stretch">[] {
  const numbers = new Map(names.map((name, number) => [name, number]));
  return (name) => {
    const number = numbers.get(name);
    if (number === undefined) return [];
    const [file, from, length, bytes] = places.subarray(
      number * 4,
      number * 4 + 4,
    ) as unknown as readonly [number, number, number, number];
    return [{ name, stretch: { file, from, length }, bytes }];
  };
}

/** What comes and goes, the marks of trees and the clumps each for themselves. */
export interface Items {
  readonly marks: readonly Item[];
  readonly clumps: readonly Item[];
}

export function itemsOf(
  land: LandRecord,
  cells: readonly Pick<CellRecord, "i" | "j" | "clumps">[],
): Items {
  const find = finderIn(land.close);
  const builds = [...placesOf(land)];
  const marks = builds.flatMap(([build, places]) =>
    find(nameOf.near({ build })).map((found) => ({
      ...found,
      ...RULES.tree,
      places,
      needs: [],
    })),
  );
  const clumps = builds.flatMap(([build, places]) => [
    ...find(nameOf.clumps({ build, range: "own" })).map((found) => ({
      ...found,
      ...RULES.tree,
      places,
      needs: [],
    })),
    // These have no place: the cells that name them need them.
    ...find(nameOf.clumps({ build, range: "fine" })).map((found) => ({
      ...found,
      ...RULES.fine,
      places: [],
      needs: [],
    })),
  ]);
  const fines = cells.flatMap(({ i, j, clumps: list }) =>
    find(nameOf.fine({ i, j })).map((found) => ({
      ...found,
      ...RULES.fine,
      places: [middleOf(i, j)],
      needs: (list?.builds ?? []).map((build) =>
        nameOf.clumps({ build, range: "fine" }),
      ),
    })),
  );
  return { marks, clumps: [...clumps, ...fines] };
}

/** The most bytes of clumps that are near any place of a land so many meters wide. */
export function clumpBytes(clumps: readonly Item[], size: number): number {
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
