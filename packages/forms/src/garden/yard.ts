// What every painter of garden things works with: the yard it paints in, the
// lines that edges follow, and the turf that joins a thing to the lawn.

import { type Vec3, drawsFrom, lerp } from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import type { Age } from "../form.ts";
import { Paint, type Parts } from "../paint/paint.ts";
import { pour } from "../paint/pour.ts";
import { type Canvas, Unlike } from "../paint/touches.ts";
import { sprig } from "../shrub/foot.ts";
import { Planter } from "../shrub/sow.ts";
import { blades } from "./parts.ts";

/** A paint and what stands in it so far, so that no two neighbors look the same. */
export class Site extends Planter {
  readonly canvas: Canvas = { paint: this.paint, unlike: new Unlike() };
}

export interface Yard {
  readonly parts: Parts;
  /** What is made to last, and what a yard over its budget may thin out. */
  readonly firm: Site;
  readonly loose: Site;
  readonly draw: Draw;
  /** The height of the ground. */
  readonly height: (x: number, z: number) => number;
  readonly age: Age;
  readonly seed: number;
  /** 0 beside the eye, 1 across the way, 2 from far off. */
  readonly detail: 0 | 1 | 2;
  /** Where no weed may take root, as on the path. Its leaves may still hang over. */
  readonly isShut?: (x: number, z: number) => boolean;
}

/** Where a thing stands, and the way it is turned. */
export interface Stead {
  readonly x: number;
  readonly z: number;
  readonly turn: number;
}

/** Lets a painter that works round the origin on flat ground stand somewhere else. */
export function stand(
  into: Paint,
  parts: Parts,
  at: Vec3,
  turn: number,
  build: (site: Site) => void,
): void {
  const own = new Site(new Paint(parts));
  build(own);
  pour(into, own.paint, at, turn);
}

/** The middle of a yard. What a household leaves out is a block of its own, painted there on level ground. */
export const MIDDLE: Stead = { x: 0, z: 0, turn: 0 };

/** The same on the ground of a yard, among the things that are made to last. */
export const standIn = (
  { firm, parts, height }: Yard,
  { x, z, turn }: Stead,
  build: (site: Site) => void,
): void => stand(firm.paint, parts, [x, height(x, z), z], turn, build);

/** A place on the ground, seen from above. */
export type Spot = readonly [x: number, z: number];

/** Places a set distance apart along a line, and its end where that is not too near the last of them. */
export function spaced(points: readonly Spot[], step: number): Spot[] {
  const out = [points[0] as Spot];
  let left = step;
  for (let i = 1; i < points.length; i++) {
    let [x, z] = points[i - 1] as Spot;
    const [bx, bz] = points[i] as Spot;
    let long = Math.hypot(bx - x, bz - z);
    while (long >= left) {
      x += ((bx - x) * left) / long;
      z += ((bz - z) * left) / long;
      long -= left;
      left = step;
      out.push([x, z]);
    }
    left -= long;
  }
  const end = points.at(-1) as Spot;
  const last = out.at(-1) as Spot;
  if (Math.hypot(end[0] - last[0], end[1] - last[1]) > step * 0.4) {
    out.push(end);
  }
  return out;
}

/** The way a line runs at place `i`. */
export function tangent(line: readonly Spot[], i: number): Spot {
  const a = line[Math.max(0, i - 1)] as Spot;
  const b = line[Math.min(line.length - 1, i + 1)] as Spot;
  const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [(b[0] - a[0]) / long, (b[1] - a[1]) / long];
}

/** How far each age has let the wild in, from thriving to ruined. */
const WILD = [0.05, 0.15, 0.66, 0.88, 1] as const;
export const wildAt = (age: Age): number => WILD[age];

const NOWHERE = { add: (): void => undefined };

export interface Turf {
  readonly x: number;
  readonly z: number;
  /** How many sprigs it has. */
  readonly n: number;
  readonly wide?: number;
  readonly tall?: number;
  readonly wild?: number;
}

/** Turf that hides the foot of a thing and joins it to the lawn. */
export function turf(
  { loose, draw, height, detail }: Yard,
  { x, z, n, wide = 0.16, tall = 0.16, wild = 0 }: Turf,
): void {
  if (detail > 1) return;
  // Each sprig is still drawn from the yard's own stream, into nothing, because all that a yard places after it reads on from there.
  const all = Array.from({ length: n }, (): Spot => {
    const at = {
      x: x + wobble(draw, wide * 2),
      z: z + wobble(draw, wide * 2),
    };
    const long = lerp(0.5, 1.2, draw());
    sprig(NOWHERE, draw, { ...at, long, dry: wild * 0.22 });
    return [at.x, at.z];
  }).toSorted((a, b) => a[0] + a[1] - b[0] - b[1]);
  const own = drawsFrom(Math.abs(Math.round(x * 977 + z * 613)) + n);
  for (let i = 0; i < n; i += 4) {
    const few = all.slice(i, i + 4);
    const px = few.reduce((sum, p) => sum + p[0], 0) / few.length;
    const pz = few.reduce((sum, p) => sum + p[1], 0) / few.length;
    const reach = few.map((p) => Math.hypot(p[0] - px, p[1] - pz));
    blades(loose.canvas, own, [px, height(px, pz), pz], {
      sprigs: few.length,
      wide: Math.max(...reach, 0.05),
      tall: tall * (1 + 0.8 * wild),
      dry: wild * 0.22,
    });
  }
}
