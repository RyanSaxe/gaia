// The country past the land's edge: how its hills lie and where woods stand on them.
// A walker may stand right on the edge, so all of it is judged by the eye nearest to
// it, `past` meters away, however large the world is.

import { TAU, fbm, lerp, noise, power, smooth } from "@gaia/numbers";
import type { Point } from "@gaia/plan";
import type { Land } from "../relief/land.ts";

/** Meters past the edge where single trees give way to the canopy. */
export const TREES = 400;
/** Meters past the edge that stay free, so nobody finds a plant that is no part of the code. */
export const NEAREST = 9;
/** Meters past the edge where the fields begin, with their hedges and their passages of pale grass. The hillside before them is seen from near by, and has thickets of its own. */
export const FIELDS = 90;
/** Meters past the edge to which the first tongues of the woods reach in. */
const FROM = 42;
/** Meters from the first woods to the end of all. */
const DEPTH = 1380;
/** Directions in which the lie of the hills is read. */
const SPOKES = 126;
const STEP = 1 + TAU / SPOKES;
/** Ground this low is water, where nothing stands. */
const WATER = 0.6;

/** A place so far from the middle of the land, at an angle round it. */
export const placeAt = (a: number, d: number): Point => [
  Math.cos(a) * d,
  Math.sin(a) * d,
];

/** A place `m` meters nearer to the middle of the land. */
export function inward(x: number, z: number, m: number): Point {
  const k = 1 - m / Math.hypot(x, z);
  return [x * k, z * k];
}

export class Country {
  /** How far from the middle the woods may begin and where they end, in meters. */
  readonly start: number;
  readonly to: number;
  readonly height: Land["rough"];
  readonly #land: Land;
  /** Shifts the noises. */
  readonly o: number;
  readonly #hills = new Map<number, readonly [height: number, dry: number]>();
  readonly #wooded = new Map<number, number>();
  readonly #eyes = new Map<number, number>();

  constructor(land: Land) {
    this.#land = land;
    this.height = land.rough;
    this.o = (land.plan.seed * 13.7) % 97;
    this.start = this.#beginning();
    this.to = this.start + DEPTH;
  }

  /** The nearest ring any part of which lies far enough past the edge. */
  #beginning(): number {
    for (let d = 60; d < 4000; d += 10) {
      for (let i = 0; i < 48; i++) {
        if (this.past(...placeAt((i / 48) * TAU, d)) > NEAREST) return d;
      }
    }
    throw new Error("The far woods found no land past the edge.");
  }

  /** Meters past the edge as the woods grow by it. */
  past(x: number, z: number): number {
    return this.#land.wild.woods(x, z, this.#land.past(x, z));
  }

  /** The lie of the hills, read once at points a twentieth of their distance apart. Hills this far off have no smaller shape. */
  #hill(i: number, j: number): readonly [height: number, dry: number] {
    const id = (((i % SPOKES) + SPOKES) % SPOKES) * 4096 + j;
    const had = this.#hills.get(id);
    if (had !== undefined) return had;
    const [x, z] = placeAt((i / SPOKES) * TAU, this.start * power(STEP, j));
    const h = this.height(x, z);
    const own = [h, h < WATER ? 0 : 1] as const;
    this.#hills.set(id, own);
    return own;
  }

  /** About how high the hills are, and how far a place is dry land, 0 to 1. */
  lie(x: number, z: number): readonly [height: number, dry: number] {
    const u = (Math.atan2(z, x) / TAU) * SPOKES;
    const v = Math.max(
      0,
      Math.log(Math.hypot(x, z) / this.start) / Math.log(STEP),
    );
    const i = Math.floor(u);
    const j = Math.floor(v);
    const a = this.#hill(i, j);
    const b = this.#hill(i + 1, j);
    const c = this.#hill(i, j + 1);
    const d = this.#hill(i + 1, j + 1);
    const mixed = (k: 0 | 1): number =>
      lerp(lerp(a[k], b[k], u - i), lerp(c[k], d[k], u - i), v - j);
    return [mixed(0), mixed(1)];
  }

  /** Where the wood stands, `e` meters past the edge: tongues with open grass between, few near the edge and closing toward the hills. */
  woody(x: number, z: number, e: number): number {
    const { o } = this;
    return (
      fbm(x / 260 + o, z / 230, 3) +
      0.05 * (noise(x / 31, z / 31 + o) - 0.5) +
      0.12 * smooth(TREES, 1000, e) +
      0.12 * (noise(x / 84 + 2 * o, z / 84) - 0.5) * smooth(330, 200, e) -
      0.1 * smooth(210, FROM, e)
    );
  }

  /** How far a place is wood, 0 to 1. */
  cover(x: number, z: number): number {
    const e = this.past(x, z);
    if (e < FROM) return 0;
    // Small groves stand on the grass, but only near by, because from afar a grove alone is a blot.
    const grove =
      e < TREES ? smooth(0.7, 0.76, noise(x / 105 + 3 * this.o, z / 88)) : 0;
    const c = Math.max(smooth(0.5, 0.55, this.woody(x, z, e)), grove);
    if (c === 0) return 0;
    const dry = smooth(0.5, 0.9, this.lie(x, z)[1]);
    return c * smooth(FROM, FROM + 22, e) * dry;
  }

  /** The same on squares of 6 m, each worked out once, for questions about what stands round a tree. */
  wooded(x: number, z: number): number {
    const i = Math.round(x / 6);
    const j = Math.round(z / 6);
    const id = i * 8192 + j;
    const had = this.#wooded.get(id);
    if (had !== undefined) return had;
    const own = this.cover(i * 6, j * 6);
    this.#wooded.set(id, own);
    return own;
  }

  /** The highest eye that may look at a place from inside the land. */
  #eyeAt(x: number, z: number, e: number): number {
    const k = Math.round((Math.atan2(z, x) / TAU) * SPOKES);
    const had = this.#eyes.get(k);
    if (had !== undefined) return had;
    const own =
      Math.max(
        ...[25, 80, 160, 260].map((m) => this.height(...inward(x, z, e + m))),
      ) + 7;
    this.#eyes.set(k, own);
    return own;
  }

  /** How far a wood is one of firs, 0 to 1. */
  firry(x: number, z: number): number {
    return noise(x / 85 + this.o, z / 85 + 9);
  }

  /** How tall the wood stands, in meters. The skyline rises and falls by whole groves. */
  tall(x: number, z: number): number {
    const { o } = this;
    return (
      9 +
      10 * smooth(0.2, 0.8, noise(x / 95 + o, z / 85)) +
      2 * noise(x / 25, z / 25 + o)
    );
  }

  /** A cloud's shadow lies over some woods and leaves others in the sun. */
  sunny(x: number, z: number): number {
    const cloud = noise(x / 210, z / 210 + this.o);
    return 0.13 * (smooth(0.3, 0.7, cloud) - 0.5);
  }

  /** Whether the wood in front hides everything below `top`, so nothing need be painted there. Between spires one sees far down. */
  isHidden(x: number, z: number, e: number, top: number): boolean {
    const eye = this.#eyeAt(x, z, e);
    const rise = (top - eye) / (e + 25);
    for (const m of [22, 45, 80, 140, 240]) {
      if (m > e - FROM) break;
      const [a, b] = inward(x, z, m);
      if (this.wooded(a, b) <= 0.95) continue;
      const share = this.firry(a, b) > 0.6 ? 0.5 : 0.76;
      const over = this.lie(a, b)[0] + share * this.tall(a, b) - eye;
      if (over / (e + 25 - m) > rise) return true;
    }
    return false;
  }

  /** How fast the hills rise along x and z. */
  rise(x: number, z: number): readonly [number, number] {
    const h = this.height;
    return [(h(x + 1, z) - h(x - 1, z)) / 2, (h(x, z + 1) - h(x, z - 1)) / 2];
  }
}
