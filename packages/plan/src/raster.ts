// Reckoning over square rasters of the land and along lines on it.

import { cents } from "./numbers.ts";
import type { Point, Water } from "./world.ts";

/** Meters from every cell to the nearest cell for which `is` holds, by two passes over the raster. */
export function distances(
  n: number,
  step: number,
  is: (q: number) => boolean,
): Float64Array {
  const far = new Float64Array(n * n).fill(1e6);
  for (let q = 0; q < far.length; q++) if (is(q)) far[q] = 0;
  const near = (
    i: number,
    j: number,
    di: number,
    dj: number,
    w: number,
  ): void => {
    const a = i + di;
    const b = j + dj;
    if (a < 0 || b < 0 || a >= n || b >= n) return;
    const q = j * n + i;
    far[q] = Math.min(far[q] as number, (far[b * n + a] as number) + w * step);
  };
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      near(i, j, -1, 0, 1);
      near(i, j, 0, -1, 1);
      near(i, j, -1, -1, 1.41);
      near(i, j, 1, -1, 1.41);
    }
  }
  for (let j = n - 1; j >= 0; j--) {
    for (let i = n - 1; i >= 0; i--) {
      near(i, j, 1, 0, 1);
      near(i, j, 0, 1, 1);
      near(i, j, 1, 1, 1.41);
      near(i, j, -1, 1, 1.41);
    }
  }
  return far;
}

/** Sums `r` cells to each side of every cell, along rows or columns. */
function summed(
  n: number,
  values: Float64Array,
  r: number,
  along: number,
  across: number,
): Float64Array {
  const out = new Float64Array(values.length);
  for (let k = 0; k < n; k++) {
    let sum = 0;
    for (let i = -r; i < n; i++) {
      if (i + r < n) sum += values[k * across + (i + r) * along] as number;
      if (i - r - 1 >= 0) {
        sum -= values[k * across + (i - r - 1) * along] as number;
      }
      if (i >= 0) out[k * across + i * along] = sum;
    }
  }
  return out;
}

/** Averages over a square of cells, three times over, reading only the cells for which `counts` holds. */
export function softened(
  n: number,
  values: Float64Array,
  counts: (q: number) => boolean,
  r: number,
): Float64Array {
  let v: Float64Array = Float64Array.from(values, (x, q) =>
    counts(q) ? x : 0,
  );
  let w: Float64Array = Float64Array.from(values, (_, q) =>
    counts(q) ? 1 : 0,
  );
  const pass = (a: Float64Array): Float64Array =>
    summed(n, summed(n, a, r, 1, n), r, n, 1);
  for (let t = 0; t < 3; t++) {
    v = pass(v);
    w = pass(w);
  }
  return v.map((x, q) => {
    const weight = w[q] as number;
    return weight > 1e-9 ? x / weight : 0;
  });
}

/** Smooth noise over the plane from 0 to 1, for bending courses and shores. */
export function wander(seed: number, x: number, z: number): number {
  const at = (i: number, j: number): number => {
    let h = Math.imul(i * 374761393 + j * 668265263 + seed, 1274126177);
    h ^= h >>> 15;
    return ((Math.imul(h, 2246822519) ^ (h >>> 13)) >>> 0) / 4294967296;
  };
  const i = Math.floor(x);
  const j = Math.floor(z);
  const u = x - i;
  const v = z - j;
  const a = u * u * (3 - 2 * u);
  const b = v * v * (3 - 2 * v);
  return (
    (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) +
    (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b
  );
}

const rounded = ([x, z]: Point): Point => [cents(x), cents(z)];

/** Smooths a line `passes` times and sets its points `spacing` meters apart. Its ends stay. */
export function smoothLine(
  points: readonly Point[],
  passes: number,
  spacing: number,
): Point[] {
  let line = points;
  for (let t = 0; t < passes; t++) {
    line = line.map((p, i, all): Point => {
      const before = all[i - 1];
      const after = all[i + 1];
      if (before === undefined || after === undefined) return p;
      return [
        (before[0] + 2 * p[0] + after[0]) / 4,
        (before[1] + 2 * p[1] + after[1]) / 4,
      ];
    });
  }
  const out: Point[] = line.slice(0, 1);
  let left = spacing;
  for (let i = 1; i < line.length; i++) {
    let [ax, az] = line[i - 1] as Point;
    const [bx, bz] = line[i] as Point;
    let d = Math.hypot(bx - ax, bz - az);
    while (d >= left) {
      ax += ((bx - ax) * left) / d;
      az += ((bz - az) * left) / d;
      out.push([ax, az]);
      left = spacing;
      d = Math.hypot(bx - ax, bz - az);
    }
    left -= d;
  }
  const end = line.at(-1) as Point;
  const last = out.at(-1) as Point;
  if (
    out.length > 1 &&
    Math.hypot(end[0] - last[0], end[1] - last[1]) < spacing * 0.4
  ) {
    out.pop();
  }
  out.push(end);
  return out.map(rounded);
}

/** How a course swings from side to side: how far, over how many meters, and by which seed. */
export interface Swing {
  readonly sway: number;
  readonly wave: number;
  readonly seed: number;
}

/** Bends a course gently, as water and feet do. Its points lie `spacing` meters apart, and its ends stay where they are. */
export function meander(
  points: readonly Point[],
  spacing: number,
  { sway, wave, seed }: Swing,
): Point[] {
  const last = points.length - 1;
  return points.map((p, i): Point => {
    const a = points[Math.max(0, i - 2)] as Point;
    const b = points[Math.min(last, i + 2)] as Point;
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const s = i * spacing;
    const ease = Math.min(1, s / wave, ((last - i) * spacing) / wave);
    const off =
      sway *
      ease *
      ((wander(seed, s / wave, 0.5) - 0.5) * 2 +
        (wander(seed + 1, s / (wave * 0.45), 0.5) - 0.5) * 0.7);
    return rounded([
      p[0] - ((b[1] - a[1]) / long) * off,
      p[1] + ((b[0] - a[0]) / long) * off,
    ]);
  });
}

/** Whether a closed outline holds a point. */
function holds(shore: readonly Point[], x: number, z: number): boolean {
  let hit = false;
  let [bx, bz] = shore.at(-1) as Point;
  for (const [ax, az] of shore) {
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) {
      hit = !hit;
    }
    [bx, bz] = [ax, az];
  }
  return hit;
}

/** Whether a point lies in still water. */
export const isIn = (
  w: Pick<Water, "at" | "radius" | "shore">,
  x: number,
  z: number,
): boolean =>
  Math.hypot(x - w.at[0], z - w.at[1]) <= w.radius && holds(w.shore, x, z);

/** The index of the point of a line that lies nearest to another. */
export function nearestOn(points: readonly Point[], [x, z]: Point): number {
  let best = 0;
  let near = Infinity;
  for (const [i, p] of points.entries()) {
    const d = (p[0] - x) ** 2 + (p[1] - z) ** 2;
    if (d < near) {
      near = d;
      best = i;
    }
  }
  return best;
}

/** A queue that gives back its least entry first. */
export class Least {
  readonly #keys: number[] = [];
  readonly #items: number[] = [];

  get size(): number {
    return this.#items.length;
  }

  push(key: number, item: number): void {
    const keys = this.#keys;
    const items = this.#items;
    let i = items.length;
    keys.push(key);
    items.push(item);
    while (i > 0) {
      const p = (i - 1) >> 1;
      const above = keys[p] as number;
      if (above <= key) break;
      keys[i] = above;
      items[i] = items[p] as number;
      i = p;
    }
    keys[i] = key;
    items[i] = item;
  }

  /** Takes out the least entry, as its key and its item. The queue must not be empty. */
  pop(): readonly [key: number, item: number] {
    const keys = this.#keys;
    const items = this.#items;
    const top = [keys[0] as number, items[0] as number] as const;
    const key = keys.pop() as number;
    const item = items.pop() as number;
    if (items.length > 0) this.#sink(key, item);
    return top;
  }

  /** Lets an entry sink from the top to its place. */
  #sink(key: number, item: number): void {
    const keys = this.#keys;
    const items = this.#items;
    const n = items.length;
    let i = 0;
    for (let c = 1; c < n; c = 2 * i + 1) {
      if (c + 1 < n && (keys[c + 1] as number) < (keys[c] as number)) c++;
      if ((keys[c] as number) >= key) break;
      keys[i] = keys[c] as number;
      items[i] = items[c] as number;
      i = c;
    }
    keys[i] = key;
    items[i] = item;
  }
}

/** How far a cell lies that touches only at a corner. Four digits are enough. */
const SLANTED = 14142 / 10_000;

/** The eight cells round one, as steps along x and z and how far each lies, in cells. */
const AROUND = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, SLANTED],
  [1, -1, SLANTED],
  [-1, 1, SLANTED],
  [-1, -1, SLANTED],
] as const;

/** Visits the cells round `q` on a raster of `n` by `n`, each with how far it lies, in cells. */
export function eachAround(
  n: number,
  q: number,
  visit: (p: number, far: number) => void,
): void {
  const i = q % n;
  const j = Math.floor(q / n);
  for (const [di, dj, far] of AROUND) {
    const a = i + di;
    const b = j + dj;
    if (a >= 0 && b >= 0 && a < n && b < n) visit(b * n + a, far);
  }
}
