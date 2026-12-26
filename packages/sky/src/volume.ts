// The light in one cloud, followed once from each side through its body. What
// comes out is only a plan of tones for the strokes (`cloud.ts`).

import { type Density, densityOf } from "./density.ts";
import { clamp, smooth } from "./numbers.ts";
import type { Shape } from "./shape.ts";

/** A direction toward a light, seen from the cloud: right, away from the eye, up. */
export type Way = readonly [number, number, number];

/** Maps over the cloud's frame, the first row at the top. */
export interface Plan {
  readonly w: number;
  readonly h: number;
  /** The width of a cell, in widths of the cloud. */
  readonly step: number;
  /** How much of the sky behind it the cloud hides. */
  readonly cover: Float32Array;
  /** How much of the open sky each place sees. */
  readonly open: Float32Array;
  /** How far each place lies from the eye. */
  readonly away: Float32Array;
  /** For each light, how much of it arrives. */
  readonly lights: readonly Float32Array[];
}

/** How much cloud lies between a place and a light, on a grid `coarse` times as wide as the body's. */
interface Depth {
  readonly nx: number;
  readonly ny: number;
  readonly nz: number;
  readonly coarse: number;
  readonly through: Float32Array;
}

/** Where the open sky is asked for: straight up, and slanting to three sides. */
const SKY: readonly Way[] = [
  [0, 0, 1],
  [0.8, 0, 0.6],
  [-0.8, 0, 0.6],
  [0, -0.8, 0.6],
];

/** Follows one line through the body toward a light, in ever longer steps, until it leaves the body or no light would be left. */
function throughBody(
  body: Density,
  start: Way,
  way: Way,
  first: number,
  grow: number,
): number {
  const { nx, ny, nz, layer, cells, size, step } = body;
  const most = (0.9 * size) / step;
  let [x, y, z] = start;
  let sum = 0;
  let h = first;
  const inBox = (): boolean =>
    x >= 0 && y >= 0 && z >= 0 && x < nx && y < ny && z < nz;
  for (let n = 0; n < 60; n++) {
    x += way[0] * h;
    y += way[1] * h;
    z += way[2] * h;
    if (!inBox()) break;
    sum += (cells[(z | 0) * layer + (y | 0) * nx + (x | 0)] as number) * h;
    h *= grow;
    if (sum > most) break;
  }
  return sum * step;
}

function depthOf(body: Density, coarse: number, way: Way, grow: number): Depth {
  const nx = Math.ceil(body.nx / coarse) + 1;
  const ny = Math.ceil(body.ny / coarse) + 1;
  const nz = Math.ceil(body.nz / coarse) + 1;
  const through = new Float32Array(nx * ny * nz);
  for (let k = 0; k < nz; k++) {
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        through[(k * ny + j) * nx + i] = throughBody(
          body,
          [i * coarse + 0.5, j * coarse + 0.5, k * coarse + 0.5],
          way,
          coarse * 0.8,
          grow,
        );
      }
    }
  }
  return { nx, ny, nz, coarse, through };
}

/** Reads a depth at a cell of the body, passing smoothly between its own cells to the side and upward. */
function depthAt(depth: Depth, i: number, j: number, k: number): number {
  const { nx, ny, nz, coarse, through } = depth;
  const x = clamp((i - 0.5) / coarse, 0, nx - 1.001);
  const z = clamp((k - 0.5) / coarse, 0, nz - 1.001);
  const a = x | 0;
  const b = z | 0;
  const u = x - a;
  const v = z - b;
  const o = (b * ny + ((j / coarse) | 0)) * nx + a;
  const p = ny * nx;
  return (
    ((through[o] as number) * (1 - u) + (through[o + 1] as number) * u) *
      (1 - v) +
    ((through[o + p] as number) * (1 - u) +
      (through[o + p + 1] as number) * u) *
      v
  );
}

/** What the eye sees along one line, straight ahead through the body. */
interface Seen {
  cover: number;
  open: number;
  away: number;
}

/** Looks along the line of cell (i, k). It adds each light's share to `sums`, which start at 0. */
function look(
  body: Density,
  lights: readonly Depth[],
  sky: readonly Depth[],
  i: number,
  k: number,
  sums: Float64Array,
): Seen {
  const { nx, ny, layer, cells, size, step } = body;
  const dense = (11 / size) * step;
  const lens = 11 / size;
  let left = 1;
  let open = 0;
  let away = 0;
  for (let j = 0; j < ny && left > 0.02; j++) {
    const d = cells[k * layer + j * nx + i] as number;
    if (d < 0.004) continue;
    const e = Math.exp(-d * dense);
    const share = left * (1 - e);
    for (let n = 0; n < lights.length; n++) {
      const t = depthAt(lights[n] as Depth, i, j, k) * lens;
      sums[n] =
        (sums[n] as number) +
        share *
          (0.52 * Math.exp(-t * 0.9) +
            0.3 * Math.exp(-t * 0.22) +
            0.18 * Math.exp(-t * 0.05));
    }
    let above = 0;
    for (const s of sky) above += Math.exp(-depthAt(s, i, j, k) / (0.1 * size));
    open += share * above * 0.25;
    away += share * j * step;
    left *= e;
  }
  return { cover: 1 - left, open, away };
}

/** Averages a map over `reach` cells to each side, where there is cloud. */
function even(plan: Plan, map: Float32Array, reach: number): void {
  const { w, h, cover } = plan;
  const averaged = new Float32Array(w * h);
  const along = (step: number, count: number, from: number): void => {
    for (let a = 0; a < count; a++) {
      let sum = 0;
      let weight = 0;
      const last = Math.min(count - 1, a + reach);
      for (let k = Math.max(0, a - reach); k <= last; k++) {
        const c = (cover[from + k * step] as number) + 1e-4;
        sum += (map[from + k * step] as number) * c;
        weight += c;
      }
      averaged[from + a * step] = sum / weight;
    }
  };
  for (let row = 0; row < h; row++) along(1, w, row * w);
  map.set(averaged);
  for (let column = 0; column < w; column++) along(w, h, column);
  map.set(averaged);
}

/** Returns how far each place of the plan turns its face to each light, from -1 to 1. */
function facesOf(
  plan: Plan,
  ways: readonly Way[],
  tall: number,
): Float32Array[] {
  const { w, h, step, cover } = plan;
  const away = plan.away.slice();
  const e = Math.max(1, Math.round((0.02 * tall) / step));
  even(plan, away, e);
  const turned = ways.map(() => new Float32Array(w * h));
  const lengths = ways.map((way) => Math.hypot(...way));
  for (let z = 0; z < h; z++) {
    for (let x = 0; x < w; x++) {
      const o = z * w + x;
      if ((cover[o] as number) < 0.3) continue;
      const pick = (X: number, Z: number): number => {
        const q = clamp(Z, 0, h - 1) * w + clamp(X, 0, w - 1);
        return away[(cover[q] as number) < 0.3 ? o : q] as number;
      };
      const gx = (pick(x + e, z) - pick(x - e, z)) / (2 * e * step);
      const gz = (pick(x, z - e) - pick(x, z + e)) / (2 * e * step);
      const l = Math.hypot(gx, 1, gz);
      for (const [n, way] of ways.entries()) {
        (turned[n] as Float32Array)[o] =
          (gx * way[0] - way[1] + gz * way[2]) / (l * (lengths[n] as number));
      }
    }
  }
  return turned;
}

/**
 * Turns every head's own face to the light, or away from it. Shadow alone would
 * make one flat slab of the shaded side.
 */
function faceTheLight(plan: Plan, ways: readonly Way[], tall: number): void {
  const turned = facesOf(plan, ways, tall);
  for (const [n, way] of ways.entries()) {
    const face = turned[n] as Float32Array;
    const light = plan.lights[n] as Float32Array;
    even(plan, face, 1);
    const front = smooth(0.75, 0.2, way[1] / Math.hypot(...way));
    for (let o = 0; o < light.length; o++) {
      const l = light[o] as number;
      const t = face[o] as number;
      light[o] = clamp(
        l * (1 + 0.35 * front * (t - 0.35)) +
          0.34 * front * smooth(0.45, 0.95, t) * smooth(0.02, 0.22, l),
      );
    }
  }
}

function unit(way: Way): Way {
  const l = Math.hypot(...way);
  return [way[0] / l, way[1] / l, way[2] / l];
}

/** Finds the light in one cloud, painted `px` pixels wide, for each direction in `ways`. */
export function planOf(shape: Shape, px: number, ways: readonly Way[]): Plan {
  const body = densityOf(shape, px);
  const { nx: w, nz: h, step } = body;
  const lit = ways.map((way) => depthOf(body, 2, unit(way), 1.06));
  const sky = SKY.map((way) => depthOf(body, 4, way, 1.12));
  const plan: Plan = {
    w,
    h,
    step,
    cover: new Float32Array(w * h),
    open: new Float32Array(w * h),
    away: new Float32Array(w * h),
    lights: ways.map(() => new Float32Array(w * h)),
  };
  const sums = new Float64Array(ways.length);
  for (let k = 0; k < h; k++) {
    for (let i = 0; i < w; i++) {
      sums.fill(0);
      const seen = look(body, lit, sky, i, k, sums);
      const o = (h - 1 - k) * w + i;
      plan.cover[o] = seen.cover;
      if (seen.cover <= 0.003) continue;
      plan.open[o] = seen.open / seen.cover;
      plan.away[o] = seen.away / seen.cover;
      for (const [n, light] of plan.lights.entries()) {
        light[o] = (sums[n] as number) / seen.cover;
      }
    }
  }
  // The coarse grids leave a weave behind, which a small average inside the body takes out. The strokes draw what is fine.
  even(plan, plan.open, 3);
  even(plan, plan.away, 1);
  for (const light of plan.lights) even(plan, light, 1);
  if (shape.kind !== "scud") faceTheLight(plan, ways, shape.tall);
  return plan;
}
