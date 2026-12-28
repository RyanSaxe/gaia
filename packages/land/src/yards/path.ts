// The path of a yard: out of the door, then the easiest way to the road.

import type { Placed, Point } from "@gaia/plan";
import type { Site } from "./site.ts";

/** A path that costs more than this leads nowhere. */
const MOST = 36;

/** A line from the door that bends toward a place on the way. */
function bentTo(site: Site, goal: Point, bend: number): Point[] {
  const [x0, z0] = site.shape.door;
  const [s, c] = site.front;
  const long = Math.hypot(goal[0] - x0, goal[1] - z0);
  const k = Math.min(3, long * 0.45);
  const ux = (goal[0] - x0) / (long || 1);
  const uz = (goal[1] - z0) / (long || 1);
  const n = Math.max(3, Math.ceil(long / 0.7));
  const b: Point = [x0 + s * k, z0 + c * k];
  const e: Point = [
    goal[0] - ux * long * 0.35 + uz * bend,
    goal[1] - uz * long * 0.35 - ux * bend,
  ];
  return Array.from({ length: n + 1 }, (_, i): Point => {
    const t = i / n;
    const m = 1 - t;
    const at = (from: number, o: 0 | 1): number =>
      m ** 3 * from +
      3 * m * m * t * b[o] +
      3 * m * t * t * e[o] +
      t ** 3 * goal[o];
    return [at(x0, 0), at(z0, 1)];
  });
}

/** A place moved out of whatever stands there. */
function clearOf({ x, z, foot }: Placed, [px, pz]: Point): Point {
  const far = Math.hypot(px - x, pz - z);
  const least = foot + 0.85;
  if (far >= least) return [px, pz];
  const by = far || 1;
  return [x + ((px - x) / by) * least, z + ((pz - z) / by) * least];
}

/** Whatever stands in the way is walked round. */
function walkRound({ about, p }: Site, line: Point[]): void {
  for (let pass = 0; pass < 4; pass++) {
    for (let i = 1; i < line.length - 1; i++) {
      const [x, z] = line[i] as Point;
      const [px, pz] = line[i - 1] as Point;
      const [nx, nz] = line[i + 1] as Point;
      const from: Point = [
        x * 0.6 + (px + nx) * 0.2,
        z * 0.6 + (pz + nz) * 0.2,
      ];
      line[i] = about
        .feet(...from)
        .filter((f) => f.entity.id !== p.entity.id)
        .reduce<Point>((at, f) => clearOf(f, at), from);
    }
  }
}

/** How hard a line is to walk: its length, and more wherever it meets a wall, water or a thing. */
function costOf(site: Site, long: number, line: readonly Point[]): number {
  let cost = long;
  for (const [i, [x, z]] of line.entries()) {
    if (i > 1 && site.shape.covers(x, z, 0.35)) cost += 14;
    if (i % 2 === 1 && site.isWet(x, z)) cost += 14;
    if (i === 0 || i === line.length - 1) continue;
    if (site.isBeside(x, z, 0.35, true)) cost += 4;
  }
  return cost;
}

/** The easiest path from the door to a way, if one is worth walking. */
export function pathOf(site: Site): readonly Point[] | undefined {
  const [x0, z0] = site.shape.door;
  const rand = site.rand.fork("path");
  const [fx, fz] = site.front;
  const goals = site.about
    .trodden(x0, z0)
    .map((goal) => {
      const dx = goal[0] - x0;
      const dz = goal[1] - z0;
      const behind = Math.max(0, -site.before(dx, dz));
      const aside = Math.abs(dx * fz - dz * fx);
      return { goal, d: Math.hypot(dx, dz) + 2.4 * behind + 0.25 * aside };
    })
    .toSorted((a, b) => a.d - b.d)
    .filter((_, i) => i % 2 === 0)
    .slice(0, 7);
  let least = Infinity;
  let best: readonly Point[] | undefined;
  for (const { goal } of goals) {
    const long = Math.hypot(goal[0] - x0, goal[1] - z0);
    const line = bentTo(site, goal, rand.range(-0.07, 0.07) * long);
    walkRound(site, line);
    const cost = costOf(site, long, line);
    if (cost >= least) continue;
    least = cost;
    best = line;
  }
  return least < MOST ? best : undefined;
}
