// How thick a cloud is at each place of a small box: heads rise in chains from
// one flat floor and carry smaller ones, and the air eats their edges. `x` runs
// right, `y` away from the eye and `z` up from the floor, in widths of the cloud.

import {
  between,
  clamp,
  fbm3,
  lerp,
  noise,
  smooth,
  strokeDraws,
} from "./numbers.ts";
import type { Puff, Shape } from "./shape.ts";

/** A box of cells with a corner at (x0, y0, z0). Cell (i, j, k) is at `k * layer + j * nx + i`. */
export interface Density {
  readonly nx: number;
  readonly ny: number;
  readonly nz: number;
  readonly layer: number;
  readonly step: number;
  readonly x0: number;
  readonly y0: number;
  readonly z0: number;
  /** How thick each cell is, 0 to 1. */
  readonly cells: Float32Array;
  /** The size of the body, by which its noise and its light are scaled. */
  readonly size: number;
}

type Grid = Omit<Density, "cells" | "size">;

interface Ball extends Puff {
  readonly z: number;
  /** 0 the body, 1 a head, 2 a smaller one on it, 3 what boils on those and loose bits. */
  readonly level: number;
}

const MOST_BALLS = 6000;

/** The broad low masses under the skyline, so a cloud is one company on one floor. */
function bodyOf(shape: Shape): Ball[] {
  const { tall } = shape;
  return Array.from({ length: 28 }, (_, i) => {
    const d = strokeDraws(shape.seed + 31, i);
    const x = lerp(0.02, 0.98, (i + 0.5 + 0.5 * (d() - 0.5)) / 28);
    const high = shape.skyline(x);
    return {
      x: x + shape.lean * 0.12 * tall,
      y: (d() - 0.4) * tall * 0.25,
      z: high * 0.42 + shape.slope * (x - 0.5),
      r: Math.min(high * 0.46, tall * 0.34),
      seed: Math.floor(d() * 1e6),
      level: 0,
    };
  });
}

/** The heads stood up in depth: those on the skyline in the middle of the body, the lower ones nearer to the eye. */
function headsOf(shape: Shape): Ball[] {
  const { tall } = shape;
  return shape.heads.flatMap((h) => {
    const high = Math.max(shape.skyline(h.x), tall * 0.05);
    const front = clamp(1 - (h.y + h.r * 0.8) / high);
    const y = (h.own - 0.5) * tall * 0.3 - front * tall * 0.42;
    const kids = h.kids.map((k) => ({
      x: k.x,
      y: y - h.r * lerp(-0.25, 0.65, strokeDraws(k.seed, 5)()),
      z: k.y,
      r: k.r,
      seed: k.seed,
      level: 2,
    }));
    return [{ x: h.x, y, z: h.y, r: h.r, seed: h.seed, level: 1 }, ...kids];
  });
}

/** Smaller balls on the face of one, more on some than on others. */
function boilingOn(p: Ball, least: number): Ball[] {
  const boil = strokeDraws(p.seed, 77)() ** 1.4;
  const count = Math.round(7 * (0.15 + 0.85 * boil));
  return Array.from({ length: count }, (_, i) => {
    const d = strokeDraws(p.seed + 1, i);
    const around = d() * 6.2832;
    const c = d() * 2 - 1;
    const f = Math.sqrt(1 - c * c);
    const dx = Math.cos(around) * f;
    const dy = -Math.abs(Math.sin(around)) * f;
    const dz = c * 0.8 + 0.25;
    const l = Math.hypot(dx, dy, dz);
    const r = p.r * between(d, 0.22, 0.5);
    const out = p.r * between(d, 0.72, 0.94) - r * 0.25;
    return {
      x: p.x + (dx / l) * out,
      y: p.y + (dy / l) * out,
      z: p.z + (dz / l) * out,
      r,
      seed: Math.floor(d() * 1e6),
      level: 3,
    };
  }).filter((k) => k.r >= least);
}

/** Every ball of a cloud that is not too small to see. */
function ballsOf(shape: Shape, least: number): Ball[] {
  const bits = shape.bits.map((p) => ({
    x: p.x,
    y: 0,
    z: p.y,
    r: p.r,
    seed: p.seed,
    level: 3,
  }));
  const balls = [...bodyOf(shape), ...headsOf(shape), ...bits].filter(
    (p) => p.r >= least,
  );
  let ring = balls.filter((p) => p.level === 1 || p.level === 2);
  for (let level = 0; level < 2 && balls.length <= MOST_BALLS; level++) {
    ring = ring.flatMap((p) => boilingOn(p, least));
    balls.push(...ring);
  }
  return balls;
}

/** One company of torn low cloud. */
interface Company {
  readonly x: number;
  readonly y: number;
  readonly wide: number;
  readonly high: number;
  readonly thick: number;
}

const SCUD_TALL = 0.24;

/** Returns how thick torn low cloud is at each place: some companies on one slanting floor, eaten by warped noise of many sizes. */
function scudOf(seed: number): (x: number, z: number) => number {
  const d = strokeDraws(seed, 1);
  const slope = (d() - 0.5) * 0.12;
  const main = between(d, 0.36, 0.64);
  const count = 4 + Math.floor(d() * 5);
  const first: Company = {
    x: main,
    y: SCUD_TALL * 0.42,
    wide: between(d, 0.24, 0.38),
    high: SCUD_TALL * between(d, 0.38, 0.52),
    thick: 1,
  };
  const others = Array.from({ length: count - 1 }, (): Company => ({
    x: clamp(main + (d() + d() - 1) * 0.6, 0.02, 0.98),
    y: SCUD_TALL * between(d, 0.2, 0.85),
    wide: between(d, 0.08, 0.24),
    high: SCUD_TALL * between(d, 0.2, 0.42),
    thick: between(d, 0.7, 1),
  }));
  const companies = [first, ...others];
  const f = 1.5 / SCUD_TALL;
  const s = seed % 983;
  return (x, z) => {
    const y = z - slope * (x - 0.5);
    let e = 0;
    for (const c of companies) {
      const rise = (y - c.y) / c.high;
      const across = (x - c.x) / c.wide;
      e = Math.max(
        e,
        c.thick *
          Math.exp(-(across ** 2) - rise * rise * (rise < 0 ? 2.4 : 0.9)),
      );
    }
    e *= smooth(-0.18, -0.04, x) * smooth(1.18, 1.04, x);
    if (e < 0.04) return 0;
    const u = x * f * 0.5;
    const v = y * f * 1.15;
    const wx = 0.55 * (noise(u * 1.7 + 9, v * 1.7, s + 3) - 0.5);
    const wy = 0.45 * (noise(u * 1.7, v * 1.7 + 9, s + 4) - 0.5);
    let lump = 0;
    let weight = 0.5;
    let scale = 1.5;
    for (let o = 0; o < 6; o++) {
      lump +=
        weight *
        Math.abs(
          2 * noise((u + wx) * scale + o * 7, (v + wy) * scale, s + 20 + o) - 1,
        );
      weight *= 0.62;
      scale *= 2.05;
    }
    return clamp(
      (e * 0.8 + 1.35 * (lump - 0.45) * smooth(0, 0.3, e) - 0.4) * 3,
      0,
      2.2,
    );
  };
}

function scudCells(shape: Shape, grid: Grid): Float32Array {
  const { nx, ny, nz, layer, step, x0, y0, z0 } = grid;
  const cells = new Float32Array(layer * nz);
  const thickAt = scudOf(shape.seed);
  for (let k = 0; k < nz; k++) {
    for (let i = 0; i < nx; i++) {
      const t = thickAt(x0 + i * step, z0 + k * step);
      if (t <= 0) continue;
      const deep = 0.05 * t + 0.004;
      for (let j = 0; j < ny; j++) {
        cells[k * layer + j * nx + i] =
          smooth(0, step * 1.2, deep - Math.abs(y0 + j * step)) *
          Math.min(1, 0.35 + t * 0.6);
      }
    }
  }
  return cells;
}

/** The first and last cell of a row that lie within `reach` of `middle`. */
const span = (
  middle: number,
  reach: number,
  from: number,
  step: number,
  count: number,
): readonly [number, number] => [
  Math.max(0, Math.ceil((middle - reach - from) / step)),
  Math.min(count - 1, Math.floor((middle + reach - from) / step)),
];

/** Writes how far inside a ball each cell near it lies, where that is farther than inside any ball before. */
function sinkInto(inside: Float32Array, p: Ball, grid: Grid): void {
  const { nx, ny, nz, layer, step, x0, y0, z0 } = grid;
  const reach = p.r * 1.3;
  const [k0, k1] = span(p.z, reach, z0, step, nz);
  for (let k = k0; k <= k1; k++) {
    const dz = z0 + k * step - p.z;
    const inLayer = reach * reach - dz * dz;
    if (inLayer <= 0) continue;
    const [j0, j1] = span(p.y, Math.sqrt(inLayer), y0, step, ny);
    for (let j = j0; j <= j1; j++) {
      const dy = y0 + j * step - p.y;
      const inRow = inLayer - dy * dy;
      if (inRow <= 0) continue;
      const [i0, i1] = span(p.x, Math.sqrt(inRow), x0, step, nx);
      const row = k * layer + j * nx;
      const base = dz * dz + dy * dy;
      for (let i = i0; i <= i1; i++) {
        const dx = x0 + i * step - p.x;
        const d = p.r - Math.sqrt(base + dx * dx);
        inside[row + i] = Math.max(inside[row + i] as number, d);
      }
    }
  }
}

/** Returns how thick a place is once the air has eaten at it: little at the boiling tops, much low down and on the lee side. */
function airOver(
  shape: Shape,
  size: number,
  step: number,
): (inside: number, x: number, y: number, z: number) => number {
  const s1 = 1 / (0.17 * size);
  const s2 = 1 / (0.05 * size);
  const s3 = 1 / (0.3 * size);
  const { torn, slope, tall, way } = shape;
  const seed = shape.seed % 100003;
  const rags = clamp(torn - 0.6);
  const skin = size * (0.2 + 0.34 * rags);
  const eaten = (
    inside: number,
    x: number,
    y: number,
    z: number,
    height: number,
  ): readonly [number, number] => {
    const big = fbm3(x * s1, y * s1, z * s1 * (1 + 0.5 * rags), seed, 3);
    const old = clamp((big - 0.42) * 4.5);
    const e = fbm3(x * s2, y * s2, z * s2, seed + 5, 3);
    const lee = 0.8 + 0.8 * clamp((x - 0.5) * way * 1.4);
    const eat =
      (0.55 + 0.45 * torn) * (0.35 + 0.65 * old) * (1.15 - 0.6 * height);
    const left =
      inside -
      size *
        lee *
        (0.055 * eat * (e * 1.7 - 0.15) +
          (0.1 * torn + 0.55 * rags) * (big - 0.42) * (1.1 - 0.5 * height) +
          0.17 *
            (Math.abs(2 * fbm3(x * s3, y * s3 * 0.6, z * s3, seed + 9, 3) - 1) -
              0.16));
    const edge = size * (0.006 + 0.03 * old * (1.1 - height)) + step * 0.6;
    return [
      smooth(0, 1, left / edge),
      3.4 * (e - 0.55) - 14 * Math.max(0, big - 0.47),
    ];
  };
  return (inside, x, y, z) => {
    if (inside < -0.03 * size) return 0;
    const above = z - slope * (x - 0.5);
    const height = clamp(above / tall);
    const foot = above / (0.035 * size);
    if (foot <= -1) return 0;
    // Only the skin and the foot of a body need the noise.
    const [thick, raised] =
      inside < skin || foot < 2.5 ? eaten(inside, x, y, z, height) : [1, 0];
    return thick * clamp(foot + raised) * (0.45 + 0.55 * Math.sqrt(height));
  };
}

function discOf(r: number): (readonly [number, number])[] {
  const disc: (readonly [number, number])[] = [];
  for (let j = -r; j <= r; j++) {
    for (let i = -r; i <= r; i++) if (i * i + j * j <= r * r) disc.push([i, j]);
  }
  return disc;
}

/** Returns 1 for each column (x, z) of cells whose cloud is as broad as a head there, seen by the eye. */
function broadColumns(cells: Float32Array, grid: Grid): Uint8Array {
  const { nx, nz, layer, step, z0 } = grid;
  const disc = discOf(Math.max(2, Math.round(0.048 / step)));
  const outline = new Uint8Array(nx * nz);
  for (let o = 0; o < cells.length; o++) {
    if ((cells[o] as number) > 0.3) {
      outline[Math.floor(o / layer) * nx + (o % nx)] = 1;
    }
  }
  const filled = (x: number, z: number): boolean =>
    x >= 0 && x < nx && z < nz && outline[z * nx + x] === 1;
  // Below the floor, and near it, nothing can stand out.
  const allowed = (x: number, z: number): boolean =>
    z < 0 || filled(x, z) || z0 + z * step <= 0.03;
  const broad = new Uint8Array(nx * nz);
  const keepRound = (i: number, k: number): void => {
    for (const [a, b] of disc) {
      const x = i + a;
      const z = k + b;
      if (x >= 0 && z >= 0 && x < nx && z < nz) broad[z * nx + x] = 1;
    }
  };
  for (let k = 0; k < nz; k++) {
    for (let i = 0; i < nx; i++) {
      if (disc.every(([a, b]) => allowed(i + a, k + b))) keepRound(i, k);
    }
  }
  return broad;
}

/**
 * Takes whatever stands out narrower than a head off a summer cloud's outline,
 * so it has shoulders and no horns.
 */
function takeOffHorns(cells: Float32Array, grid: Grid): void {
  const { nx, ny, nz, layer } = grid;
  const broad = broadColumns(cells, grid);
  for (let k = 0; k < nz; k++) {
    for (let i = 0; i < nx; i++) {
      if (broad[k * nx + i] === 1) continue;
      for (let j = 0; j < ny; j++) cells[k * layer + j * nx + i] = 0;
    }
  }
}

function solidCells(
  shape: Shape,
  balls: readonly Ball[],
  size: number,
  grid: Grid,
): Float32Array {
  const { nx, ny, nz, layer, step, x0, y0, z0 } = grid;
  const inside = new Float32Array(layer * nz).fill(-9);
  for (const p of balls) sinkInto(inside, p, grid);
  const thickness = airOver(shape, size, step);
  const cells = new Float32Array(layer * nz);
  for (let k = 0; k < nz; k++) {
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const o = k * layer + j * nx + i;
        cells[o] = thickness(
          inside[o] as number,
          x0 + i * step,
          y0 + j * step,
          z0 + k * step,
        );
      }
    }
  }
  if (shape.clean) takeOffHorns(cells, grid);
  return cells;
}

/** Builds the body of a cloud that is painted `px` pixels wide. */
export function densityOf(shape: Shape, px: number): Density {
  const [x0, z0, x1, z1] = shape.frame;
  const soft = shape.kind === "scud";
  // The strokes hide whatever is finer than four pixels.
  const step = Math.max((x1 - x0) / 190, Math.min(3.8 / px, shape.tall / 11));
  const balls = soft ? [] : ballsOf(shape, step * 0.9);
  const near = soft ? -0.12 : Math.min(9, ...balls.map((p) => p.y - p.r));
  const far = soft ? 0.12 : Math.max(-9, ...balls.map((p) => p.y + p.r));
  const y0 = near - 2 * step;
  const nx = Math.ceil((x1 - x0) / step) + 1;
  const ny = Math.min(110, Math.ceil((far - y0) / step) + 3);
  const nz = Math.ceil((z1 - z0) / step) + 1;
  const grid: Grid = { nx, ny, nz, layer: nx * ny, step, x0, y0, z0 };
  const size = soft ? 0.22 : Math.min(0.6, shape.tall * 1.1);
  const cells = soft
    ? scudCells(shape, grid)
    : solidCells(shape, balls, size, grid);
  return { ...grid, cells, size };
}
