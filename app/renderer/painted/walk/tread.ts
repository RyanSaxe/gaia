// One short move of a body, and the way it finds round what stops it.

import type { Free, Ground } from "./ground.ts";

/** Where a body is while it moves. */
export interface Treading {
  readonly x: number;
  readonly z: number;
  /** How high its feet stand on low things. */
  readonly on: number;
  /** Which way round the last thing was passed: 1 or -1. */
  readonly side: number;
}

/** The turns away from the wished way that are tried, in radians. */
const TURNS = [0.6, 1.1, 1.5];

/** Tries one short move, or slides along what is in the way. Only somebody whom it stops looks for a way round it, on the side taken last if both are open. */
export function tread(
  ground: Ground,
  at: Treading & { readonly eye: number },
  [mx, mz]: readonly [number, number],
  reach: number,
): Treading {
  const long = Math.hypot(mx, mz);
  const feet = ground.floor(at.x, at.z) + reach;
  const clear = (x: number, z: number): Free =>
    ground.clear(x, z, feet, at.eye);
  const to = clear(at.x + mx, at.z + mz);
  const [gx, gz] = [to.x - at.x, to.z - at.z];
  const straight = { x: to.x, z: to.z, on: to.lift, side: at.side };
  const won = (gx * mx + gz * mz) / long;
  if (won > 0.5 * long || Math.hypot(gx, gz) > 0.2 * long) return straight;
  const [ux, uz] = [mx / long, mz / long];
  for (const turn of TURNS) {
    for (const side of [at.side, -at.side]) {
      const c = Math.cos(turn);
      const s = Math.sin(turn) * side;
      const [vx, vz] = [ux * c - uz * s, uz * c + ux * s];
      const go = clear(at.x + vx * long, at.z + vz * long);
      if ((go.x - at.x) * vx + (go.z - at.z) * vz < 0.7 * long) continue;
      // It is a way round only if the first direction opens again within a stride or two.
      const [px, pz] = [at.x + vx * 0.9, at.z + vz * 0.9];
      const open = clear(px + ux * 0.5, pz + uz * 0.5);
      if ((open.x - px) * ux + (open.z - pz) * uz > 0.35) {
        return { x: go.x, z: go.z, on: go.lift, side };
      }
    }
  }
  return straight;
}
