// What the ways between places do to the ground at any point: how bare they have worn
// it, where a foot comes down, and what is left to plants. A way is a line worn into
// the land. It climbs by steps wherever it is steep.

import { clamp, fbm, lerp, noise, smooth } from "@gaia/numbers";
import { drawerAt, lastKept } from "@gaia/plan";
import type { Near } from "../../relief/stones.ts";
import type { Field } from "../field.ts";
import { type Crossing, BESIDE, STEP, type Tracks } from "./tracks.ts";
import type { Walk } from "./walk.ts";

/** The height of one step, in meters. */
export const RISE = 0.15;
/** How far the turf swells up to the ends of a step, in meters. */
export const BANK = 0.42;
/** How far a deck runs onto dry earth past the water, in meters. */
export const ASHORE = 0.95;
/** How far the worn strip lies above the land at each detail, so that a coarser mesh of earth never rises through it. The first two are alike, or a dark line would show where they meet. */
export const LIFT = [0.04, 0.04, 0.09] as const;
/** Meters between the points of the land's own mesh at each detail. A strip laid on the land must lie over that mesh and not over the smooth land. */
const MESH = [0.75, 0.75, 1.5] as const;

/** One step of a flight: its riser and the end of its tread in meters along the way, and the height of its tread. */
interface Tread {
  readonly from: number;
  readonly to: number;
  readonly top: number;
}

/** Where a point lies against its nearest way: meters off the middle, to the right when positive, and meters along it. */
export interface On {
  readonly walk: Walk;
  readonly off: number;
  readonly s: number;
}

/** Half the width of a deck. */
export const broadOf = (c: Crossing): number =>
  clamp(c.halfWay * 0.92, 0.6, 1.5);

/** Where a point lies against a crossing, in meters along the way and across it. */
function against(
  c: Crossing,
  x: number,
  z: number,
): readonly [along: number, across: number] {
  const dx = x - c.x;
  const dz = z - c.z;
  const s = Math.sin(c.turn);
  const k = Math.cos(c.turn);
  return [dx * s + dz * k, dx * k - dz * s];
}

/** Whether a point is on the deck of a crossing. */
function isOnDeck(c: Crossing, x: number, z: number): boolean {
  const [u, v] = against(c, x, z);
  return Math.abs(u) <= c.half + ASHORE && Math.abs(v) <= broadOf(c);
}

/** The top of a deck over a point: from bank to bank, clear of the water, with a small camber. */
export function deckOf(
  c: Crossing,
  height: (x: number, z: number) => number,
): (x: number, z: number) => number {
  const reach = c.half + ASHORE;
  const end = (e: number): number =>
    Math.max(
      height(
        c.x + Math.sin(c.turn) * e * reach,
        c.z + Math.cos(c.turn) * e * reach,
      ) + 0.05,
      c.level + 0.16,
    );
  const a = end(-1);
  const b = end(1);
  return (x, z) => {
    const u = clamp(against(c, x, z)[0] / reach, -1, 1);
    const camber = (0.05 + 0.05 * c.half) * Math.cos(u * 1.5708);
    return lerp(a, b, (u + 1) / 2) + camber;
  };
}

export class Ways {
  readonly field: Field;
  readonly walks: readonly Walk[];
  readonly crossings: readonly Crossing[];
  readonly #tracks: Tracks;
  /** Whether each end of a way stands open in the grass, or runs into another way or a yard. */
  readonly #open = new Map<Walk, readonly [boolean, boolean]>();
  /** The nearest way, measured from each way's own rim, so a cart road wins over the footpath that joins it. */
  readonly on: (x: number, z: number) => On | undefined;

  constructor(field: Field, tracks: Tracks, walks: readonly Walk[]) {
    this.field = field;
    this.walks = walks;
    this.crossings = tracks.crossings;
    this.#tracks = tracks;
    // One blade asks the same question several times.
    this.on = lastKept((x, z) => this.#nearest(x, z));
  }

  #nearest(x: number, z: number): On | undefined {
    const { near, pieces } = this.#tracks;
    const drawer = drawerAt(near, x, z);
    const to = near.starts[drawer + 1] as number;
    let best: On | undefined;
    let least = BESIDE;
    for (let k = near.starts[drawer] as number; k < to; k++) {
      const piece = near.things[k] as number;
      const walk = this.walks[pieces.way[piece] as number] as Walk;
      const i = pieces.end[piece] as number;
      const ax = walk.x[i - 1] as number;
      const az = walk.z[i - 1] as number;
      const ex = (walk.x[i] as number) - ax;
      const ez = (walk.z[i] as number) - az;
      const t = clamp(
        ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1),
      );
      const px = x - ax - ex * t;
      const pz = z - az - ez * t;
      const d = Math.hypot(px, pz);
      if (d - walk.half >= least) continue;
      least = d - walk.half;
      const side = Math.sign(pz * ex - px * ez) || 1;
      best = { walk, off: side * d, s: (i - 1 + t) * STEP };
    }
    return best;
  }

  /** The first crossing near a point that passes, if any does. */
  #crossingAt(
    x: number,
    z: number,
    passes: (c: Crossing) => boolean,
  ): Crossing | undefined {
    const { fords } = this.#tracks;
    const drawer = drawerAt(fords, x, z);
    const to = fords.starts[drawer + 1] as number;
    for (let k = fords.starts[drawer] as number; k < to; k++) {
      const c = this.crossings[fords.things[k] as number] as Crossing;
      if (passes(c)) return c;
    }
    return undefined;
  }

  /** The deck or the stones a point lies on, if any. */
  deckAt(x: number, z: number): Crossing | undefined {
    return this.#crossingAt(x, z, (c) => isOnDeck(c, x, z));
  }

  /** Whether a crossing takes a way over water there. */
  isWet(x: number, z: number): boolean {
    const passes = (c: Crossing): boolean => {
      const [u, v] = against(c, x, z);
      return Math.abs(u) < c.half - 0.15 && Math.abs(v) < c.halfWay * 2.5;
    };
    return this.#crossingAt(x, z, passes) !== undefined;
  }

  /** Whether an end of a way stands open in the grass. One that meets another way or a door does not. */
  #isFree(walk: Walk, i: number): boolean {
    const x = walk.x[i] as number;
    const z = walk.z[i] as number;
    if (this.field.ground.lie(x, z).worn > 0.15) return false;
    const isBy = (c: Crossing): boolean =>
      Math.hypot(c.x - x, c.z - z) < c.half + 2;
    if (this.crossings.some(isBy)) return false;
    const { near, pieces } = this.#tracks;
    const drawer = drawerAt(near, x, z);
    const about = near.things.subarray(
      near.starts[drawer],
      near.starts[drawer + 1],
    );
    return !about.some((piece) => {
      const other = this.walks[pieces.way[piece] as number] as Walk;
      const k = pieces.end[piece] as number;
      const off = Math.hypot(
        (other.x[k] as number) - x,
        (other.z[k] as number) - z,
      );
      return other !== walk && off < other.half + 0.9;
    });
  }

  #ends(walk: Walk): readonly [boolean, boolean] {
    const had = this.#open.get(walk);
    if (had !== undefined) return had;
    const ends = [
      this.#isFree(walk, 0),
      this.#isFree(walk, walk.count - 1),
    ] as const;
    this.#open.set(walk, ends);
    return ends;
  }

  /** 0 at an open end of a way, which thins out over its last strides, to 1 where it has its whole width. */
  whole({ walk, s }: Pick<On, "walk" | "s">): number {
    const [first, last] = this.#ends(walk);
    return Math.min(
      first ? smooth(-0.5, 7, s) : 1,
      last ? smooth(-0.5, 7, walk.length - s) : 1,
    );
  }

  /** Over 0 where the way climbs by steps. */
  steep(walk: Walk, s: number): number {
    const slope = smooth(0.17, 0.24, Math.abs(walk.slope(s)));
    if (slope === 0 || this.crossings.length === 0) return slope;
    const { x, z } = walk.at(s);
    const isBy = (c: Crossing): boolean =>
      Math.hypot(x - c.x, z - c.z) < c.half + 1.4;
    return this.crossings.some(isBy) ? 0 : slope;
  }

  /** The step a point of a way stands on. A riser stands wherever the climb passes one more step's height, and its tread runs level to the next. */
  tread(walk: Walk, s: number): Tread | undefined {
    if (this.steep(walk, s) <= 0) return undefined;
    const base = Math.floor(walk.heightAt(s) / RISE) * RISE;
    const up = Math.sign(walk.slope(s)) || 1;
    const from = passing(walk, s, -up, base, false);
    if (from === undefined || this.steep(walk, from) < 0.5) return undefined;
    const { x, z } = walk.at(from);
    if (this.isWet(x, z)) return undefined;
    const to = passing(walk, s, up, base + RISE, true) ?? from + up * 1.2;
    return { from, to, top: base + RISE };
  }

  /** How bare feet have worn a point, 0 to 1. The edge is one slow curve, and where nobody cares grass comes back over it. */
  wear(x: number, z: number): number {
    const on = this.on(x, z);
    if (on === undefined || this.isWet(x, z)) return 0;
    const { walk, off, s } = on;
    const { half } = walk;
    const steps = this.steep(walk, s);
    const out = Math.abs(off);
    if (walk.isStepping) {
      return 0.5 * steps * (1 - smooth(half * 0.7, half * 1.1, out));
    }
    const laid = this.village(x, z);
    const calm = (1 - 0.75 * steps) * (1 - 0.7 * laid);
    const whole = this.whole(on);
    const wander = noise(s / 3.7 + (off > 0 ? 40 : 0), walk.id * 3.7) - 0.5;
    const ragged = noise(x * 3.1 + 7, z * 3.1) - 0.5;
    const d = out + calm * (0.42 * wander + 0.09 * ragged);
    const crown = this.#crown(on, laid, steps, ragged);
    const rim = half * 0.9 * lerp(0.12, 1, whole);
    return (
      (1 - smooth(rim - 0.14, rim + 0.2, d + this.#lost(walk, x, z))) *
      (1 - crown) *
      smooth(0, 0.45, whole)
    );
  }

  /** How much grass stands between two ruts. It runs on for many strides and narrows to a point where it ends. */
  #crown(
    { walk, off, s }: On,
    laid: number,
    steps: number,
    ragged: number,
  ): number {
    if (walk.half <= 0.8) return 0;
    const run =
      0.8 * noise(s / 11 + 9, walk.id) + 0.2 * noise(s / 1.7, walk.id + 5);
    const full = 0.36 * smooth(0.3, 0.55, run) * (1 - laid) * (1 - steps);
    if (full <= 0.05) return 0;
    return 0.95 * smooth(full, full * 0.45, Math.abs(off) + 0.12 * ragged);
  }

  /** How far grass has come back over a way that is not walked, in meters. */
  #lost({ half }: Walk, x: number, z: number): number {
    return (
      half *
      0.62 *
      smooth(0.5, 0, this.field.one("quality", x, z)) *
      smooth(0.36, 0.62, fbm(x / 2.6 + 9, z / 2.6 + 3, 2))
    );
  }

  /** How far a place is a village, whose ways are cobbled, with an edge that wanders. */
  village(x: number, z: number): number {
    const ragged = 0.5 * (fbm(x / 2.2, z / 2.2 + 40, 2) - 0.5);
    return smooth(0.35, 0.65, this.field.one("village", x, z) + ragged);
  }

  /** Over 0 where a way leaves no room for plants: its worn earth, and the deck or stones of a crossing. */
  taken(x: number, z: number): number {
    const covers = (c: Crossing): boolean => {
      const [u, v] = against(c, x, z);
      const wide = Math.max(c.halfWay, broadOf(c)) + 0.12;
      return Math.abs(u) < c.half + ASHORE && Math.abs(v) < wide;
    };
    return this.#crossingAt(x, z, covers) === undefined ? this.wear(x, z) : 1;
  }

  /** 1 just beside a way, where nobody mows and nobody treads, fading out over two strides. */
  verge(x: number, z: number): number {
    const on = this.on(x, z);
    if (on === undefined || on.walk.isStepping) return 0;
    const d = Math.abs(on.off) - on.walk.half;
    return smooth(-0.1, 0.25, d) * smooth(1.55, 0.6, d);
  }

  /** Where a foot comes down: level behind each step, with the bank swelling up to it at both ends, and the land itself elsewhere. */
  foot(x: number, z: number): number {
    const { height } = this.field.ground;
    const deck = this.#crossingAt(
      x,
      z,
      (c) => c.by === "planks" && isOnDeck(c, x, z),
    );
    if (deck !== undefined) return deckOf(deck, height)(x, z);
    const h = height(x, z);
    const on = this.on(x, z);
    if (on === undefined) return h;
    const { half } = on.walk;
    const out = Math.abs(on.off);
    if (out > half + BANK) return h;
    const step = this.tread(on.walk, on.s);
    if (step === undefined) return h;
    return lerp(
      Math.max(h, step.top - 0.02),
      h,
      smooth(half, half + BANK, out),
    );
  }

  /** Where the drawn earth lies: on the triangles of the land's mesh or on the land itself, whichever is higher. */
  drawn(x: number, z: number, detail: Near): number {
    const { height, rough } = this.field.ground;
    const h = detail === 2 ? rough : height;
    const m = MESH[detail];
    const i = Math.floor(x / m);
    const j = Math.floor(z / m);
    const f = x / m - i;
    const g = z / m - j;
    const b = h((i + 1) * m, j * m);
    const c = h(i * m, (j + 1) * m);
    const flat =
      f + g <= 1
        ? h(i * m, j * m) * (1 - f - g) + b * f + c * g
        : h((i + 1) * m, (j + 1) * m) * (f + g - 1) + c * (1 - f) + b * (1 - g);
    return Math.max(flat, height(x, z));
  }
}

/** Meters along a way to where it passes a height, from `s` on in the direction `way`: rising to it, or falling. */
function passing(
  walk: Walk,
  s: number,
  way: number,
  height: number,
  isRising: boolean,
): number | undefined {
  let was = s;
  let y = walk.heightAt(s);
  for (let d = 0.1; d <= 1.5; d += 0.1) {
    const at = s + way * d;
    if (at < 0 || at > walk.length) return undefined;
    const h = walk.heightAt(at);
    if (isRising ? h >= height : h <= height) {
      const share = Math.abs(h - y) < 1e-6 ? 0 : clamp((height - y) / (h - y));
      return lerp(was, at, share);
    }
    was = at;
    y = h;
  }
  return undefined;
}
