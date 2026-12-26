// Where the shores of lakes and ponds are.

import type { Point, Water } from "../world.ts";
import { NO_NOTES } from "./notes.ts";
import { lastKept } from "./running.ts";

/** Meters from a shore within which still water shapes the ground. */
export const RIM = 34;

export interface Shore {
  /** Absent far from all still water. */
  readonly water?: Water;
  /** Meters to its shore, below zero in the water. */
  readonly d: number;
}

/** The square of how far a point is from the line between two others, and on which side of it it lies. */
function sideOf(
  [ax, az]: Point,
  [bx, bz]: Point,
  x: number,
  z: number,
): readonly [far: number, side: number] {
  const ex = bx - ax;
  const ez = bz - az;
  const ux = x - ax;
  const uz = z - az;
  const along = (ux * ex + uz * ez) / (ex * ex + ez * ez + 1e-9);
  const t = Math.min(1, Math.max(0, along));
  const dx = ux - ex * t;
  const dz = uz - ez * t;
  return [dx * dx + dz * dz, ex * uz - ez * ux];
}

/**
 * Meters from a point to a shore, below zero in the water. A shore is drawn as
 * rays from its middle at even angles, so the search starts at the point's own
 * ray and goes out both ways only while a ray could still be nearer.
 */
function toShore({ shore, at }: Water, x: number, z: number): number {
  const n = shore.length;
  const turn = (Math.PI * 2) / n;
  const px = x - at[0];
  const pz = z - at[1];
  const r = Math.hypot(px, pz);
  const first = Math.floor(Math.atan2(pz, px) / turn);
  const ray = (i: number): Point => shore[((i % n) + n) % n] as Point;
  const [own, side] = sideOf(ray(first), ray(first + 1), x, z);
  let best = own;
  for (let k = 1; k <= n / 2; k++) {
    const angle = Math.max(0, (k - 1) * turn - 0.02);
    const least = r * Math.sin(Math.min(Math.PI / 2, angle));
    if (least * least > best) break;
    for (const i of [first + k, first - k]) {
      best = Math.min(best, sideOf(ray(i), ray(i + 1), x, z)[0]);
    }
  }
  return side < 0 ? Math.sqrt(best) : -Math.sqrt(best);
}

/** Finds the nearest still water about a point. */
export function shoresOf(
  waters: readonly Water[],
): (x: number, z: number) => Shore {
  // How far every shore keeps from its middle. Well inside that, the bed lies flat and no one needs the true distance.
  const inner = waters.map(({ shore, at }) =>
    Math.min(...shore.map(([x, z]) => Math.hypot(x - at[0], z - at[1]))),
  );
  return lastKept(NO_NOTES, (x, z) => {
    let nearest: Shore = { d: 1e9 };
    for (const [i, water] of waters.entries()) {
      const far = Math.hypot(x - water.at[0], z - water.at[1]);
      if (far > water.radius + RIM) continue;
      const open = inner[i] as number;
      const d = far < open - 24 ? far - open : toShore(water, x, z);
      if (d < nearest.d) nearest = { water, d };
    }
    return nearest;
  });
}
