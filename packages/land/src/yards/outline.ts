// The outline of a yard: a rounded oblong round the walls, drawn in wherever a way,
// water or a neighbor is nearer.

import { TAU, power } from "@gaia/numbers";
import type { Site } from "./site.ts";
import { rimAt } from "./yard.ts";

/** How far a yard reaches past the walls, from a hut to a great house, and round a landmark. */
const HOME = [2.6, 4.6, 6.6, 8, 9.5] as const;
const LANDMARK = [1.6, 2.4, 3.2, 4, 5] as const;
/** Directions in which it is measured. */
const RAYS = 72;

/** Meters from the middle in each direction, round from the front. */
export interface Outline {
  readonly wall: Float64Array;
  readonly rim: Float64Array;
  /** Whether its working side, which is the broad one, is to the left. */
  readonly isLeft: boolean;
}

const angleOf = (i: number): number => (i / RAYS) * TAU;
/** One of a ring of numbers, one for each direction. */
const round = (of: readonly number[], i: number): number =>
  of[(i + RAYS) % RAYS] as number;

/** One step of the loop along the rim. */
export interface RimStep {
  readonly x: number;
  readonly z: number;
  /** The angle round from the front, from -π to π. */
  readonly a: number;
  /** Meters from the wall. */
  readonly slack: number;
}

/** Where the walls end in each direction. */
function wallOf(site: Site): Float64Array {
  const { p, shape } = site;
  return Float64Array.from({ length: RAYS }, (_, i) => {
    const [dx, dz] = site.wayAt(angleOf(i));
    let t = p.foot * 1.45;
    while (t > 0.8 && !shape.covers(p.x + dx * t, p.z + dz * t, 0)) t -= 0.4;
    return t;
  });
}

/** How far the walls reach to the right, the front, the left and the back. */
function reachOf(wall: Float64Array): [number, number, number, number] {
  const out: [number, number, number, number] = [1, 1, 1, 1];
  for (const [i, t] of wall.entries()) {
    const x = Math.sin(angleOf(i)) * t;
    const z = Math.cos(angleOf(i)) * t;
    out[0] = Math.max(out[0], x);
    out[1] = Math.max(out[1], z);
    out[2] = Math.max(out[2], -x);
    out[3] = Math.max(out[3], -z);
  }
  return out;
}

export function outlineOf(site: Site): Outline {
  const { p, rank, isHome, rand } = site;
  const wall = wallOf(site);
  const reach = reachOf(wall);
  const size = rand.fork("size");
  const deep = (isHome ? HOME : LANDMARK)[rank] as number;
  const isLeft = size.next() >= 0.5;
  let right = reach[0] + deep * size.range(0.6, 0.9);
  let left = reach[2] + deep * size.range(0.6, 0.9);
  const front = reach[1] + deep * size.range(1, 1.3);
  const back = reach[3] + deep * size.range(0.55, 1);
  if (isLeft) left += deep * 0.45;
  else right += deep * 0.45;
  const raw = Array.from(wall, (from, i) => {
    const a = angleOf(i);
    const sx = Math.sin(a);
    const cz = Math.cos(a);
    const across = power(Math.abs(sx / (sx > 0 ? right : left)), 3.6);
    const along = power(Math.abs(cz / (cz > 0 ? front : back)), 3.6);
    const want = 1 / power(across + along, 1 / 3.6);
    const [dx, dz] = site.wayAt(a);
    let t = from + 0.6;
    while (t < want && !site.isClosed(p.x + dx * t, p.z + dz * t)) t += 0.6;
    return Math.min(t, want);
  });
  const low = raw.map((_, i) =>
    Math.min(...[-2, -1, 0, 1, 2].map((k) => round(raw, i + k))),
  );
  const rim = Float64Array.from(low, (_, i) => {
    let sum = 0;
    let all = 0;
    for (let k = -3; k <= 3; k++) {
      const w = 4 - Math.abs(k);
      sum += w * round(low, i + k);
      all += w;
    }
    return Math.max(sum / all, (wall[i] as number) + 0.45);
  });
  return { wall, rim, isLeft };
}

/** Whether a place is inside the outline, `m` meters in from its edge. */
export const isInside = (
  site: Site,
  { rim }: Outline,
  x: number,
  z: number,
  m = 0,
): boolean =>
  Math.hypot(x - site.p.x, z - site.p.z) < rimAt(rim, site.angleTo(x, z)) - m;

/** The rim in steps of about half a meter, all the way round from the front. */
export function loopOf(site: Site, { wall, rim }: Outline): RimStep[] {
  const { p } = site;
  return Array.from(rim, (far, i): RimStep[] => {
    const n = Math.max(1, Math.round((far * TAU) / RAYS / 0.5));
    return Array.from({ length: n }, (__, k) => {
      const a = angleOf(i) + ((k / n) * TAU) / RAYS;
      const t = rimAt(rim, a);
      const [dx, dz] = site.wayAt(a);
      return {
        x: p.x + dx * t,
        z: p.z + dz * t,
        a: a > Math.PI ? a - TAU : a,
        slack: t - rimAt(wall, a),
      };
    });
  }).flat();
}
