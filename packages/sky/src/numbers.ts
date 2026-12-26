// The numbers under every stroke: seeded chances and smooth noise. A cloud's
// strokes depend on nothing but these, so one seed paints one sky everywhere.

export const clamp = (x: number, a = 0, b = 1): number =>
  Math.min(b, Math.max(a, x));

export const lerp = (a: number, b: number, t: number): number =>
  a + (b - a) * t;

/** 0 below `a`, 1 above `b`, and an even passing between them. `a` may be the larger. */
export function smooth(a: number, b: number, x: number): number {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

/** Draws the next number in [0, 1). */
export type Draw = () => number;

export function drawsOf(seed: number): Draw {
  let state = (seed * 2654435761) >>> 0;
  const draw = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  draw();
  draw();
  return draw;
}

/** The draws of one stroke. They depend only on its number, so painting more strokes never changes an earlier one. */
export const strokeDraws = (seed: number, stroke: number): Draw =>
  drawsOf(((seed * 7349) ^ (stroke * 40503)) >>> 0);

export const between = (draw: Draw, a: number, b: number): number =>
  lerp(a, b, draw());

function hash2(x: number, y: number, seed: number): number {
  let h =
    Math.imul(x, 374761393) +
    Math.imul(y, 668265263) +
    Math.imul(seed | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth noise over the plane, 0 to 1. */
export function noise(x: number, y: number, seed = 0): number {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const f = x - i;
  const g = y - j;
  const u = f * f * (3 - 2 * f);
  const v = g * g * (3 - 2 * g);
  return lerp(
    lerp(hash2(i, j, seed), hash2(i + 1, j, seed), u),
    lerp(hash2(i, j + 1, seed), hash2(i + 1, j + 1, seed), u),
    v,
  );
}

/** Noise of several sizes laid over one another, 0 to 1. */
export function fbm(
  x: number,
  y: number,
  seed: number,
  octaves: number,
): number {
  let sum = 0;
  let weight = 0.5;
  let total = 0;
  let u = x;
  let v = y;
  for (let i = 0; i < octaves; i++) {
    sum += weight * noise(u, v, seed + i * 17);
    total += weight;
    weight *= 0.5;
    u = u * 2.03 + 5.1;
    v = v * 2.03 + 1.7;
  }
  return sum / total;
}

function hash3(x: number, y: number, z: number, seed: number): number {
  let n =
    (Math.imul(x, 374761393) +
      Math.imul(y, 668265263) +
      Math.imul(z, 1274126177) +
      Math.imul(seed, 1911520717)) |
    0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  n = Math.imul(n ^ (n >>> 16), -2048144777);
  return ((n ^ (n >>> 13)) & 0xffffff) / 16777215;
}

function noise3(x: number, y: number, z: number, seed: number): number {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const k = Math.floor(z);
  const f = x - i;
  const g = y - j;
  const h = z - k;
  const u = f * f * (3 - 2 * f);
  const v = g * g * (3 - 2 * g);
  const w = h * h * (3 - 2 * h);
  const a = hash3(i, j, k, seed);
  const b = hash3(i + 1, j, k, seed);
  const c = hash3(i, j + 1, k, seed);
  const d = hash3(i + 1, j + 1, k, seed);
  const e = hash3(i, j, k + 1, seed);
  const l = hash3(i + 1, j, k + 1, seed);
  const m = hash3(i, j + 1, k + 1, seed);
  const n = hash3(i + 1, j + 1, k + 1, seed);
  const p = a + (b - a) * u;
  const q = c + (d - c) * u;
  const r = e + (l - e) * u;
  const t = m + (n - m) * u;
  const o = p + (q - p) * v;
  return o + (r + (t - r) * v - o) * w;
}

/** The same as `fbm`, through space. */
export function fbm3(
  x: number,
  y: number,
  z: number,
  seed: number,
  octaves: number,
): number {
  let weight = 0.5;
  let sum = 0;
  let total = 0;
  let u = x;
  let v = y;
  let w = z;
  for (let i = 0; i < octaves; i++) {
    sum += weight * noise3(u, v, w, seed + i * 17);
    total += weight;
    weight *= 0.5;
    u = u * 2.03 + 11.3;
    v = v * 2.03 + 5.7;
    w = w * 2.03 + 3.1;
  }
  return sum / total;
}
