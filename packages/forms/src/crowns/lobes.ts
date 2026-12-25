// A crown is a few big masses, and each mass opens into lobes, so it has big
// shapes, then middle ones, then sprays of leaves.

import { TAU, type Vec3, add, lerp, scale, sub } from "@gaia/numbers";
import { gapOf } from "../beds/chance.ts";

export interface Lobe {
  readonly c: Vec3;
  /** How far it reaches along each axis. */
  readonly r: Vec3;
  /** The middle of the mass it belongs to. */
  readonly m: Vec3;
}

/** One mass as it is planned, for a tree of scale 1 at the origin. */
export interface Mass {
  readonly c: Vec3;
  readonly r: readonly [across: number, up: number];
  /** Where its limb leaves the stem. */
  readonly t: number;
}

export const times = (a: Vec3, b: Vec3): Vec3 => [
  a[0] * b[0],
  a[1] * b[1],
  a[2] * b[2],
];
export const over = (a: Vec3, b: Vec3): Vec3 => [
  a[0] / b[0],
  a[1] / b[1],
  a[2] / b[2],
];
const ORIGIN: Vec3 = [0, 0, 0];

/** The middle of all of them, by one of their places. */
export const middleOf = (lobes: readonly Lobe[], by: "c" | "m" = "c"): Vec3 =>
  scale(
    lobes.reduce<Vec3>((sum, lobe) => add(sum, lobe[by]), ORIGIN),
    1 / lobes.length,
  );

/** How deep a place lies in the other lobes of a crown: 0 in the heart of one, 1 at its skin, and more outside all. */
export function depthIn(lobes: readonly Lobe[], own: Lobe, p: Vec3): number {
  let depth = 9;
  for (const lobe of lobes) {
    if (lobe === own) continue;
    depth = Math.min(depth, gapOf(over(sub(p, lobe.c), lobe.r), ORIGIN));
  }
  return depth;
}

/** Opens a mass into lobes over its upper side. `put` brings a place of the plan to where the tree stands. */
export function lobesOf(
  draw: () => number,
  { c: planned, r }: Mass,
  count: number,
  scaled: number,
  put: (p: Vec3) => Vec3,
  tight = 0.62,
): Lobe[] {
  const c = put(planned);
  const big = scale([r[0], r[1], r[0]], scaled);
  const first = draw() * TAU;
  const out = [{ c, r: scale(big, 0.8), m: c }];
  for (let i = 1; i < count; i++) {
    const y =
      lerp(0.62, -0.25, (i - 1) / Math.max(1, count - 2)) +
      (draw() - 0.5) * 0.2;
    const a = first + i * 2.4;
    const e = Math.sqrt(1 - y * y);
    const wide = 0.44 + 0.16 * draw();
    const way: Vec3 = [Math.cos(a) * e, y, Math.sin(a) * e];
    out.push({
      c: add(scale(times(way, big), tight), c),
      r: scale(big, wide),
      m: c,
    });
  }
  return out;
}
