// The way a front looks, and how good that is: across the green, to water or
// downhill, and never into a bank, off a cliff or at a neighbor's wall.

import type { RegionChosen } from "./character.ts";
import { type Divided, cellAt } from "./divide.ts";
import type { Occupied } from "./occupied.ts";
import { chanceOf } from "./seeds.ts";
import type { Relief } from "./waters.ts";
import type { RoadGuide } from "./ways.ts";

/** A number for every place, such as its meters above the lake or to the nearest way. NaN where there is none. */
export type Field = (x: number, z: number) => number;

/** The middle of a hamlet: a green, or a pond, that its homes stand round and look across. */
export interface Green {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  /** Whether it is a pond. */
  readonly wet: boolean;
}

/** The ground a front looks out over. */
export interface Outlook {
  readonly d: Divided;
  readonly relief: Relief;
  readonly height: Field;
  readonly occupied: Occupied;
  /** Primary road spine when settling road-aligned village parcels. */
  readonly road?: RoadGuide;
}

/** A house that looks for the way to face. */
export interface Facing {
  readonly x: number;
  readonly z: number;
  readonly foot: number;
  readonly green: Green | undefined;
  readonly settling: RegionChosen["settling"];
  readonly seed: number;
}

/** What a front is drawn to: the middle of its hamlet, the shore, and the way down. */
function pullsOf(
  settling: RegionChosen["settling"],
  water: number,
): readonly [middle: number, shore: number, down: number] {
  if (settling === "waterside" && water < 60) return [0.5, 1.5, 0.2];
  return settling === "hillside" ? [0.6, 0.3, 0.9] : [1.7, 0.3, 0.2];
}

/** How level the ground round a house lies. A home cut deep into a slope shows only its roof, and one at the coast would hang over it. */
function unevenness(
  height: Field,
  { x, z, foot }: Facing,
  sill: number,
): { readonly bank: number; readonly edge: number } {
  let low = sill;
  let high = sill;
  let edge = 0;
  for (let k = 0; k < 8; k++) {
    const sx = Math.sin(k * 0.7854);
    const sz = Math.cos(k * 0.7854);
    const y = height(x + sx * foot, z + sz * foot);
    if (y < low) low = y;
    if (y > high) high = y;
    if (Number.isNaN(height(x + sx * (foot + 6), z + sz * (foot + 6)))) {
      edge += 2;
    }
  }
  return { bank: 0.7 * Math.max(0, high - low - 1), edge };
}

/** How strongly a house's front turns toward a passing lane, and which way that lane lies. */
function roadPullOf(
  road: RoadGuide | undefined,
  { x, z, foot, settling }: Facing,
  water: number,
): { readonly dx: number; readonly dz: number; readonly pull: number } {
  const hit = road?.nearest(x, z);
  if (hit === undefined || hit.dist >= foot + 36) {
    return { dx: 0, dz: 0, pull: 0 };
  }
  const near = Math.max(0, 1 - Math.max(0, hit.dist - foot - 7) / 29);
  const weight = settling === "waterside" && water < 16 ? 1.5 : 2.8;
  return { dx: hit.dx, dz: hit.dz, pull: near * weight };
}

/** Returns the best way to face, and what it is worth. */
export function facingOf(
  { d, relief, height, occupied, road }: Outlook,
  house: Facing,
): readonly [turn: number, worth: number] {
  const { x, z, foot, green, settling, seed } = house;
  const wetAt = (px: number, pz: number): number => {
    const q = cellAt(d, px, pz);
    return q < 0 ? NaN : (relief.toWater[q] as number);
  };
  const sill = height(x, z);
  const water = wetAt(x, z);
  const gx = (green?.x ?? x) - x;
  const gz = (green?.z ?? z) - z;
  const away = Math.hypot(gx, gz) || 1;
  const [middle, shore, down] = pullsOf(settling, water);
  const lane = roadPullOf(road, house, water);

  /** What the lie of the land ahead is worth. */
  const slopeAhead = (sx: number, sz: number, start: number): number => {
    let s = start;
    let up = 0;
    let fall = 0;
    for (const far of [3, 7, 11, 15]) {
      const y = height(x + sx * (foot + far), z + sz * (foot + far));
      if (Number.isNaN(y)) {
        s -= 0.6;
        continue;
      }
      up = Math.max(up, y - sill);
      fall = Math.max(fall, sill - y);
    }
    return (
      s +
      (down * Math.min(1, fall / 2) -
        2.4 * Math.max(0, up - 0.3) -
        0.7 * Math.max(0, fall - 1.8))
    );
  };
  const worthOf = (k: number, sx: number, sz: number): number => {
    const wet = wetAt(x + sx * 9, z + sz * 9);
    let s =
      middle * ((sx * gx + sz * gz) / away) +
      lane.pull * (sx * lane.dx + sz * lane.dz) +
      0.12 * chanceOf(seed + k);
    if (water < 60 && !Number.isNaN(wet)) s += shore * ((water - wet) / 9);
    if (wetAt(x + sx * (foot + 3), z + sz * (foot + 3)) < 4) s -= 3;
    s = slopeAhead(sx, sz, s);
    const px = x + sx * (foot + 9);
    const pz = z + sz * (foot + 9);
    return occupied.toward("walls", px, pz, 4) < 4 ? s - 1.5 : s;
  };
  let best = 0;
  let most = -Infinity;
  for (let k = 0; k < 24; k++) {
    const angle = (k / 24) * Math.PI * 2;
    const worth = worthOf(k, Math.sin(angle), Math.cos(angle));
    if (worth > most) {
      most = worth;
      best = angle;
    }
  }
  const { bank, edge } = unevenness(height, house, sill);
  return [Math.round(best * 1000) / 1000, most - bank - edge];
}
