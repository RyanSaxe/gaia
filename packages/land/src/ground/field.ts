// What the ground is like at every point. Slow questions are asked of the land on a
// lattice fixed in the world, so a square cut anywhere, at any size, reads the same
// ground.

import { type Vec3, clamp, fbm, lerp, noise, smooth } from "@gaia/numbers";
import type { Notes } from "@gaia/plan";
import { COVERS, type Cover, type Five } from "./covers.ts";
import { LIFTED, liftsOf } from "./even.ts";
import type { Lie } from "./lie.ts";

/** The land as its ground sees it. */
export interface Ground {
  readonly seed: number;
  readonly height: (x: number, z: number) => number;
  /** The coarser height that land far from the eye is drawn at. */
  readonly rough: (x: number, z: number) => number;
  readonly lie: (x: number, z: number) => Lie;
  readonly notes: Notes;
}

/** What is kept of a lie as it is, in this order. */
const PLAIN = [
  "quality",
  "wet",
  "shade",
  "rock",
  "worn",
  "mown",
  "flowers",
  "closed",
  "village",
  "petals",
  "nook",
  "trunk",
  "dry",
  "dead",
] as const satisfies readonly (keyof Lie)[];
type Plain = (typeof PLAIN)[number];

/** Where the numbers of a node lie: its painted slope, how light it is, its covers, the plain ones and the shifts of its ramps. */
const NX = 0;
const NZ = 1;
const TONE = 2;
const FIRST = 3;
const REST = FIRST + COVERS.length;
const PLACE = Object.fromEntries(
  PLAIN.map((name, k) => [name, REST + k]),
) as Readonly<Record<Plain, number>>;
const LIFT = REST + PLAIN.length;
const WIDTH = LIFT + LIFTED;

const TALL = COVERS.indexOf("tall-meadow");
const LOW = [COVERS.indexOf("short-turf"), COVERS.indexOf("alpine")] as const;
const FLOWERS = PLACE.flowers;

/** One point of the ground. */
export interface Spot extends Readonly<Record<Plain, number>> {
  readonly x: number;
  readonly z: number;
  /** The earth's height, its painted normal and how light it is. */
  readonly y: number;
  readonly n: Vec3;
  readonly tone: number;
  /** How much of each cover grows here, summing to 1, and the one that wins this very spot. */
  readonly covers: readonly number[];
  readonly cover: Cover;
  /** How far each ramp is shifted here to sit beside lawn. */
  readonly lifts: Float64Array;
}

/** Nodes across the window that a field keeps, a power of two. It is wider than any square with all that reaches into it. */
const WINDOW = 128;

/**
 * The ground on its lattice. It keeps the nodes of a window that moves with whoever
 * asks: a node falls out when another one comes that has its place, and is worked out
 * again when it is asked for. All of a large land would be gigabytes.
 */
export class Field {
  readonly ground: Ground;
  /** Meters between two nodes. */
  readonly #step: number;
  readonly #nodes = new Float64Array(WINDOW * WINDOW * WIDTH);
  /** Which node lies in each place of the window. */
  readonly #held = new Float64Array(WINDOW * WINDOW).fill(NaN);
  readonly #at = new Float64Array(WIDTH);
  /** The piece for which the nodes were worked out. */
  #piece = 0;

  constructor(ground: Ground, step: number) {
    this.ground = ground;
    this.#step = step;
  }

  /** Where the numbers of a node begin. */
  #node(i: number, j: number): number {
    const { piece } = this.ground.notes;
    if (this.#piece !== piece) {
      this.#held.fill(NaN);
      this.#piece = piece;
    }
    const place = (j & (WINDOW - 1)) * WINDOW + (i & (WINDOW - 1));
    const from = place * WIDTH;
    const id = i * 4194304 + j;
    if (this.#held[place] !== id) {
      this.#measure(i, j, this.#nodes.subarray(from, from + WIDTH));
      this.#held[place] = id;
    }
    return from;
  }

  #measure(i: number, j: number, v: Float64Array): void {
    const step = this.#step;
    const { height: H, lie: lieAt, seed } = this.ground;
    const x = i * step;
    const z = j * step;
    const s = seed % 977;
    const e = Math.max(0.35, step * 0.6);
    const w = Math.max(1.6, step * 1.5);
    const h = H(x, z);
    const a = (H(x + e, z) - H(x - e, z)) / (2 * e);
    const b = (H(x, z + e) - H(x, z - e)) / (2 * e);
    const hollow =
      (H(x + w, z) + H(x - w, z) + H(x, z + w) + H(x, z - w)) / 4 - h;
    const lie = lieAt(x, z);
    const climb = climbAt(H, x, z, { h, a, b, hollow, s, least: lie.climb });
    const g = Math.hypot(a, b);
    // An easy slope is overstated. A long climb or a steep bank is not, or all of it would lie in one dark shade whenever the sun is behind it. The earth under it does the same.
    const much =
      g < 0.2
        ? 1.7
        : lerp(
            1.7,
            Math.min(0.45, 0.34 + 0.3 * (g - 0.2)) / g,
            Math.max(climb.long, smooth(0.7, 1, g)),
          );
    v[NX] = -a * much;
    v[NZ] = -b * much;
    v[TONE] = swell(x, z, s) - clamp(hollow * 0.7, -0.035, 0.06) + climb.tone;
    let sum = 0;
    for (const [k, cover] of lie.covers.entries()) {
      const share = Math.max(0, cover);
      v[FIRST + k] = share;
      sum += share;
    }
    for (let k = FIRST; k < REST; k++) v[k] = (v[k] as number) / sum;
    // Nobody mows or grazes a long climb evenly: most of it stands long, with short passages between.
    if (climb.long > 0) {
      const long =
        climb.long * smooth(0.4, 0.47, fbm(x / 12 + 23, z / 9 + s, 2));
      for (const k of LOW) {
        const all = (v[FIRST + k] as number) * long;
        v[FIRST + k] = (v[FIRST + k] as number) - all;
        v[FIRST + TALL] = (v[FIRST + TALL] as number) + all;
      }
    }
    for (const [k, name] of PLAIN.entries()) v[REST + k] = lie[name];
    // Flowers stand on it in a few drifts.
    const drift = smooth(0.47, 0.58, fbm(x / 13 + 61, z / 11 + s, 2));
    v[FLOWERS] = Math.max(v[FLOWERS] as number, 0.7 * climb.long * drift);
    v.set(liftsOf(lie.palettes), LIFT);
  }

  #read(x: number, z: number): Float64Array {
    const u = x / this.#step;
    const v = z / this.#step;
    const i = Math.floor(u);
    const j = Math.floor(v);
    const f = u - i;
    const g = v - j;
    const a = this.#node(i, j);
    const b = this.#node(i + 1, j);
    const c = this.#node(i, j + 1);
    const d = this.#node(i + 1, j + 1);
    const nodes = this.#nodes;
    const out = this.#at;
    for (let k = 0; k < WIDTH; k++) {
      out[k] =
        ((nodes[a + k] as number) * (1 - f) + (nodes[b + k] as number) * f) *
          (1 - g) +
        ((nodes[c + k] as number) * (1 - f) + (nodes[d + k] as number) * f) * g;
    }
    return out;
  }

  /** One number of the ground at a point, for those who need no more. */
  one(name: Plain, x: number, z: number): number {
    return this.#one(PLACE[name], x, z);
  }

  /** How light the ground is at a point. */
  tone(x: number, z: number): number {
    return this.#one(TONE, x, z);
  }

  #one(k: number, x: number, z: number): number {
    const u = x / this.#step;
    const v = z / this.#step;
    const i = Math.floor(u);
    const j = Math.floor(v);
    const f = u - i;
    const g = v - j;
    const at = (a: number, b: number): number =>
      this.#nodes[this.#node(a, b) + k] as number;
    return (
      (at(i, j) * (1 - f) + at(i + 1, j) * f) * (1 - g) +
      (at(i, j + 1) * (1 - f) + at(i + 1, j + 1) * f) * g
    );
  }

  /** The ground at a point. Covers meet in islands and bays, never along a line. */
  spot(x: number, z: number, y = this.ground.height(x, z)): Spot {
    const o = this.#read(x, z);
    const nx = o[NX] as number;
    const nz = o[NZ] as number;
    const l = Math.hypot(nx, 1, nz);
    const covers = Array.from(o.subarray(FIRST, REST));
    let best = 0;
    let most = -1;
    for (const [k, w] of covers.entries()) {
      if (w <= 0.01) continue;
      const m = w > 0.98 ? w : w + islandAt(x, z, k, w);
      if (m > most) {
        most = m;
        best = k;
      }
    }
    const plain = (k: number): number => o[REST + k] as number;
    // Written out, in the order of `PLAIN`, because every blade asks.
    return {
      x,
      z,
      y,
      n: [nx / l, 1 / l, nz / l],
      tone: o[TONE] as number,
      covers,
      cover: COVERS[best] as Cover,
      lifts: o.slice(LIFT),
      quality: plain(0),
      wet: plain(1),
      shade: plain(2),
      rock: plain(3),
      worn: plain(4),
      mown: plain(5),
      flowers: plain(6),
      closed: plain(7),
      village: plain(8),
      petals: plain(9),
      nook: plain(10),
      trunk: plain(11),
      dry: plain(12),
      dead: plain(13),
    };
  }
}

/** How far a cover with a share of `w` stands out there from the others. */
const islandAt = (x: number, z: number, k: number, w: number): number =>
  Math.min(1, 4 * w * (1 - w)) *
  (0.75 * (fbm(x / 3.4 + k * 17, z / 3.4, 2) - 0.5) +
    0.3 * (noise(x / 0.7 + k * 9, z / 0.7) - 0.5));

/** Broad slow passages of light first, with long bands across them, then smaller ones, all close in value. */
const swell = (x: number, z: number, s: number): number =>
  -0.06 +
  0.17 * (fbm(x / 47 + s, z / 39 + 11, 2) - 0.5) +
  0.13 * (fbm((x + 0.6 * z) / 70 + s, (z - 0.6 * x) / 13 + 5, 2) - 0.5) +
  0.19 * (fbm(x / 8 + 9, z / 6 + s, 2) - 0.5) +
  0.06 * (fbm(x / 2.7 + 5, z / 2.2 + s, 2) - 0.5);

/** Whether a place is on a long climb, 0 to 1, and how light it is there, about zero. */
interface Climb {
  readonly long: number;
  readonly tone: number;
}
const FLAT: Climb = { long: 0, tone: 0 };

interface Slope {
  readonly h: number;
  /** How fast it climbs along x and z, and how far it lies under what is about it. */
  readonly a: number;
  readonly b: number;
  readonly hollow: number;
  /** Shifts the noises. */
  readonly s: number;
  /** How long a climb it is at the least. */
  readonly least: number;
}

/**
 * How light a long climb is. A hill in a painting is a few broad strokes of light and
 * of dark that run down it with its folds: light on its backs and where it bends over
 * at the brow, dark in the folds and at the foot. Without them a large slope is one
 * flat green. They are the ground's own tone, so the earth and all that grows on it
 * share them. It is for slopes that rise some three meters within sixteen. Any
 * smaller one is read as a whole already.
 */
function climbAt(
  H: Ground["height"],
  x: number,
  z: number,
  { h, a, b, hollow, s, least }: Slope,
): Climb {
  const g = Math.hypot(a, b);
  if (g < 0.12 && least === 0) return FLAT;
  const ux = a / (g || 1);
  const uz = b / (g || 1);
  const above = H(x + ux * 14, z + uz * 14) - h;
  const both = Math.abs(above) + Math.abs(h - H(x - ux * 14, z - uz * 14));
  const long = Math.max(
    least,
    smooth(2.4, 4.4, both * 0.57) * smooth(0.12, 0.2, g) * smooth(1.4, 1, g),
  );
  if (long <= 0) return FLAT;
  // Along the climb it changes within a few strides, down the climb it stays for many. Each stroke leans a little and has its own length.
  const along = uz * x - ux * z;
  const down = ux * x + uz * z;
  const broad = fbm(along / 15 + 0.012 * down + s, down / 46 + 7, 2);
  const fine = fbm(along / 4.6 + 0.05 * down + 31, down / 17 + s, 2);
  const strokes =
    (smooth(0.36, 0.64, broad) - 0.5) * 0.17 +
    (smooth(0.34, 0.66, fine) - 0.5) * 0.08;
  const brow = smooth(0.35, 0.05, above / (both + 0.01));
  return {
    long,
    tone:
      long * (0.075 + strokes + 0.05 * brow - clamp(hollow * 0.5, -0.05, 0.05)),
  };
}

/** One of five numbers, from ruined to thriving, by how whole a place is. */
export function byCare(five: Five, quality: number): number {
  const t = clamp(quality) * 4;
  const i = Math.min(3, Math.floor(t));
  return lerp(five[i] as number, five[i + 1] as number, t - i);
}
