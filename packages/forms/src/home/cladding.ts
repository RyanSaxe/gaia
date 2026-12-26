import type { Vec3 } from "@gaia/numbers";
import { breach } from "./breach.ts";
import { type Share, coatOver } from "./coat.ts";
import { type Creeping, creepOver, isLushOf } from "./creeper.ts";
import { footing, timbers } from "./framing.ts";
import type { Site } from "./site.ts";
import { placeIn } from "./space.ts";
import type { Wall } from "./walls.ts";
import { wallSheet } from "./wallsheet.ts";

/** How many roses climb a wall. Ivy and wisteria carry some too where a house is loved. */
function rosesOn({ care, like }: Site, isFront: boolean): number {
  const isLoved = care.tended > 0.8;
  if (like.climber === "roses") {
    if (isLoved) return 1.35;
    return care.tended > 0 ? 0.8 : 0.45;
  }
  const carries = like.climber === "ivy" || like.climber === "wisteria";
  if (!carries || !isLoved) return 0;
  return isFront ? 0.6 : 0.3;
}

function creepingOn(site: Site, wall: Wall, i: number): Creeping {
  const { care, like, seed } = site;
  const isFront = wall.n[2] > 0.9;
  const loved = care.tended > 0.8 && like.climb > 0 ? 0.07 : 0;
  const lush = isLushOf(site) ? (wall.isGable && 0.2) || 0.06 : 0;
  const { fate } = site.ruinOf(wall.volume);
  return {
    seed: seed + 31 + i * 7,
    amount: like.climb + loved + lush + (isFront ? 0 : 0.03) + 0.1 * (fate - 1),
    roses: rosesOn(site, isFront),
  };
}

/** Paints every wall, once all its openings are cut: what climbs it, its coat, the stones at its foot, its timbers, and how it broke. Gives back how much of a climber there is on each. */
export function clad(site: Site): ReadonlyMap<Wall, Share> {
  const grown = new Map<Wall, Share>();
  for (const [i, wall] of site.walls.entries()) {
    const holes = site.holesIn(wall);
    const cuts = holes.flatMap(({ cut }) => cut ?? []);
    const sheet = wallSheet(site, wall, wall.line, cuts);
    const grownAt = creepOver(site, wall, sheet, creepingOn(site, wall, i));
    if (sheet.index.length === 0) continue;
    grown.set(wall, grownAt);
    const isSeen = (p: Vec3): boolean =>
      wall.runs === undefined
        ? !site.hides(p, wall.volume)
        : wall.isOn(placeIn(wall.back, ...p)[0]);
    coatOver(site, wall, sheet, grownAt, isSeen);
    const door = holes.find(({ isDoor }) => isDoor);
    const gap = door && ([door.x, door.w / 2 - 0.12] as const);
    footing(site, wall.frame, wall.w, isSeen, gap);
    timbers(site, wall);
    if (site.isBroken(wall.volume)) breach(site, wall, cuts);
  }
  return grown;
}
