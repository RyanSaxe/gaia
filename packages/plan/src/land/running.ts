// What a brook does to the ground beside it, read at any point near it.

import { clamp, lerp, noise, smooth } from "@gaia/numbers";
import type { Reach } from "./brooks.ts";

/** Meters from a brook's middle within which it shapes the ground. */
export const REACHES = 22;

/** The brook near a point, blended from every stretch about, so nothing jumps where one stretch hands over to the next. */
export interface Run {
  /** Meters to its waterline, below zero in the water. */
  readonly d: number;
  readonly level: number;
  readonly half: number;
  readonly rush: number;
  /** 1 on the inner side of a bend, where the water drops its gravel, and 0 where turf hangs over it. */
  readonly gravel: number;
  /** The least height of its bank here. */
  readonly brim: number;
}
const NONE: Run = {
  d: 1e9,
  level: 0,
  half: 1,
  rush: 0,
  gravel: 0,
  brim: -1e9,
};

/** Things filed by the square they touch, so a point asks only its neighbors. */
export class Filed<T> {
  readonly #size: number;
  readonly #at = new Map<number, T[]>();

  constructor(size: number) {
    this.#size = size;
  }

  #square(x: number, z: number): number {
    const i = Math.floor(x / this.#size);
    const j = Math.floor(z / this.#size);
    return (i + 4096) * 8192 + j + 4096;
  }

  /** Files a thing under every square within `reach` of the box from (x0, z0) to (x1, z1). */
  add(
    [x0, x1]: readonly [number, number],
    [z0, z1]: readonly [number, number],
    reach: number,
    thing: T,
  ): void {
    const size = this.#size;
    const first = (v: number): number => Math.floor((v - reach) / size);
    const last = (v: number): number => Math.floor((v + reach) / size);
    for (let j = first(Math.min(z0, z1)); j <= last(Math.max(z0, z1)); j++) {
      for (let i = first(Math.min(x0, x1)); i <= last(Math.max(x0, x1)); i++) {
        const key = this.#square((i + 0.5) * size, (j + 0.5) * size);
        const had = this.#at.get(key);
        if (had === undefined) this.#at.set(key, [thing]);
        else had.push(thing);
      }
    }
  }

  near(x: number, z: number): readonly T[] {
    return this.#at.get(this.#square(x, z)) ?? [];
  }
}

/** Steepest a bank of turf may be drawn, as meters up for each meter along. */
const BANK = 0.3;
/** How far the land may stand above or below what it banks up to, `e` meters past its edge. */
const leeway = (e: number): number => (e <= 0 ? 0 : (BANK * e * e) / (e + 2.5));

/** How high a bank stands `d` meters from water at `level`, at the least, or the sheet would lie out over the grass. */
export const brimOf = (level: number, d: number): number =>
  level + 0.22 * (1 - Math.exp(-2 * d)) - leeway(d - 2.5);

/** Bays reach farther into the bank than points do into the water, so a brook is never pinched off. */
const bay = (n: number): number => (n < 0 ? 1.8 : 0.5) * n;

/** A straight piece of a brook. */
interface Segment {
  readonly a: Reach;
  readonly b: Reach;
  /** Which brook it is of. */
  readonly of: number;
}

/** What the segments about a point add up to, each by its weight. */
class Blend {
  d = 1e9;
  sum = 0;
  level = 0;
  half = 0;
  rush = 0;
  inner = 0;

  add({ a, b }: Segment, x: number, z: number): void {
    const ex = b.x - a.x;
    const ez = b.z - a.z;
    const dx = x - a.x;
    const dz = z - a.z;
    const t = clamp((dx * ex + dz * ez) / (ex * ex + ez * ez + 1e-9));
    const u = dx - ex * t;
    const v = dz - ez * t;
    const qq = u * u + v * v;
    const k = qq + 0.12;
    const w = 1 / (k * k * k);
    const h = a.half + (b.half - a.half) * t;
    this.d = Math.min(this.d, Math.sqrt(qq) - h);
    this.sum += w;
    this.level += w * (a.level + (b.level - a.level) * t);
    this.half += w * h;
    this.rush += w * (a.rush + (b.rush - a.rush) * t);
    this.inner +=
      (w * (a.bend + (b.bend - a.bend) * t) * (u * ez - v * ex)) /
      (Math.sqrt(qq) + 0.3) /
      (Math.hypot(ex, ez) + 1e-9);
  }
}

/**
 * Two brooks may run side by side at different heights. The ground between them
 * has to hold the upper one too, and not what is between their levels, but it
 * leaves the lower one its bed.
 */
function brimBetween(
  brooks: readonly Blend[],
  all: number,
  sway: number,
): number {
  let brim = all;
  for (const b of brooks) {
    const other = Math.min(1e9, ...brooks.map((c) => (c === b ? 1e9 : c.d)));
    const own = brimOf(b.level / b.sum, b.d + sway);
    brim = Math.max(brim, lerp(all, own, smooth(0, 1.2, other + sway)));
  }
  return brim;
}

export function runningOf(
  brooks: readonly (readonly Reach[])[],
  o: number,
): (x: number, z: number) => Run {
  const filed = new Filed<Segment>(16);
  for (const [of, line] of brooks.entries()) {
    for (const [i, b] of line.entries()) {
      const a = line[i - 1];
      if (a === undefined) continue;
      filed.add([a.x, b.x], [a.z, b.z], REACHES, { a, b, of });
    }
  }
  return (x, z) => {
    const near = filed.near(x, z);
    if (near.length === 0) return NONE;
    const all = new Blend();
    const each = new Map<number, Blend>();
    for (const segment of near) {
      all.add(segment, x, z);
      let one = each.get(segment.of);
      if (one === undefined) each.set(segment.of, (one = new Blend()));
      one.add(segment, x, z);
    }
    const { sum } = all;
    const level = all.level / sum;
    const half = all.half / sum;
    const rush = all.rush / sum;
    // Quiet water has a wandering shore, with small bays and points. At a fall the banks stay close.
    const sway =
      0.36 * (noise(x / 1.9 + o, z / 1.9) - 0.5) +
      clamp(1.2 * (half - 0.4)) *
        bay(noise(x / 5.2, z / 5.2 + o) - 0.5) *
        smooth(0.5, 0.15, rush);
    const d = all.d + sway;
    const brim = brimOf(level, d);
    return {
      d,
      level,
      half,
      rush,
      gravel: smooth(
        0.035,
        0.09,
        all.inner / sum + 0.05 * (noise(x / 4 + 70, z / 4 + o) - 0.5),
      ),
      brim: each.size > 1 ? brimBetween([...each.values()], brim, sway) : brim,
    };
  };
}

interface Brink {
  readonly x: number;
  readonly z: number;
  readonly sin: number;
  readonly cos: number;
  readonly half: number;
  readonly low: number;
}

/** Behind falling water the ground is cut away from the brink to a stride past the foot, so no corner of the mesh can come through the sheet. Gives the highest the ground may be at a point. */
export function brinksOf(
  brooks: readonly (readonly Reach[])[],
): (x: number, z: number) => number {
  const filed = new Filed<Brink>(8);
  for (const line of brooks) {
    for (const [i, b] of line.entries()) {
      const a = line[i - 1];
      if (a === undefined || a.level - b.level <= 0.28) continue;
      const x = (a.x + b.x) / 2;
      const z = (a.z + b.z) / 2;
      const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const half = Math.max(a.half, b.half);
      const sin = (b.x - a.x) / l;
      const cos = (b.z - a.z) / l;
      const low = b.level - 0.4;
      filed.add([x, x], [z, z], half + 3, { x, z, sin, cos, half, low });
    }
  }
  return (x, z) => {
    let most = Infinity;
    for (const f of filed.near(x, z)) {
      const dx = x - f.x;
      const dz = z - f.z;
      const v = dx * f.sin + dz * f.cos;
      const u = Math.abs(dx * f.cos - dz * f.sin);
      if (v > -0.75 && v < 1.6 && u < f.half + 0.3) {
        most = Math.min(most, f.low);
      }
    }
    return most;
  };
}
