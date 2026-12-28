// Where the rock of a square is, read on the points of the land's own mesh and a
// little past it: how much rock, the level way it faces, its foot and its lip.

import { clamp, lerp, noise, smooth } from "@gaia/numbers";
import { CHUNK } from "./laid.ts";
import type { Land } from "./land.ts";
import { CELL, SIDE } from "./squares.ts";

/** Points read past the square on every side. */
export const MARGIN = 14;
/** Points across a wall. */
export const WIDE = SIDE + 1 + 2 * MARGIN;

/** Below this a crag has a top of its own, somewhere up the hillside. */
export const CRAG = 1.4;

export interface Wall {
  /** The place of its first point. */
  readonly x0: number;
  readonly z0: number;
  /** How much of each point is rock, 0 to 1. */
  readonly rock: Float32Array;
  /** The way it faces: down the slope. */
  readonly sin: Float32Array;
  readonly cos: Float32Array;
  /** The heights of its foot, its lip and the ground itself. */
  readonly foot: Float32Array;
  readonly lip: Float32Array;
  readonly h: Float32Array;
  /** How far turf has come over the rock beside a gully, 0 to 1. */
  readonly turf: Float32Array;
  /** How far up the hillside rock reaches there, as the wild says it. */
  readonly crag: Float32Array;
}

/** A field of numbers, one for each point of a wall. */
const field = (): Float32Array => new Float32Array(WIDE * WIDE);

const isInside = (a: number, b: number): boolean =>
  a >= 0 && b >= 0 && a < WIDE && b < WIDE;

/** How steep the ground gets, read at points far apart, which is enough to say that a square is easy ground. */
function steepestIn(land: Land, i: number, j: number): number {
  let steepest = 0;
  for (let b = -1; b <= 12; b++) {
    let had = 0;
    for (let a = -1; a <= 13; a++) {
      const x = i * CHUNK + a * 4;
      const z = j * CHUNK + b * 4;
      const h = land.rough(x, z);
      const beside = land.rough(x, z + 2);
      if (a >= 0) steepest = Math.max(steepest, Math.abs(h - had));
      steepest = Math.max(steepest, 1.6 * Math.abs(h - beside));
      had = h;
    }
  }
  return steepest;
}

/** The most of a field within three points of each, first along rows and then, where there is any, along columns. */
function mostAbout(of: Float32Array): (k: number) => number {
  const reach = 3;
  const along = field();
  for (let b = 0; b < WIDE; b++) {
    for (let a = 0; a < WIDE; a++) {
      let most = 0;
      const last = Math.min(WIDE - 1, a + reach);
      for (let c = Math.max(0, a - reach); c <= last; c++) {
        most = Math.max(most, of[b * WIDE + c] as number);
      }
      along[b * WIDE + a] = most;
    }
  }
  return (k) => {
    const a = k % WIDE;
    const b = (k - a) / WIDE;
    let most = 0;
    const last = Math.min(WIDE - 1, b + reach);
    for (let c = Math.max(0, b - reach); c <= last; c++) {
      most = Math.max(most, along[c * WIDE + a] as number);
    }
    return most;
  };
}

/** A wall while it is being read. Every step starts from what the one before it found. */
class Reading implements Wall {
  readonly x0: number;
  readonly z0: number;
  readonly rock = field();
  readonly sin = field();
  readonly cos = field();
  readonly foot = field();
  readonly lip = field();
  readonly h = field();
  readonly turf = field();
  readonly crag = field().fill(3);
  /** How far turf has come down into the rock from a gully, above 0 beside one. */
  readonly #open = field();
  readonly #land: Land;

  constructor(land: Land, i: number, j: number) {
    this.#land = land;
    this.x0 = i * CHUNK - MARGIN * CELL;
    this.z0 = j * CHUNK - MARGIN * CELL;
  }

  #placeOf(k: number): readonly [x: number, z: number] {
    const a = k % WIDE;
    return [this.x0 + a * CELL, this.z0 + ((k - a) / WIDE) * CELL];
  }

  /** Visits every point that is rock so far. */
  #onRock(visit: (k: number, x: number, z: number) => void): void {
    for (let k = 0; k < this.rock.length; k++) {
      if ((this.rock[k] as number) > 0) visit(k, ...this.#placeOf(k));
    }
  }

  /** How high a point lies between foot and lip, in meters and as a share. */
  #wallAt(k: number): { readonly up: number; readonly high: number } {
    const foot = this.foot[k] as number;
    const up = (this.h[k] as number) - foot;
    return { up, high: up / Math.max(1, (this.lip[k] as number) - foot) };
  }

  /** Reads the ground, and says whether there is any rock. */
  readRock(): boolean {
    const { rock, h } = this;
    const land = this.#land;
    let isAny = false;
    for (let k = 0; k < rock.length; k++) {
      const [x, z] = this.#placeOf(k);
      h[k] = land.height(x, z);
      const share = land.face(x, z);
      if (share === 0) continue;
      // A way crosses rock on its own bed. Sand is as bare as a way, but where it climbs against a spur there is rock.
      // Hushed ground around buildings and yard fixtures stays turf on gentle slopes, while very steep scarps (> 1.1) expose rock.
      const slope =
        Math.hypot(
          land.height(x + 1, z) - land.height(x - 1, z),
          land.height(x, z + 1) - land.height(x, z - 1),
        ) / 2;
      const calm = Math.max(
        smooth(0.85, 0.35, land.calm(x, z)),
        smooth(1.1, 1.55, slope),
      );
      rock[k] =
        share *
        calm *
        smooth(1.3, 1, land.damp(x, z)) *
        Math.max(
          smooth(0.6, 0.2, land.worn(x, z)),
          smooth(0.4, 0.8, land.wild.beach(x, z)),
        );
      if ((rock[k] as number) > 0) isAny = true;
    }
    return isAny;
  }

  /** Leaves a steep place turf that is hardly rock anywhere about, or a scrap of stone would lie on the hill like a ribbon. Says whether any rock is left. */
  dropScraps(): boolean {
    const raw = this.rock.slice();
    const most = mostAbout(raw);
    let isAny = false;
    this.#onRock((k) => {
      const share = (raw[k] as number) * smooth(0.45, 0.8, most(k));
      this.rock[k] = share;
      if (share > 0) isAny = true;
    });
    return isAny;
  }

  #isNearRock(k: number): boolean {
    const a = k % WIDE;
    const b = (k - a) / WIDE;
    for (let d = -2; d <= 2; d++) {
      for (let c = -2; c <= 2; c++) {
        if (!isInside(a + c, b + d)) continue;
        if ((this.rock[(b + d) * WIDE + a + c] as number) > 0) return true;
      }
    }
    return false;
  }

  /** The height where the slope from a point ends, down the way it faces (1) or up (-1). */
  #endOf(k: number, side: 1 | -1): number {
    const [x, z] = this.#placeOf(k);
    const dx = (this.sin[k] as number) * side;
    const dz = (this.cos[k] as number) * side;
    let had = this.h[k] as number;
    for (let t = 0.75; t < 9; t += 0.75) {
      const y = this.#land.height(x + dx * t, z + dz * t);
      if (t > 1.6 && (had - y) * side < 0.4) break;
      had = y;
    }
    return had;
  }

  /** Finds the way each point faces, and its foot and lip. */
  face(): void {
    const { height } = this.#land;
    const e = 1.8;
    for (let k = 0; k < this.rock.length; k++) {
      const h = this.h[k] as number;
      this.foot[k] = h;
      this.lip[k] = h;
      if (!this.#isNearRock(k)) continue;
      // It faces as the hill does over a few strides, so small bends in the land do not crumple it.
      const [x, z] = this.#placeOf(k);
      const gx = (height(x - e, z) - height(x + e, z)) / (2 * e);
      const gz = (height(x, z - e) - height(x, z + e)) / (2 * e);
      const l = Math.hypot(gx, gz) || 1;
      this.sin[k] = gx / l;
      this.cos[k] = gz / l;
      this.foot[k] = this.#endOf(k, 1);
      this.lip[k] = this.#endOf(k, -1);
    }
    this.#evened(this.lip, 1);
    this.#evened(this.foot, -1);
  }

  /** The highest that the rock beside a point asks of it, or the lowest. */
  #besideOf(k: number, had: Float32Array, own: number, sign: 1 | -1): number {
    let best = own;
    for (const q of [k - 1, k + 1, k - WIDE, k + WIDE]) {
      if ((this.rock[q] as number) <= 0) continue;
      const near = (had[q] as number) - 0.5 * sign;
      if ((near - best) * sign > 0) best = near;
    }
    return best;
  }

  /** A search that stopped short on a ledge would take that ledge for the lip, and turf would run down the face there in a strip. So each point is as high, or as low, as its neighbors but for half a meter. */
  #evened(of: Float32Array, sign: 1 | -1): void {
    for (let t = 0; t < 2; t++) {
      const had = of.slice();
      for (let b = 1; b < WIDE - 1; b++) {
        for (let a = 1; a < WIDE - 1; a++) {
          const k = b * WIDE + a;
          if ((this.rock[k] as number) <= 0) continue;
          of[k] = this.#besideOf(k, had, of[k] as number, sign);
        }
      }
    }
  }

  /** Inland a crag has a top of its own, somewhere up the hillside. It is that crag's lip, with turf lying on it and hanging over it. */
  cutCrags(): void {
    const { rock, foot, lip, h, crag } = this;
    this.#onRock((k, x, z) => {
      const reach = this.#land.wild.crag(x, z);
      crag[k] = reach;
      if (reach >= CRAG) return;
      const low = foot[k] as number;
      const wall = Math.max(1, (lip[k] as number) - low);
      const y = h[k] as number;
      const ragged = 0.2 * (noise(x / 2.4 + y / 1.9, z / 2.4) - 0.5);
      rock[k] =
        (rock[k] as number) *
        (smooth(-0.02, 0.1, reach - (y - low) / wall + ragged) *
          smooth(0.08, 0.2, reach));
      lip[k] = Math.min(lip[k] as number, low + clamp(reach, 0.15, 1) * wall);
    });
  }

  /** Turf comes down into a gully from above, so the rock on either side of it stands on a broad foot and narrows as it climbs, and its sides run in and out. */
  openGullies(): void {
    const { wild } = this.#land;
    const { rock, sin, cos, h } = this;
    this.#onRock((k, x, z) => {
      const { up, high } = this.#wallAt(k);
      const y = h[k] as number;
      const c = cos[k] as number;
      const s = sin[k] as number;
      const along = (x * c - z * s) / 11;
      const aside =
        8 * (noise(up / 3.4 + 17, along) - 0.5) +
        3 * (noise(up / 1.2, along * 3 + 7) - 0.5);
      const gap = Math.max(
        0.6 * wild.gap(x, z),
        wild.gap(x + c * aside, z - s * aside),
      );
      if (gap <= 0.02) return;
      const open = Math.max(
        0.01,
        gap +
          0.5 * (noise(x / 4.6 + 13, z / 4.6 + y / 3.1) - 0.5) +
          0.22 * (noise(x / 1.5, z / 1.5 + y / 1.2) - 0.5) +
          0.34 * (clamp(high) - 0.5),
      );
      this.#open[k] = open;
      rock[k] = (rock[k] as number) * smooth(0.7, 0.38, Math.fround(open));
    });
  }

  /** How much of the wall about a point is rock, among what was `had`. */
  #wholeAbout(k: number, had: Float32Array): number {
    const a = k % WIDE;
    const b = (k - a) / WIDE;
    const c = this.cos[k] as number;
    const s = this.sin[k] as number;
    let on = 0;
    let all = 0;
    for (const up of [-1.5, 0, 1.5]) {
      for (let t = -6; t <= 6; t++) {
        const p = Math.round(a + c * t + s * up);
        const q = Math.round(b - s * t + c * up);
        if (!isInside(p, q)) continue;
        const near = q * WIDE + p;
        if ((this.lip[near] as number) - (this.foot[near] as number) < 2) {
          continue;
        }
        all++;
        if ((had[near] as number) > 0.4) on++;
      }
    }
    return on / Math.max(1, all);
  }

  /** A scrap that the turf has left alone on the slope goes too, for rock only shows where a good stretch of the wall is rock. What the first pass leaves of a scrap falls to the second. */
  keepStretches(): void {
    const { rock, crag, lip, foot } = this;
    for (let pass = 0; pass < 2; pass++) {
      const had = rock.slice();
      this.#onRock((k, x, z) => {
        const isCrag = (crag[k] as number) < CRAG;
        const isCut = isCrag || (this.#open[k] as number) > 0;
        const height = (lip[k] as number) - (foot[k] as number);
        if (!isCut && this.#land.wild.gap(x, z) <= 0) {
          // Suppress narrow isolated rock plugs on smooth interior hill knobs while keeping broad valley scarps.
          if (height >= 8.5) return;
          const whole = this.#wholeAbout(k, had);
          rock[k] = (rock[k] as number) * smooth(0.24, 0.44, whole);
          return;
        }
        const whole = this.#wholeAbout(k, had);
        rock[k] =
          (rock[k] as number) *
          (isCrag ? smooth(0.2, 0.36, whole) : smooth(0.46, 0.62, whole));
      });
    }
  }

  /** Turf comes over the rock beside a gully, but not at the foot of the rock. */
  layTurf(): void {
    this.#onRock((k) => {
      const open = this.#open[k] as number;
      if (open === 0) return;
      this.turf[k] =
        smooth(0.1, 0.48, open) * smooth(0.12, 0.3, this.#wallAt(k).high);
    });
  }

  /** The rock goes on down to the ground at its foot, even where a way or a brook runs close by. */
  runDown(): void {
    const { rock, sin, cos, foot, lip, h } = this;
    const own = rock.slice();
    for (let k = 0; k < rock.length; k++) {
      const y = h[k] as number;
      if ((lip[k] as number) - y < 2 || y - (foot[k] as number) > 0.8) {
        continue;
      }
      const a = k % WIDE;
      const p = a - Math.round((sin[k] as number) * 1.3);
      const q = (k - a) / WIDE - Math.round((cos[k] as number) * 1.3);
      if (!isInside(p, q)) continue;
      rock[k] = Math.max(
        rock[k] as number,
        0.9 * (own[q * WIDE + p] as number),
      );
    }
  }
}

/** The rock of the square (i, j), if it has any. */
export function wallOf(land: Land, i: number, j: number): Wall | undefined {
  if (steepestIn(land, i, j) < 1.5) return undefined;
  const wall = new Reading(land, i, j);
  if (!wall.readRock() || !wall.dropScraps()) return undefined;
  wall.face();
  wall.cutCrags();
  wall.openGullies();
  wall.keepStretches();
  wall.layTurf();
  wall.runDown();
  return wall;
}

/** Reads a field between the points of a wall, at `a` and `b` cells from its first. */
export function between(of: Float32Array, a: number, b: number): number {
  const p = Math.min(WIDE - 2, Math.floor(a));
  const q = Math.min(WIDE - 2, Math.floor(b));
  const k = q * WIDE + p;
  return lerp(
    lerp(of[k] as number, of[k + 1] as number, a - p),
    lerp(of[k + WIDE] as number, of[k + WIDE + 1] as number, a - p),
    b - q,
  );
}
