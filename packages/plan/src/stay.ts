// Stands things where they stood before. What was there comes ahead of what is new,
// and gives way only where it has to: a house may come closer to its neighbor when it
// grows, and a plant that has no more room stays smaller.

import type { Block, Catalog } from "./blocks.ts";
import type { Choosing } from "./choosing.ts";
import { scaleOf } from "./focus.ts";
import { type CodeModel, type Coded, dirsOf } from "./model.ts";
import { cents, heldIn } from "./numbers.ts";
import { type Hold, Occupied, holdOf } from "./occupied.ts";
import type { Remembered, Stood } from "./remembered.ts";
import type { Seeds } from "./seeds.ts";
import { sizeOf } from "./steps.ts";
import type { Standing } from "./thing.ts";

/** Ground that is kept open for what is new, and not from what stood there first. */
const OPEN: ReadonlySet<Hold> = new Set<Hold>([
  "quiet",
  "meadow",
  "green",
  "door",
  "cliff",
]);
const OPEN_WATER: ReadonlySet<Hold> = new Set<Hold>([...OPEN, "water"]);
/** Places are kept in whole centimeters, so two things that just touched may overlap by one. */
const SLACK = 0.02;
/** Meters between the walls of two houses that both stood there before one of them grew. */
const NARROW = 3;
/** The shares of its size that a thing makes do with where its neighbors leave it no more. A house is as large as it is. */
export const SMALLER = [1, 0.85, 0.7, 0.55];

/** Sets something down where it stood, or gives nothing back where it no longer fits. */
export function standAgain(
  { entity, facts }: Coded,
  block: Block,
  was: Stood,
  occupied: Occupied,
  seeds: Seeds,
): Standing | undefined {
  const { x, z, turn, seat, keeper } = was;
  const { stature } = block.body;
  const full = was.scale ?? scaleOf(entity, block, seeds);
  const allow = block.requires?.includes("water") === true ? OPEN_WATER : OPEN;
  for (const share of stature === "walls" ? [1] : SMALLER) {
    const scale = share === 1 ? full : cents(full * share);
    const size = sizeOf(block, entity, scale);
    const disc = { x, z, ...size, as: holdOf(block) };
    if (!occupied.fits(disc, allow, { slack: SLACK, walls: NARROW })) continue;
    occupied.add(disc);
    return {
      entity,
      facts,
      block,
      seat,
      ...(keeper === undefined ? {} : { keeper }),
      x,
      z,
      turn,
      scale,
      ...size,
    };
  }
  return undefined;
}

/** Stands the definitions of all files where they stood, by the id of the file. */
export function definitionsAgain(
  model: CodeModel,
  had: Remembered,
  choosing: Choosing,
  occupied: Occupied,
): ReadonlyMap<string, readonly Standing[]> {
  const defs = new Map(
    dirsOf(model.root).flatMap((dir) =>
      dir.files.flatMap((file) =>
        file.defs.map((def) => [def.entity.id, { def, file }] as const),
      ),
    ),
  );
  const again = new Map<string, Standing[]>();
  for (const was of had.places) {
    const found = defs.get(was.id);
    if (found === undefined) continue;
    const { def, file } = found;
    // What a garden holds went with its house if that is not the one of its file any more.
    const isHere = was.keeper === undefined || was.keeper === file.entity.id;
    if (!isHere) continue;
    const block = choosing.block(def, was.seat);
    const s = standAgain(def, block, was, occupied, choosing.seeds);
    if (s !== undefined) heldIn(again, file.entity.id, () => []).push(s);
  }
  return again;
}

/** Everything small as it stood, so that a new house can look for ground where it is in the way of little. */
export function smallThings(
  had: Remembered | undefined,
  { blocks }: Catalog,
): Occupied {
  const small = new Occupied();
  const bodies = new Map(blocks.map(({ id, body }) => [id, body]));
  for (const { x, z, is } of had?.places ?? []) {
    const body = bodies.get(is);
    if (body === undefined || body.stature === "walls") continue;
    small.add({ x, z, foot: 0, reach: 0, as: body.stature });
  }
  return small;
}
