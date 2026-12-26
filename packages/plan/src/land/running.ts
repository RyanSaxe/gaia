// What a brook does to the ground beside it, read at any point near it.

import { clamp, lerp, noise, smooth } from "@gaia/numbers";
import type { Reach } from "./brooks.ts";
import { type Box, drawerOf, filed } from "./drawers.ts";
import { type Notes, NO_NOTES } from "./notes.ts";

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

/** The same place is asked about several times in a row, so the last answer is kept for as long as one piece is made. */
export function lastKept<T>(
  notes: Notes,
  ask: (x: number, z: number) => T,
): (x: number, z: number) => T {
  let piece = NaN;
  let lastX = NaN;
  let lastZ = NaN;
  let last: T;
  return (x, z) => {
    if (x === lastX && z === lastZ && piece === notes.piece) return last;
    last = ask(x, z);
    piece = notes.piece;
    lastX = x;
    lastZ = z;
    return last;
  };
}

/** Steepest a bank of turf lies where it has room, as meters up for each meter along. */
const BANK = 0.3;
/** How far the land may stand above or below what it banks up to, `e` meters past its edge. */
export const leeway = (e: number): number =>
  e <= 0 ? 0 : (BANK * e * e) / (e + 2.5);

/** How high a bank stands `d` meters from water at `level`, at the least, or the sheet would lie out over the grass. */
export const brimOf = (level: number, d: number): number =>
  level + 0.22 * (1 - Math.exp(-2 * d)) - leeway(d - 2.5);

/** Bays reach farther into the bank than points do into the water, so a brook is never pinched off. */
const bay = (n: number): number => (n < 0 ? 1.8 : 0.5) * n;

/** A straight piece of a brook, from `a` along (ex, ez). */
interface Segment {
  readonly a: Reach;
  readonly b: Reach;
  readonly ex: number;
  readonly ez: number;
  /** The square of its length, and its length. */
  readonly square: number;
  readonly long: number;
  /** Which brook it is of. */
  readonly of: number;
}

const segmentOf = (a: Reach, b: Reach, of: number): Segment => {
  const ex = b.x - a.x;
  const ez = b.z - a.z;
  const square = ex * ex + ez * ez + 1e-9;
  return { a, b, ex, ez, square, long: Math.hypot(ex, ez) + 1e-9, of };
};

/** One brook of several about a point. */
interface One {
  readonly of: number;
  d: number;
  level: number;
  sum: number;
}

/** What the segments about a point add up to, each by its weight. */
class Blend {
  d = 1e9;
  sum = 0;
  level = 0;
  half = 0;
  rush = 0;
  inner = 0;
  /** Each brook by itself. The segments of one follow one another. */
  readonly each: One[] = [];

  add({ a, b, ex, ez, square, long, of }: Segment, x: number, z: number): void {
    const dx = x - a.x;
    const dz = z - a.z;
    const t = clamp((dx * ex + dz * ez) / square);
    const u = dx - ex * t;
    const v = dz - ez * t;
    const qq = u * u + v * v;
    const off = Math.sqrt(qq);
    const k = qq + 0.12;
    const w = 1 / (k * k * k);
    const half = a.half + (b.half - a.half) * t;
    const d = off - half;
    const level = w * (a.level + (b.level - a.level) * t);
    this.d = Math.min(this.d, d);
    this.sum += w;
    this.level += level;
    this.half += w * half;
    this.rush += w * (a.rush + (b.rush - a.rush) * t);
    this.inner +=
      (w * (a.bend + (b.bend - a.bend) * t) * (u * ez - v * ex)) /
      (off + 0.3) /
      long;
    const one = this.each.at(-1);
    if (one?.of === of) {
      one.d = Math.min(one.d, d);
      one.level += level;
      one.sum += w;
    } else this.each.push({ of, d: Math.min(1e9, d), level, sum: w });
  }
}

/**
 * Two brooks may run side by side at different heights. The ground between them
 * has to hold the upper one too, and not what is between their levels, but it
 * leaves the lower one its bed.
 */
function brimBetween(
  brooks: readonly One[],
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

/** Brooks are what the plan says, so nothing is noted of them. */
export function runningOf(
  brooks: readonly (readonly Reach[])[],
  o: number,
): (x: number, z: number) => Run {
  const segments = brooks.flatMap((line, of) =>
    line.slice(1).map((b, i) => segmentOf(line[i] as Reach, b, of)),
  );
  const files = filed(
    16,
    segments.map(({ a, b }): Box => [
      Math.min(a.x, b.x) - REACHES,
      Math.min(a.z, b.z) - REACHES,
      Math.max(a.x, b.x) + REACHES,
      Math.max(a.z, b.z) + REACHES,
    ]),
  );
  const { starts, things } = files;
  const drawerAt = drawerOf(files, NO_NOTES);
  const nearest = (x: number, z: number): Run => {
    const drawer = drawerAt(x, z);
    const from = starts[drawer] as number;
    const to = starts[drawer + 1] as number;
    if (from === to) return NONE;
    const all = new Blend();
    for (let k = from; k < to; k++) {
      const segment = segments[things[k] as number] as Segment;
      all.add(segment, x, z);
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
      brim: all.each.length > 1 ? brimBetween(all.each, brim, sway) : brim,
    };
  };
  return lastKept(NO_NOTES, nearest);
}

/** Whether water falls between two points of a brook. Where it does, the ground behind it is cut away. */
export const isBrink = (a: Reach, b: Reach): boolean =>
  a.level - b.level > 0.28;

interface Brink {
  readonly x: number;
  readonly z: number;
  readonly sin: number;
  readonly cos: number;
  readonly half: number;
  readonly low: number;
}

const NO_BRINKS: readonly Brink[] = [];

export interface Brinks {
  /** The highest the ground may be at a point. Behind falling water it is cut away from the brink to a stride past the foot, so no corner of the mesh can come through the sheet. */
  most(x: number, z: number): number;
  /** Whether water falls right beside a point. */
  isBeside(x: number, z: number): boolean;
}

export function brinksOf(brooks: readonly (readonly Reach[])[]): Brinks {
  const falls: Brink[] = [];
  for (const line of brooks) {
    for (const [i, b] of line.entries()) {
      const a = line[i - 1];
      if (a === undefined || !isBrink(a, b)) continue;
      const x = (a.x + b.x) / 2;
      const z = (a.z + b.z) / 2;
      const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const half = Math.max(a.half, b.half);
      const sin = (b.x - a.x) / l;
      const cos = (b.z - a.z) / l;
      const low = b.level - 0.4;
      falls.push({ x, z, sin, cos, half, low });
    }
  }
  const files = filed(
    8,
    falls.map(({ x, z, half }): Box => {
      const reach = half + 3;
      return [x - reach, z - reach, x + reach, z + reach];
    }),
  );
  // Hardly any place has one near it, so those few lists are made once.
  const lists = new Map<number, readonly Brink[]>();
  for (let drawer = 1; drawer < files.starts.length - 1; drawer++) {
    const own = files.things.subarray(
      files.starts[drawer],
      files.starts[drawer + 1],
    );
    if (own.length > 0) {
      lists.set(
        drawer,
        Array.from(own, (i) => falls[i] as Brink),
      );
    }
  }
  const drawerAt = drawerOf(files, NO_NOTES);
  const near = (x: number, z: number): readonly Brink[] =>
    lists.get(drawerAt(x, z)) ?? NO_BRINKS;
  return {
    most: (x, z): number => {
      let most = Infinity;
      for (const f of near(x, z)) {
        const dx = x - f.x;
        const dz = z - f.z;
        const v = dx * f.sin + dz * f.cos;
        const u = Math.abs(dx * f.cos - dz * f.sin);
        if (v > -0.75 && v < 1.6 && u < f.half + 0.3) {
          most = Math.min(most, f.low);
        }
      }
      return most;
    },
    isBeside: (x, z) =>
      near(x, z).some((f) => Math.hypot(x - f.x, z - f.z) < f.half + 0.9),
  };
}
