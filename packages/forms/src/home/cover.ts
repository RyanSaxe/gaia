// Where things that grow over a home lie, and how light or deep they are there.

import type { Draw } from "../beds/chance.ts";
import {
  type Vec3,
  along,
  dot,
  fbm,
  lerp,
  noise,
  scale,
  smooth,
  sub,
} from "@gaia/numbers";
import { Cubes } from "../cubes.ts";
import type { Mesh } from "../mesh.ts";
import { scatter } from "../scatter.ts";
import { acrossOn } from "./turns.ts";

/** Visits points spread evenly over a mesh, about `per` to the square meter and none close to another. */
export function evenly(
  mesh: Mesh,
  per: number,
  seed: number,
  visit: (p: Vec3, n: Vec3, draw: Draw) => void,
): void {
  const near = 0.74 / Math.sqrt(per);
  const taken = new Cubes<Vec3>(near);
  const isNear =
    (p: Vec3) =>
    (o: Vec3): boolean => {
      const by = sub(o, p);
      return dot(by, by) < near * near;
    };
  scatter(mesh, per * 2.6, seed, (p, n, draw) => {
    const isTaken = isNear(p);
    if (taken.about(p).some((cube) => cube.some(isTaken))) return;
    taken.add(p, p);
    visit(p, n, draw);
  });
}

/** How much of a round patch is covered, and where the middle of what is covered lies. `cover` is asked for a share at a point. */
export function patch(
  p: Vec3,
  n: Vec3,
  radius: number,
  cover: (p: Vec3) => number,
): { readonly full: number; readonly p: Vec3 } {
  const [x, y] = acrossOn(n);
  let full = 0;
  let middle: Vec3 = [0, 0, 0];
  for (let i = 0; i < 7; i++) {
    const a = i * 1.0472;
    const q = i > 0 ? 0.66 * radius : 0;
    const at = along(along(p, x, Math.cos(a) * q), y, Math.sin(a) * q);
    const c = cover(at);
    full += c;
    middle = along(middle, at, c);
  }
  return full > 0
    ? { full: full / 7, p: scale(middle, 1 / full) }
    : { full: 0, p };
}

/** The value of a mass of leaves at a point: broad drifts of light and shade, and clumps a hand wide. */
interface Mass {
  /** How deep or proud it lies there. */
  readonly hollow: number;
  readonly swell: number;
  readonly tone: number;
  /** How far it turns to moss. */
  readonly mossy: number;
}

/** The broad drifts of a mass of leaves, seen from its lit side: from 0 to 1 and as a value, and where moss would grow. */
interface Drift {
  readonly u: number;
  readonly big: number;
  readonly tone: number;
  readonly moss: number;
}

export function driftAt([x, y, z]: Vec3, seed: number, clump: number): Drift {
  const u = x * 0.8 + z * 0.6;
  const big = fbm(u / (1.15 * clump) + seed, y / (0.85 * clump), 3);
  const tone = lerp(-0.13, 0.13, smooth(0.36, 0.64, big));
  return { u, big, tone, moss: noise(u / 1.1 + 40, y / 0.8 + seed) };
}

export function massed(p: Vec3, seed: number, clump: number): Mass {
  const [, y] = p;
  const { u, tone, moss } = driftAt(p, seed, clump);
  const middle = noise(u * 2.4 + seed, y * 2.7);
  const fine =
    fbm(u * 2.7 + seed * 3, y * 3.1 + seed, 2) +
    (noise(u * 31.7, y * 27.3) - 0.5) * 0.12;
  const hollow = smooth(0.47, 0.4, fine);
  const swell = smooth(0.53, 0.62, fine);
  return {
    hollow,
    swell,
    tone: -0.18 * hollow + 0.08 * swell + tone + (middle - 0.5) * 0.1,
    mossy: smooth(0.45, 0.85, moss),
  };
}
