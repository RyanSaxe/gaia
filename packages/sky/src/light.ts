// One body's light at every hour, in a few pictures. The painter lights it from
// many sides, and each of those paintings is nearly a sum of the same few
// pictures with weights of its own. The weights stand in a table by the sun's
// hour, so drawing a cloud at any hour takes only the sum.

import { type Body, wayAt } from "./bodies.ts";
import { paintCloud } from "./cloud.ts";
import { clamp } from "./numbers.ts";
import type { Brushes } from "./marks.ts";
import type { Frame } from "./shape.ts";
import type { Way } from "./volume.ts";

/** How many pictures a body's light is a sum of. */
export const BASIS = 6;
/** The ages at which a body's weights are kept. */
const LIVES = [0, 0.5, 1];
/** The hours at which they are kept, from a low morning sun to a low evening one. */
const HOURS = Array.from({ length: 61 }, (_, i) => 5.5 + i * 0.25);
/** How many lights a body is painted under. */
const SAMPLES = 40;
/** How far one of them speaks for its neighbors, as a distance on a sphere of radius 1. */
const NEAR = 0.35;

/** A body painted for every hour. */
export interface LitBody {
  readonly w: number;
  readonly h: number;
  readonly frame: Frame;
  readonly cover: Float32Array;
  readonly lasts: Float32Array;
  readonly open: Float32Array;
  /** `BASIS` pictures as large as the cover, the strongest first. */
  readonly basis: readonly Float32Array[];
  /** Their weights for every hour and each of its three ages, hour by hour. */
  readonly table: Float32Array;
}

/** A square matrix, row by row. */
interface Square {
  readonly n: number;
  readonly at: Float64Array;
}

const apart = (a: Way, b: Way): number =>
  Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Turns the pair of values `step` apart into each other, for every row or column. */
function rotate(
  m: Float64Array,
  first: number,
  second: number,
  step: number,
  n: number,
  [c, s]: readonly [number, number],
): void {
  for (let i = 0; i < n; i++) {
    const a = m[first + i * step] as number;
    const b = m[second + i * step] as number;
    m[first + i * step] = c * a - s * b;
    m[second + i * step] = s * a + c * b;
  }
}

/** Returns the eigenvectors of a symmetric matrix, the strongest first, by Jacobi's method. */
function strongest({ n, at }: Square): number[][] {
  const a = at.slice();
  const v = new Float64Array(n * n);
  for (let i = 0; i < n; i++) v[i * n + i] = 1;
  const clear = (p: number, q: number): void => {
    const apq = a[p * n + q] as number;
    if (Math.abs(apq) < 1e-12) return;
    const t = ((a[q * n + q] as number) - (a[p * n + p] as number)) / (2 * apq);
    const k = Math.sign(t || 1) / (Math.abs(t) + Math.sqrt(t * t + 1));
    const c = 1 / Math.sqrt(k * k + 1);
    const turn = [c, k * c] as const;
    rotate(a, p, q, n, n, turn);
    rotate(v, p, q, n, n, turn);
    rotate(a, p * n, q * n, 1, n, turn);
  };
  for (let sweep = 0; sweep < 40; sweep++) {
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) clear(p, q);
  }
  return Array.from({ length: n }, (_, i) => ({
    value: a[i * n + i] as number,
    vector: Array.from({ length: n }, (_row, j) => v[j * n + i] as number),
  }))
    .toSorted((x, y) => y.value - x.value)
    .map(({ vector }) => vector);
}

/** Solves `m x = y` for each column of `y`, for a small well-conditioned `m`. */
function solve(
  m: readonly (readonly number[])[],
  y: readonly (readonly number[])[],
): number[][] {
  const n = m.length;
  const rows = m.map((row, i) => [...row, ...(y[i] as readonly number[])]);
  const cell = (row: number, column: number): number =>
    (rows[row] as number[])[column] as number;
  const pivotUnder = (i: number): number => {
    let p = i;
    for (let j = i + 1; j < n; j++) {
      if (Math.abs(cell(j, i)) > Math.abs(cell(p, i))) p = j;
    }
    return p;
  };
  for (let i = 0; i < n; i++) {
    const p = pivotUnder(i);
    const pivot = rows[p] as number[];
    rows[p] = rows[i] as number[];
    rows[i] = pivot;
    for (const [j, row] of rows.entries()) {
      const f = j === i ? 0 : (row[i] as number) / (pivot[i] as number);
      if (f === 0) continue;
      for (let k = i; k < pivot.length; k++) {
        row[k] = (row[k] as number) - f * (pivot[k] as number);
      }
    }
  }
  return rows.map((row, i) => row.slice(n).map((v) => v / cell(i, i)));
}

/** Chooses the lights to paint under, each the farthest from all before it. */
function samplesOf(ways: readonly Way[]): Way[] {
  const first = ways[0] as Way;
  const chosen = [first];
  const alone = (way: Way): number =>
    Math.min(...chosen.map((c) => apart(c, way)));
  while (chosen.length < SAMPLES) {
    chosen.push(
      ways.reduce((far, w) => (alone(w) > alone(far) ? w : far), first),
    );
  }
  return chosen;
}

/** How alike the light is under each two lights, summed over the cloud. */
function likeness(
  cover: Float32Array,
  lights: readonly Float32Array[],
): Square {
  const n = lights.length;
  const at = new Float64Array(n * n);
  for (let i = 0; i < cover.length; i++) {
    const k = cover[i] as number;
    if (k < 0.1) continue;
    for (let a = 0; a < n; a++) {
      const weighed = k * ((lights[a] as Float32Array)[i] as number);
      for (let b = a; b < n; b++) {
        at[a * n + b] =
          (at[a * n + b] as number) +
          weighed * ((lights[b] as Float32Array)[i] as number);
      }
    }
  }
  for (let a = 0; a < n; a++) {
    for (let b = 0; b < a; b++) at[a * n + b] = at[b * n + a] as number;
  }
  return { n, at };
}

/** The mixtures of the paintings that become the basis pictures. */
function mixturesOf(alike: Square): number[][] {
  const mixtures = strongest(alike).slice(0, BASIS);
  while (mixtures.length < BASIS) {
    mixtures.push(Array.from({ length: alike.n }, () => 0));
  }
  const first = mixtures[0] as number[];
  if (first.reduce((sum, v) => sum + v, 0) < 0) {
    mixtures[0] = first.map((v) => -v);
  }
  return mixtures;
}

function mixed(
  lights: readonly Float32Array[],
  mixture: readonly number[],
): Float32Array {
  const picture = new Float32Array((lights[0] as Float32Array).length);
  for (const [b, weight] of mixture.entries()) {
    if (weight === 0) continue;
    const light = lights[b] as Float32Array;
    for (let i = 0; i < picture.length; i++) {
      picture[i] = (picture[i] as number) + weight * (light[i] as number);
    }
  }
  return picture;
}

/** The weights of the basis pictures for each of `ways`. Between the lights a body was painted under they pass smoothly over the sphere. */
function tableOf(
  ways: readonly Way[],
  samples: readonly Way[],
  mixtures: readonly (readonly number[])[],
  near: (a: Way, b: Way) => number,
): Float32Array {
  const shares = solve(
    samples.map((a, i) =>
      samples.map((b, j) => near(a, b) + (i === j ? 1e-4 : 0)),
    ),
    samples.map((_, i) => mixtures.map((m) => m[i] ?? 0)),
  );
  const table = new Float32Array(ways.length * BASIS);
  for (const [i, way] of ways.entries()) {
    const nearness = samples.map((sample) => near(way, sample));
    for (let k = 0; k < BASIS; k++) {
      let sum = 0;
      for (const [j, share] of shares.entries()) {
        sum += (nearness[j] as number) * (share[k] as number);
      }
      table[i * BASIS + k] = sum;
    }
  }
  return table;
}

/** Weights that a body has in a table. */
const EACH = HOURS.length * LIVES.length * BASIS;

const between = (a: number, b: number, t: number): number =>
  a * (1 - t) + b * t;

/** Writes the weights of a body's basis pictures at an hour and an age. The table holds one body after another. */
export function weigh(
  into: Float32Array,
  table: ArrayLike<number>,
  body: number,
  { hour, life }: { readonly hour: number; readonly life: number },
): void {
  const [first = 0, second = 0] = HOURS;
  const h = clamp((hour - first) / (second - first), 0, HOURS.length - 1.0001);
  const l = clamp(life * (LIVES.length - 1), 0, LIVES.length - 1.0001);
  const [i, j] = [Math.floor(h), Math.floor(l)];
  const from = body * EACH + (i * LIVES.length + j) * BASIS;
  const next = LIVES.length * BASIS;
  for (let k = 0; k < BASIS; k++) {
    const at = (off: number): number => table[from + off + k] as number;
    into[k] = between(
      between(at(0), at(BASIS), l - j),
      between(at(next), at(next + BASIS), l - j),
      h - i,
    );
  }
}
/** Paints a body `px` pixels wide, for every hour of the day. */
export function paintBody(body: Body, px: number, brushes: Brushes): LitBody {
  const ways = HOURS.flatMap((hour) =>
    LIVES.map((life) => wayAt(body, life, hour)),
  );
  // A wisp takes the same light from everywhere.
  const flat = body.kind === "wisp";
  const samples = flat ? [ways[0] as Way] : samplesOf(ways);
  const painting = paintCloud(
    { seed: body.seed, kind: body.kind, px, ways: samples },
    brushes,
  );
  if (painting === null) {
    throw new Error(`Nothing was painted for the cloud ${body.key}.`);
  }
  const { lights, ...rest } = painting;
  const mixtures = mixturesOf(likeness(painting.cover, lights));
  const near = (a: Way, b: Way): number =>
    flat ? 1 : Math.exp(-(apart(a, b) ** 2) / (2 * NEAR * NEAR));
  return {
    ...rest,
    basis: mixtures.map((m) => mixed(lights, m)),
    table: tableOf(ways, samples, mixtures, near),
  };
}
