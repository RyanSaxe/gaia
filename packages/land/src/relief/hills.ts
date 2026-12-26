// The hills from the land's edge out to the horizon, and the whole land in one coarse
// sheet that shows wherever no square is laid yet.

import { type Paint, R, normalized } from "@gaia/forms";
import { TAU, clamp, fbm, smooth } from "@gaia/numbers";
import { SKIRT } from "@gaia/plan";
import { bandsOn, hedgesOn } from "./scars.ts";
import type { Land } from "./land.ts";

/** Rings of the hills, and where the first and the last of them lie, in meters. */
const RINGS = 150;
const FROM = SKIRT - 20;
const TO = 1500;

/** The hills as a net of rings. */
class Net {
  readonly around: number;
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  /** How far each point stands over the hills before and behind it, -1 to 1. */
  readonly crest: Float32Array;
  readonly index: number[] = [];
  readonly #h: Float32Array;

  constructor(land: Land) {
    const { size } = land.plan;
    this.around = Math.round(clamp(size * 0.95, 560, 900));
    const count = (this.around + 1) * (RINGS + 1);
    this.positions = new Float32Array(count * 3);
    this.normals = new Float32Array(count * 3);
    this.crest = new Float32Array(count);
    this.#h = new Float32Array(count);
    this.#lay(land);
    for (let k = 0; k < count; k++) this.#light(k);
  }

  #lay({ plan: { size }, past, rough, wild }: Land): void {
    const w = this.around + 1;
    const end = size * 0.5 + TO;
    for (let a = 0; a <= this.around; a++) {
      const t = ((a % this.around) / this.around) * TAU;
      const sx = Math.sin(t);
      const sz = Math.cos(t);
      let first = size * 0.5;
      while (past(sx * first, sz * first) < FROM) first += 1;
      for (let r = 0; r <= RINGS; r++) {
        const d = first * (end / first) ** ((r / RINGS) ** 1.35);
        const k = r * w + a;
        const x = sx * d;
        const z = sz * d;
        const off = past(x, z);
        const fine = wild.fineTo(x, z);
        const y = rough(x, z);
        this.#h[k] = y;
        // It lies well under the fine squares, or its long triangles would stand out of a rock face.
        const deep = wild.spur(x, z) ? 20 : 5;
        this.positions[k * 3] = x;
        this.positions[k * 3 + 1] =
          y -
          0.7 * smooth(fine + 9, fine - 4, off) -
          deep * smooth(fine, fine - 10, off);
        this.positions[k * 3 + 2] = z;
        if (r === RINGS || a === this.around) continue;
        this.index.push(k, k + 1, k + w, k + 1, k + w + 1, k + w);
      }
    }
  }

  /** The point so many places round and out from another. */
  #beside(k: number, round: number, out: number): number {
    const w = this.around + 1;
    const a = k % w;
    const r = clamp((k - a) / w + out, 0, RINGS);
    return r * w + ((a + round + this.around) % this.around);
  }

  #light(k: number): void {
    const h = (i: number): number => this.#h[i] as number;
    const P = (i: number, axis: number): number =>
      this.positions[i * 3 + axis] as number;
    const e = this.#beside(k, 1, 0);
    const f = this.#beside(k, -1, 0);
    const g = this.#beside(k, 0, 1);
    const i = this.#beside(k, 0, -1);
    const ux = P(e, 0) - P(f, 0);
    const uy = h(e) - h(f);
    const uz = P(e, 2) - P(f, 2);
    const vx = P(g, 0) - P(i, 0);
    const vy = h(g) - h(i);
    const vz = P(g, 2) - P(i, 2);
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) * Math.sign(ny || 1);
    this.normals.set([nx / l, ny / l, nz / l], k * 3);
    const about = (h(this.#beside(k, 0, 7)) + h(this.#beside(k, 0, -7))) / 2;
    const d = Math.hypot(P(k, 0), P(k, 2));
    this.crest[k] = clamp((h(k) - about) / (d * 0.0085), -1, 1);
  }
}

/** One quiet sheet over the hills: lit along each crest and cool at each foot. */
function netOn(paint: Paint, land: Land): void {
  const net = new Net(land);
  const tone: number[] = [];
  const share: number[] = [];
  for (const [k, crest] of net.crest.entries()) {
    const x = net.positions[k * 3] as number;
    const z = net.positions[k * 3 + 2] as number;
    // Under a cloud's shadow here and there that is wider than a village.
    const cloud = smooth(0.54, 0.68, fbm(x / 330 + 3, z / 260, 2));
    const sand = land.wild.beach(x, z);
    // Old fields lie on it, each a shade from the next, and the shallow gullies that part its shoulders are a little deeper.
    const field = fbm(x / 74 + 9, z / 52 + 4, 2) - 0.5;
    const gully =
      smooth(0.09, 0, Math.abs(fbm(x / 95 + 31, z / 95 + 7, 2) - 0.5)) *
      smooth(0.99, 0.95, net.normals[k * 3 + 1] as number);
    tone.push(
      -0.04 +
        0.07 * crest -
        0.05 * cloud -
        0.06 * sand +
        0.07 * field -
        0.05 * gully,
    );
    share.push(1 - sand, sand, 0, 0);
  }
  paint.washes.push({
    mesh: net,
    row: R.lawn,
    rows: [R.lawn, R.ochre],
    share,
    patch: 260,
    rough: 0.008,
    tone,
    cast: false,
    order: 4,
  });
}

/** Meters between two points of the underlay. */
const CELL = 4;

/** The whole land and the skirt of near ground about it. Every corner lies under the lowest ground of all four cells round it, so it can never come up through a square. */
function underlayOn(paint: Paint, land: Land): void {
  const { plan, past, rough, worn, wild, brooks } = land;
  const n = Math.ceil((plan.size + 2 * SKIRT) / CELL);
  const x0 = (-n * CELL) / 2;
  const w = n + 1;
  const h = new Float32Array(w * w);
  for (let k = 0; k < h.length; k++) {
    h[k] = rough(x0 + (k % w) * CELL, x0 + Math.floor(k / w) * CELL);
  }
  const at = (a: number, b: number): number =>
    h[clamp(b, 0, n) * w + clamp(a, 0, n)] as number;
  const isIn = (a: number, b: number): boolean =>
    a < n &&
    b < n &&
    past(x0 + a * CELL + CELL / 2, x0 + b * CELL + CELL / 2) < SKIRT;
  const lowestAbout = (a: number, b: number): number =>
    Math.min(
      ...[-1, 0, 1].flatMap((d) => [-1, 0, 1].map((c) => at(a + c, b + d))),
    );
  const positions: number[] = [];
  const normals: number[] = [];
  const tone: number[] = [];
  const share: number[] = [];
  const index: number[] = [];
  for (let k = 0; k < h.length; k++) {
    const a = k % w;
    const b = (k - a) / w;
    const x = x0 + a * CELL;
    const z = x0 + b * CELL;
    positions.push(x, lowestAbout(a, b) - 0.5, z);
    normals.push(
      ...normalized([
        ((at(a - 1, b) - at(a + 1, b)) / (2 * CELL)) * 1.5,
        1,
        ((at(a, b - 1) - at(a, b + 1)) / (2 * CELL)) * 1.5,
      ]),
    );
    // Its beaches are sand, as the squares' are.
    const sand = past(x, z) > 0 ? wild.beach(x, z) : 0;
    const trod = sand === 0 ? smooth(0.3, 0.8, worn(x, z)) * 0.7 : 0;
    tone.push(-0.05 + 0.05 * (fbm(x / 90, z / 70, 2) - 0.5) - 0.05 * sand);
    share.push(1 - trod - sand, trod, sand, 0);
    if (isIn(a, b)) index.push(k, k + w, k + 1, k + 1, k + w, k + w + 1);
  }
  // Under a brook it lies below the bed, however narrow the cut.
  for (const { x, z, level } of brooks.flat()) {
    const near = (v: number): readonly number[] => {
      const from = Math.floor((v - x0) / CELL);
      return [from - 1, from, from + 1, from + 2].filter(
        (k) => k >= 0 && k <= n,
      );
    };
    for (const b of near(z)) {
      for (const a of near(x)) {
        const y = (b * w + a) * 3 + 1;
        positions[y] = Math.min(positions[y] as number, level - 1.2);
      }
    }
  }
  paint.washes.push({
    mesh: { positions, normals, index },
    row: R.lawn,
    rows: [R.lawn, R.soil, R.ochre],
    share,
    patch: 200,
    rough: 0.008,
    tone,
    cast: false,
    order: 4,
  });
}

export function hillsOn(paint: Paint, land: Land): void {
  netOn(paint, land);
  underlayOn(paint, land);
  bandsOn(paint, land);
  hedgesOn(paint, land);
}
