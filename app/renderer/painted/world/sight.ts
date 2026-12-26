// Whether anybody could see something change. What comes late, or has to go, waits
// until nobody can.

import type { Camera } from "@gaia/draw";

export interface Place {
  readonly x: number;
  readonly z: number;
}

/** Between which distances from the eye something makes a difference, in meters. */
export type Reach = readonly [from: number, to: number];

/** Radians somebody may turn before the next picture. */
const TURN = 0.15;

/** How far to each side the ground of a picture reaches, in radians. Looking up or down its corners reach farther round, and from straight above everywhere. */
function halfOf({ eye: { pitch }, lens }: Camera): number {
  const up = Math.tan(lens.upright / 2);
  const deep = Math.cos(pitch) - up * Math.abs(Math.sin(pitch));
  if (deep <= 0) return Math.PI;
  return Math.atan2((up * lens.width) / lens.height, deep) + TURN;
}

/** Whether something that stands at these places, and reaches so many meters round each, may be seen at a distance at which it makes a difference. */
export function isInSight(
  camera: Camera,
  places: readonly Place[],
  [from, to]: Reach,
  wide: number,
): boolean {
  const { at, yaw } = camera.eye;
  const half = halfOf(camera);
  const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
  return places.some(({ x, z }) => {
    const [dx, dz] = [x - at[0], z - at[2]];
    const off = Math.hypot(dx, dz);
    if (off < from || off > to) return false;
    if (off <= wide) return true;
    const aside = Math.abs(Math.atan2(-dx * c + dz * s, -dx * s - dz * c));
    return aside < half + Math.asin(wide / off);
  });
}
