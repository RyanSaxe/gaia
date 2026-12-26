// Whether anybody could see something change. What comes late, or has to go, waits
// until nobody can.

import type { Camera } from "@gaia/draw";
import { CELL } from "../../../builder/records.ts";

export interface Place {
  readonly x: number;
  readonly z: number;
}

/** Where something stands. */
export interface Spot extends Place {
  /** The lowest corner of the cell that is drawn in its place from some distance on. */
  readonly cell?: Place;
}

/** Meters over the ground that decide how something at a spot is drawn: to its cell's nearest edge, or to the spot itself if no cell takes over from it. */
export function offFrom({ x, z, cell }: Spot, from: Place): number {
  if (!cell) return Math.hypot(x - from.x, z - from.z);
  return Math.hypot(
    Math.max(cell.x - from.x, from.x - cell.x - CELL, 0),
    Math.max(cell.z - from.z, from.z - cell.z - CELL, 0),
  );
}

/** Radians somebody may turn before the next picture. */
const TURN = 0.15;

/** How far to each side the ground of a picture reaches, in radians. Looking up or down its corners reach farther round, and from straight above everywhere. */
function halfOf({ eye: { pitch }, lens }: Camera): number {
  const up = Math.tan(lens.upright / 2);
  const deep = Math.cos(pitch) - up * Math.abs(Math.sin(pitch));
  if (deep <= 0) return Math.PI;
  return Math.atan2((up * lens.width) / lens.height, deep) + TURN;
}

/** Whether something that stands at these spots, and reaches so many meters round each, may be seen while it makes a difference, which it does up to so many meters off. */
export function isInSight(
  camera: Camera,
  spots: readonly Spot[],
  until: number,
  wide: number,
): boolean {
  const { at, yaw } = camera.eye;
  const half = halfOf(camera);
  const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
  const eye = { x: at[0], z: at[2] };
  return spots.some((spot) => {
    if (offFrom(spot, eye) > until) return false;
    const [dx, dz] = [spot.x - eye.x, spot.z - eye.z];
    const off = Math.hypot(dx, dz);
    if (off <= wide) return true;
    const aside = Math.abs(Math.atan2(-dx * c + dz * s, -dx * s - dz * c));
    return aside < half + Math.asin(wide / off);
  });
}
