import { type Vec3, lerp } from "@gaia/numbers";
import { Surface } from "../surface.ts";
import type { Cut, Site } from "./site.ts";
import { placeIn, steps, wayIn } from "./space.ts";
import type { Wall } from "./walls.ts";

/** Places from a to b no farther than `step` apart, with some that have to be among them. */
function spaced(
  a: number,
  b: number,
  step: number,
  extra: readonly number[],
): number[] {
  const n = Math.max(1, Math.ceil((b - a) / step));
  const all = [
    ...steps(n, (k) => lerp(a, b, k)),
    ...extra.filter((e) => e > a && e < b),
  ].toSorted((p, q) => p - q);
  return all.filter((p, i) => i === 0 || p - (all[i - 1] as number) > 0.004);
}

/** The highest a wall is by a top line of its own. */
export const peakOf = (
  { w }: Wall,
  topAt: (x: number) => number,
  n: number,
): number => Math.max(...steps(n, (k) => topAt(lerp(-w / 2, w / 2, k))));

/** Where the face of a wall lies: `z` before it, seen from inside if it is flipped. */
interface Layer {
  readonly z: number;
  readonly isInner: boolean;
}

/** A sheet over a wall with its openings cut out, from below the ground to a top line. */
export function wallSheet(
  site: Site,
  wall: Wall,
  topAt: (x: number) => number,
  cuts: readonly Cut[],
  { z, isInner }: Layer = { z: 0, isInner: false },
): Surface {
  const { frame, w, runs } = wall;
  const step = site.isBroken(wall.volume) ? 0.17 : 0.26;
  const xs = spaced(-w / 2, w / 2, step, [
    ...cuts.flatMap((c) => [c.x0, c.x1]),
    ...(runs ?? []).flatMap(([a, b]) => [a, b, a - 0.006, b + 0.006]),
  ]);
  const ys = spaced(
    -1.3,
    peakOf(wall, topAt, 40),
    step,
    cuts.flatMap((c) => [c.y0, c.y1]),
  );
  const tops = xs.map(topAt);
  const points = ys.flatMap((y) =>
    xs.map((x, i) => placeIn(frame, x, Math.min(y, tops[i] as number), z)),
  );
  const isWall = (x: number, y: number): boolean =>
    (runs === undefined || wall.isOn(x)) &&
    !cuts.some((c) => x > c.x0 && x < c.x1 && y > c.y0 && y < c.y1);
  const index: number[] = [];
  const wide = xs.length;
  for (let j = 0; j + 1 < ys.length; j++) {
    const [low, high] = [ys[j], ys[j + 1]] as [number, number];
    for (let i = 0; i + 1 < wide; i++) {
      if (low >= Math.max(tops[i] as number, tops[i + 1] as number)) continue;
      const [left, right] = [xs[i], xs[i + 1]] as [number, number];
      if (!isWall((left + right) / 2, (low + high) / 2)) continue;
      const a = j * wide + i;
      index.push(a, a + 1, a + wide, a + 1, a + wide + 1, a + wide);
    }
  }
  const n = wayIn(frame, 0, 0, isInner ? -1 : 1);
  return new Surface(
    Float32Array.from(points.flat()),
    Float32Array.from(points.flatMap(() => n)),
    runs === undefined ? unsunk(site, wall, points, index) : index,
  );
}

/** Leaves out a wall that ends up inside another part of the house, but only where a whole patch lies well under the other roof. Otherwise the edge of the cut would show above it. */
function unsunk(
  site: Site,
  { volume }: Wall,
  points: readonly Vec3[],
  index: readonly number[],
): number[] {
  const isSunk = points.map(([x, y, z]) =>
    site.hides([x, y + 0.18, z], volume, -0.12),
  );
  const kept: number[] = [];
  for (let i = 0; i < index.length; i += 3) {
    const corners = index.slice(i, i + 3);
    if (!corners.every((v) => isSunk[v])) kept.push(...corners);
  }
  return kept;
}
