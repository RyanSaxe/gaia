// Ways worn into the land. A way lies in it with easy banks, so none is a trench and
// nothing beside it is a mound, and over a ford it lies just under the water.

import { clamp, lerp, smooth } from "@gaia/numbers";
import {
  type BareLand,
  type Box,
  type Files,
  type Plan,
  type Reach,
  type Notes,
  drawerOf,
  filed,
  lastKept,
  leeway,
  wayHalf,
} from "@gaia/plan";
import { type Floored, kept, strain } from "./floors.ts";

/** Meters past a way's edge to where the land is as it was. */
const VERGE = 9;

/** Numbers a tread is kept in: both its ends, their heights, half its width, and whether it is a ford. */
const TREAD = 8;

/** Every straight piece of every way, one after another, and which lie near a place. */
export interface Treads {
  readonly numbers: Float64Array;
  readonly files: Files;
}

/** All that is told of one straight piece. */
export const treadAt = ({ numbers }: Treads, i: number): Float64Array =>
  numbers.subarray(i * TREAD, (i + 1) * TREAD);

/** Each straight piece by where it lies, with a view of the heights of its two ends. */
export const piecesOf = ({
  numbers,
}: Treads): { readonly spot: string; readonly heights: Float64Array }[] =>
  Array.from({ length: numbers.length / TREAD }, (_, i) => ({
    spot: numbers.subarray(i * TREAD, i * TREAD + 4).join(),
    heights: numbers.subarray(i * TREAD + 4, i * TREAD + 6),
  }));

/** What the ways near a point say of it. */
interface Trodden {
  /** 1 on a way and 0 past its verge. */
  readonly on: number;
  /** Meters past its edge. Between two ways this is rounded, so the hill there has a round back and not a ridge. */
  readonly past: number;
  /** How bare feet have worn it, 0 to 1. */
  readonly bare: number;
  readonly height: number;
  /** How much of it is a ford, 0 to 1. */
  readonly ford: number;
}
const UNTROD: Trodden = { on: 0, past: Infinity, bare: 0, height: 0, ford: 0 };

/** Adds up what several treads say of one point. */
class Tally {
  #sum = 0;
  #height = 0;
  #near = 0;
  #on = 0;
  #bare = 0;
  #ford = 0;

  add(of: Float64Array, tread: number, x: number, z: number): void {
    const at = (k: number): number => of[tread * TREAD + k] as number;
    const ax = at(0);
    const az = at(1);
    const ex = at(2) - ax;
    const ez = at(3) - az;
    const half = at(6);
    const k = clamp(
      ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez + 1e-9),
    );
    const u = x - ax - ex * k;
    const v = z - az - ez * k;
    // Most treads of a drawer lie too far away to count.
    if (u * u + v * v > (half + VERGE + 0.01) ** 2) return;
    const d = Math.hypot(u, v);
    const w = 1 - smooth(half * 0.9, half + VERGE, d);
    if (w <= 0) return;
    const share = w ** 5;
    this.#sum += share;
    this.#height += share * lerp(at(4), at(5), k);
    this.#on = Math.max(this.#on, w);
    this.#near += Math.max(0.3, d - half) ** -4;
    this.#bare = Math.max(
      this.#bare,
      1 - smooth(half * 0.55, half * 1.35 + 0.25, d),
    );
    this.#ford = Math.max(
      this.#ford,
      at(7) * (1 - smooth(half * 0.9, half + 5.5, d)),
    );
  }

  get all(): Trodden {
    if (this.#sum === 0) return UNTROD;
    return {
      on: this.#on,
      past: this.#near ** -0.25 - 0.3,
      bare: this.#bare,
      height: this.#height / this.#sum,
      ford: this.#ford,
    };
  }
}

interface Stop {
  readonly x: number;
  readonly z: number;
  height: number;
  isFord: boolean;
}

/** Walks a way in steps of some two meters. */
function stopsOf(
  points: readonly (readonly [number, number])[],
  floored: Floored,
): Stop[] {
  return points.flatMap(([x, z], i) => {
    const [nx, nz] = points[i + 1] ?? [x, z];
    const isLast = i === points.length - 1;
    const m = isLast
      ? 1
      : Math.max(1, Math.round(Math.hypot(nx - x, nz - z) / 2));
    return Array.from({ length: m }, (_, k): Stop => {
      const px = lerp(x, nx, k / m);
      const pz = lerp(z, nz, k / m);
      return { x: px, z: pz, height: floored.height(px, pz), isFord: false };
    });
  });
}

function levelBeside(brook: readonly Reach[], x: number, z: number): number {
  let level = 0;
  let best = 1e9;
  for (const p of brook) {
    const d = Math.hypot(p.x - x, p.z - z);
    if (d < best) {
      best = d;
      level = p.level;
    }
  }
  return level;
}

/** Over a ford a way lies just under the water. */
function forded(
  stops: readonly Stop[],
  { stream, x, z, width }: Plan["ground"]["crossings"][number],
  brooks: BareLand["brooks"],
): void {
  const level = levelBeside(brooks[stream] as readonly Reach[], x, z);
  for (const p of stops) {
    if (Math.hypot(p.x - x, p.z - z) >= width / 2 + 1.5) continue;
    p.height = level - 0.1;
    p.isFord = true;
  }
}

export function treadsOf(
  bare: BareLand,
  floored: Floored,
  ways: Plan["ways"],
  crossings: Plan["ground"]["crossings"],
): Treads {
  const numbers: number[] = [];
  const boxes: Box[] = [];
  const troddenBefore = (x: number, z: number): Trodden => {
    const before = Float64Array.from(numbers);
    const tally = new Tally();
    for (let i = 0; i < boxes.length; i++) tally.add(before, i, x, z);
    return tally.all;
  };
  for (const [id, { weight, points }] of ways.entries()) {
    const half = wayHalf(weight);
    const stops = stopsOf(points, floored);
    // Where it joins a way laid before it, both lie at one height, or a step would stand between them.
    for (const p of [stops[0] as Stop, stops.at(-1) as Stop]) {
      const met = troddenBefore(p.x, p.z);
      if (met.bare > 0.5) p.height = met.height;
    }
    for (const c of crossings) {
      if (c.way === id) forded(stops, c, bare.brooks);
    }
    evenOut(stops);
    for (const [i, b] of stops.entries()) {
      const a = stops[i - 1];
      if (a === undefined) continue;
      const far = half + VERGE;
      const isFord = a.isFord || b.isFord;
      numbers.push(a.x, a.z, b.x, b.z, a.height, b.height, half, +isFord);
      boxes.push([
        Math.min(a.x, b.x) - far,
        Math.min(a.z, b.z) - far,
        Math.max(a.x, b.x) + far,
        Math.max(a.z, b.z) + far,
      ]);
    }
  }
  return { numbers: Float64Array.from(numbers), files: filed(12, boxes) };
}

/** Feet and carts even a way out, but its ends and its fords stay. */
function evenOut(stops: readonly Stop[]): void {
  for (let t = 0; t < 14; t++) {
    const was = stops.map((p) => p.height);
    for (let i = 1; i < stops.length - 1; i++) {
      const p = stops[i] as Stop;
      if (p.isFord) continue;
      p.height =
        ((was[i - 1] as number) +
          2 * (was[i] as number) +
          (was[i + 1] as number)) /
        4;
    }
  }
}

export function troddenOn(
  { numbers, files }: Treads,
  notes: Notes,
): (x: number, z: number) => Trodden {
  const drawerAt = drawerOf(files, notes);
  return lastKept(notes, (x, z) => {
    const drawer = drawerAt(x, z);
    const from = files.starts[drawer] as number;
    const to = files.starts[drawer + 1] as number;
    if (from === to) return UNTROD;
    const tally = new Tally();
    for (let k = from; k < to; k++) {
      tally.add(numbers, files.things[k] as number, x, z);
    }
    return tally.all;
  });
}

/** The ground `h` as a way leaves it. */
export function walked(h: number, trodden: Trodden): number {
  const { on, past, bare, ford } = trodden;
  if (on <= 0) return h;
  const way = trodden.height - 0.07 * bare;
  const give = strain(h - way, VERGE - 1.5) * leeway(past);
  const worn = lerp(
    h,
    kept(h, way - give, way + give, 1.3 * smooth(0, 5, past) + 0.01),
    smooth(0, 0.1, on),
  );
  return lerp(worn, way, smooth(0.55, 0.95, ford));
}
