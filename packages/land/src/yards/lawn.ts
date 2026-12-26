// What yards do to the ground they lie on: their paths are ways of their own, their
// lawns are tended or wild as their homes are, and nothing is sown where they have
// planted.

import { type Files, type Notes, boxAbout, drawerOf, filed } from "@gaia/plan";
import type { Lie } from "../ground/lie.ts";
import type { Track } from "../ground/ways/tracks.ts";
import type { Land } from "../relief/land.ts";
import { type Plant, type Yard, isWithin } from "./yard.ts";

/** How far past a yard's own reach its flowers may have seeded, in meters. */
const SPILL = 2;

/** Which yards have a say about the ground near a place. */
export const yardFiles = (yards: readonly Yard[]): Files =>
  filed(
    16,
    yards.map((y) => boxAbout(y.x, y.z, y.radius + SPILL)),
  );

/** Whether a path climbs. There the ground makes steps, and those want a trodden way, while single stones suit level ground. */
const climbs = (
  { rough }: Pick<Land, "rough">,
  path: NonNullable<Yard["path"]>,
): boolean =>
  path.some(([x, z], i) => {
    const before = path[i - 2];
    if (before === undefined) return false;
    const up = Math.abs(rough(x, z) - rough(...before));
    return up > 0.16 * Math.hypot(x - before[0], z - before[1]);
  });

/** The paths of all yards as ways. */
export const yardTracks = (land: Land, yards: readonly Yard[]): Track[] =>
  yards.flatMap(({ path, care, rank, isHome, seed }): Track[] => {
    if (path === undefined) return [];
    const isStepping =
      isHome && care > 1 && seed % 5 < 2 && !climbs(land, path);
    return [
      { points: path, half: care < 2 ? 0.4 : 0.5 + 0.05 * rank, isStepping },
    ];
  });

type Changing = { -readonly [K in keyof Lie]: Lie[K] };

const isBy = (p: Plant, x: number, z: number, far: number): boolean =>
  Math.abs(p.x - x) < far && Math.abs(p.z - z) < far;

/** The ground inside a yard. Someone who cares keeps it mown, and where nobody does grass stands high about everything. */
function kept(l: Changing, y: Yard, x: number, z: number): void {
  const deep = isWithin(y, x, z, 0.8) ? 1 : 0.5;
  const { care } = y;
  l.quality = l.quality + (care / 4 - l.quality) * deep;
  const trodden = care > 1 ? 0.1 : 0;
  l.worn = Math.min(l.worn, care > 2 ? 0.25 : trodden);
  if (care > 2) {
    const mown = (care > 3 ? 1 : 0.92) * (deep < 1 ? 0.75 : 1);
    l.mown = Math.max(l.mown, mown);
    l.nook = 0;
  } else {
    l.mown = 0;
    l.nook = Math.max(l.nook, (care > 1 ? 0.47 : 0.5) * deep);
  }
}

/** Nothing else is sown on a bed. */
function planted(l: Changing): void {
  l.mown = 1;
  l.flowers = 0;
}

/** The ground of a land with its yards on it. */
export function withYards(
  lieAt: (x: number, z: number) => Lie,
  yardAt: (i: number) => Yard,
  files: Files,
  notes: Notes,
): (x: number, z: number) => Lie {
  const drawerAt = drawerOf(files, notes);
  return (x, z) => {
    const l: Changing = lieAt(x, z);
    const drawer = drawerAt(x, z);
    const to = files.starts[drawer + 1] as number;
    for (let k = files.starts[drawer] as number; k < to; k++) {
      const y = yardAt(files.things[k] as number);
      if (isWithin(y, x, z, 0)) {
        kept(l, y, x, z);
        if (y.plants.some((p) => isBy(p, x, z, 0.7))) planted(l);
      } else if (
        y.plants.some((p) => p.by === "outside" && isBy(p, x, z, 0.6))
      ) {
        planted(l);
      }
    }
    return l;
  };
}
