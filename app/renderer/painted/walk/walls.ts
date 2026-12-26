// How a person nears what they can't pass: along the foot of ground too steep to hold
// them, and no closer to a wide wall than they can still see something of it.

import { lerp } from "@gaia/numbers";
import { BODY, type Flat, type Ground, slopeAt } from "./ground.ts";

type Pace = readonly [vx: number, vz: number];

/** The pace of somebody who nears ground too steep to hold them, and the side they take. They are turned along its foot, as along a wall. */
export function alongSteep(
  ground: Ground,
  at: Flat & { readonly side: number },
  [vx, vz]: Pace,
): { readonly pace: Pace; readonly side: number } {
  const same = { pace: [vx, vz], side: at.side } as const;
  const v = Math.hypot(vx, vz);
  if (v < 0.1) return same;
  const ahead = 0.6 + 0.12 * v;
  const slope = slopeAt(
    ground,
    at.x + (vx / v) * ahead,
    at.z + (vz / v) * ahead,
  );
  const { hold, dx, dz } = slope;
  const up = -(vx * dx + vz * dz);
  if (hold === 0 || up <= 0) return same;
  // What is left leads to one side, and whoever comes squarely goes on to the side they went last.
  const [tx, tz] = [vx + dx * up, vz + dz * up];
  const t = tz * dx - tx * dz;
  const side = Math.abs(t) > 0.1 * v ? Math.sign(t) : at.side;
  const go = side * Math.max(Math.abs(t), 0.4 * v);
  return { pace: [lerp(vx, -dz * go, hold), lerp(vz, dx * go, hold)], side };
}

/** How far from a wall that hides everything whoever walks up to it comes to a halt, in meters from the eye. Closer, there is nothing but plaster to be seen. */
const VIEW = 1.5;
const NEAR = VIEW - BODY;
/** How wide it has to be to both sides. */
const WIDE = 0.9;

/** Where a body would stand in a wall: how deep, and which way leads out. */
interface Hit {
  readonly deep: number;
  readonly nx: number;
  readonly nz: number;
}

/** Feels for a wall at so many meters ahead and beside. */
type Feel = (ahead: number, aside?: number) => Hit;

/** The first wall ahead within reach, and how far it is. */
function firstWall(
  meet: Feel,
  reach: number,
  toward: (hit: Hit) => number,
): { readonly hit: Hit; readonly far: number } | undefined {
  // Even a thin wall is felt from one place to the next. Whoever would be past its middle feels for it a little nearer.
  for (let ahead = 0.3; ahead < reach + 0.5; ahead += 0.5) {
    let far = Math.min(ahead, reach);
    let hit = meet(far);
    if (hit.deep < 0.01) continue;
    if (toward(hit) < 0) hit = meet((far -= 0.25));
    // Which way a wall faces is told best where a body only just touches it.
    if (hit.deep > 0.1) {
      const back = far - (hit.deep - 0.05) / Math.max(0.3, toward(hit));
      const first = meet(back);
      if (first.deep > 0.01) return { far: back, hit: first };
    }
    return { far, hit };
  }
  return undefined;
}

/** The pace of somebody who walks up to a wide wall that hides everything: it ebbs away in time, and closer than VIEW they go back a little if they can. */
export function beforeWall(
  ground: Ground,
  at: Flat,
  feet: number,
  [vx, vz]: Pace,
): Pace {
  const v = Math.hypot(vx, vz);
  if (v < 0.1) return [vx, vz];
  const [dx, dz] = [vx / v, vz / v];
  const reach = NEAR + 0.15 * v;
  if (!ground.isWalled({ ...at, feet }, { dx, dz }, reach + BODY)) {
    return [vx, vz];
  }
  const meet: Feel = (ahead, aside = 0) => {
    const x = at.x + dx * ahead - dz * aside;
    const z = at.z + dz * ahead + dx * aside;
    const to = ground.wall(x, z, feet);
    const deep = Math.hypot(to.x - x, to.z - z);
    return { deep, nx: (to.x - x) / (deep || 1), nz: (to.z - z) / (deep || 1) };
  };
  const toward = ({ nx, nz }: Hit): number => -(nx * dx + nz * dz);
  const wall = firstWall(meet, reach, toward);
  if (wall === undefined) return [vx, vz];
  const { hit, far } = wall;
  const facing = toward(hit);
  // The round face of a boulder falls back to both sides.
  const isWide = (): boolean =>
    [-WIDE, WIDE].every((aside) => meet(far + 0.35, aside).deep >= 0.01);
  if (facing <= 0 || !isWide()) return [vx, vz];
  const most = Math.max(-0.6, ((far - NEAR) * facing - hit.deep) / 0.15);
  const less = Math.max(0, v * facing - most);
  return [vx + hit.nx * less, vz + hit.nz * less];
}
