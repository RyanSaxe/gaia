// The ways between places, painted: trodden earth with old stones sunk in it, single
// stones through grass, cobbles where a way runs through a village, steps wherever it
// climbs, and planks or flat stones where it meets water.

import type { Paint, Planter } from "@gaia/forms";
import { type Notes, PATCH } from "@gaia/plan";
import { type Square, dice, isIn } from "../dice.ts";
import { Masonry } from "../masonry.ts";
import { crossOn } from "./bridge.ts";
import { cobblesOn } from "./cobbles.ts";
import { steppingOn, sunkOn } from "./flags.ts";
import { flightOn } from "./flight.ts";
import type { Cut, Site } from "./site.ts";
import { earthOn, ribbonOn } from "./strip.ts";
import { edgeOn, troddenOn } from "./trodden.ts";
import type { Walk } from "./walk.ts";
import type { Ways } from "./ways.ts";

/** Meters about a square from where a way still reaches into it. */
const BESIDE = 2;

function noteAll(notes: Notes, { x, z, size }: Square): void {
  const reach = size / 2 + BESIDE;
  for (let u = -reach; u < reach + PATCH; u += PATCH) {
    for (let v = -reach; v < reach + PATCH; v += PATCH) {
      notes.at(x + Math.min(u, reach), z + Math.min(v, reach));
    }
  }
}

/** What of a way lies in a square or beside it. */
function cutOf(walk: Walk, q: Square): Cut | undefined {
  const reach = q.size / 2 + BESIDE;
  if (!walk.isNear(q.x, q.z, reach)) return undefined;
  const own: number[] = [];
  for (let i = 0; i < walk.count; i++) {
    const dx = (walk.x[i] as number) - q.x;
    const dz = (walk.z[i] as number) - q.z;
    if (Math.abs(dx) < reach && Math.abs(dz) < reach) own.push(i);
  }
  return own.length > 0 ? { walk, own } : undefined;
}

/** Paints one way, all but the earth that is painted for all of them. */
function wayOn(site: Site, cut: Cut): void {
  const { detail } = site.q;
  // Over the valley a way is one ribbon, whatever it is made of close to.
  if (detail > 0) ribbonOn(site, cut);
  if (detail === 2) return;
  flightOn(site, cut);
  if (cut.walk.isStepping) return steppingOn(site, cut);
  cobblesOn(site, cut);
  sunkOn(site, cut);
}

/** Paints every way in a square. */
export function waysOn(
  paint: Paint,
  planter: Planter,
  ways: Ways,
  q: Square,
): void {
  const stones = new Masonry();
  const site: Site = { paint, planter, stones, ways, q };
  // A way that isn't near is told by its absence, so the whole square is noted.
  noteAll(ways.field.ground.notes, q);
  const cuts = ways.walks.flatMap((walk) => cutOf(walk, q) ?? []);
  const isNear = q.detail === 0;
  if (cuts.length > 0 && isNear) earthOn(site);
  for (const cut of cuts) wayOn(site, cut);
  if (cuts.length > 0 && isNear) troddenOn(site);
  if (cuts.length > 0 && q.detail < 2) edgeOn(site);
  const { seed } = ways.field.ground;
  for (const [i, c] of ways.crossings.entries()) {
    if (isIn(q, c.x, c.z)) crossOn(site, c, dice(seed, i, 0, 7));
  }
  stones.done(paint);
}
