// The body of a bush: a handful of boughs that stand apart, each lit on its own
// sunny side and dark beneath, with deep shade between them.

import { type Vec3, clamp, lerp } from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import type { Reach } from "./foot.ts";
import { ROUND } from "./strokes.ts";

/** A bough is an egg. */
export interface Bough {
  readonly c: Vec3;
  /** How far it reaches along each axis. */
  readonly r: Vec3;
  /** Lifts or lowers its light. */
  readonly tone?: number;
  /** How far it has died, 0 to 1. */
  readonly dead?: number;
}

export const topOf = ({ c, r }: Bough): number => c[1] + r[1];
export const footOf = ({ c, r }: Bough): number => c[1] - r[1];

/** How far out of a bough a point is: 0 at its middle, 1 at its skin. */
export const outOf = ({ c, r }: Bough, p: Vec3): number =>
  Math.hypot((p[0] - c[0]) / r[0], (p[1] - c[1]) / r[1], (p[2] - c[2]) / r[2]);

/** One bough whose crown stands at `top`. `tall` is how far down it reaches, as a share of its height. */
export function boughAt(
  draw: Draw,
  x: number,
  z: number,
  w: number,
  top: number,
  tall: number,
): Bough {
  const ry = Math.max((top * tall) / 2, w * 0.42);
  return {
    c: [x, top - ry, z],
    r: [w * lerp(0.92, 1.12, draw()), ry, w * lerp(0.88, 1.08, draw())],
    tone: wobble(draw, 0.1),
  };
}

export interface Body {
  readonly x?: number;
  readonly z?: number;
  readonly w: number;
  readonly h: number;
  /** How many boughs it has. */
  readonly n: number;
  /** How narrow it is across `turn`. */
  readonly squash: number;
  readonly turn?: number;
  /** How high its outer boughs stand at the least, how far out, and how wide they are. */
  readonly low?: number;
  readonly spread?: number;
  readonly wide?: number;
}

/** Boughs that stand apart round a small heart, each at its own height, with room for shade between them. */
export function boughsOf(
  draw: Draw,
  {
    x = 0,
    z = 0,
    w,
    h,
    n,
    squash,
    turn = draw() * ROUND,
    low = 0.42,
    spread = 0.62,
    wide = 0.42,
  }: Body,
): Bough[] {
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const heavy = draw() * ROUND;
  const k = wide * Math.min(1.3, Math.sqrt(6 / n) * 1.08);
  const kinds = {
    heart: { out: undefined, top: [0.82, 1], tall: 1.25, wide: 0.95 },
    inner: { out: [0.62, 0.8], top: [0.68, 1], tall: 1.15, wide: 1 },
    outer: { out: [0.86, 1.08], top: [low, low + 0.3], tall: 1.35, wide: 1 },
  } as const;
  return Array.from({ length: n }, (_, i) => {
    const kind = kinds[kindOf(i, n)];
    const a = heavy + i * 2.4 + wobble(draw, 0.6);
    const o =
      kind.out === undefined
        ? 0.14
        : lerp(kind.out[0], kind.out[1], draw()) * spread;
    const u = Math.cos(a) * o * w;
    const v = Math.sin(a) * o * w * squash;
    const top = h * lerp(kind.top[0], kind.top[1], draw());
    const half = w * k * lerp(0.82, 1.12, draw()) * kind.wide;
    return boughAt(
      draw,
      x + u * c - v * s,
      z + u * s + v * c,
      half,
      top,
      kind.tall,
    );
  });
}

function kindOf(i: number, n: number): "heart" | "inner" | "outer" {
  if (i === 0 && n > 2) return "heart";
  return i <= n * 0.4 ? "inner" : "outer";
}

/** Directions in which the foot of a bush is measured. */
const RAYS = 120;

export interface Rim {
  /** The height it is measured at. */
  readonly y?: number;
  readonly most?: number;
  readonly least?: number;
}

/** How far the foot of the boughs reaches from the origin in each direction: where a ray leaves the last bough. */
export function rimOf(
  boughs: readonly Bough[],
  { y = 0.06, most = 4, least = 0 }: Rim = {},
): Reach {
  const far = Array.from({ length: RAYS }, (_, i) => {
    const c = Math.cos((i / RAYS) * ROUND);
    const s = Math.sin((i / RAYS) * ROUND);
    let end = 0;
    for (const { c: at, r } of boughs) {
      const a = (c / r[0]) ** 2 + (s / r[2]) ** 2;
      const b = -(c * at[0]) / r[0] ** 2 - (s * at[2]) / r[2] ** 2;
      const outside =
        (at[0] / r[0]) ** 2 +
        (at[2] / r[2]) ** 2 +
        ((y - at[1]) / r[1]) ** 2 -
        1;
      const root = b * b - a * outside;
      if (root > 0) end = Math.max(end, (Math.sqrt(root) - b) / a);
    }
    return clamp(end, least, most);
  });
  return (a) => {
    const u = ((((a / ROUND) % 1) + 1) % 1) * RAYS;
    const i = Math.floor(u);
    return lerp(far[i % RAYS] as number, far[(i + 1) % RAYS] as number, u - i);
  };
}
