// The ground of one square as it is drawn, every bank laid back until turf can hold
// on it. A step in the ground becomes a slope with half of it cut and half of it
// filled, and what is firm keeps its height. Only a true cliff stays steep, and what
// is one is decided here: everything that lays rock or keeps off it is given this
// answer.

import { clamp, lerp, smooth } from "@gaia/numbers";
import { TURF } from "./floors.ts";

/** Meters across a square of ground. */
export const CHUNK = 48;

/** Meters about a square that are read with it: farther than any bank spreads. Two squares agree along their border, save here and there on the skyline or where a wall is longer than this. */
const MARGIN = 18;
/** Meters that a bank can spread from a steep place. */
const SPREADS = 8;
/** The shortest piece of cliff that is a wall, in meters, where only what was cliff before its holes were closed counts. */
const WALL = 7;
/** Meters across the holes in a wall that are closed. */
const HOLES = 1.5;

/** The land before its banks are laid back. */
export interface Rough {
  height(x: number, z: number): number;
  /** Whether a bank may not move a place: water, falls, floors and ways. */
  isFirm(x: number, z: number): boolean;
  /** The least height a bank keeps beside water, so no sheet lies out over the grass. */
  readonly brim: (x: number, z: number) => number;
}

/** A grid with one row more than the square on every side. */
export interface Laid {
  readonly height: Float32Array;
  /** How much of the ground is a cliff, 0 to 1. Absent where none is. */
  readonly cliff?: Float32Array;
}

/** The grid that a square is worked out on: itself and what lies about it. */
interface Bench {
  readonly wide: number;
  readonly cell: number;
  /** The place of its first point. */
  readonly x0: number;
  readonly z0: number;
}

const placeOf = (
  { wide, cell, x0, z0 }: Bench,
  k: number,
): readonly [x: number, z: number] => {
  const a = k % wide;
  return [x0 + a * cell, z0 + ((k - a) / wide) * cell];
};

/** Runs over every point that has neighbors on all sides. */
function eachInside(wide: number, visit: (k: number) => void): void {
  for (let b = 1; b < wide - 1; b++) {
    for (let a = 1; a < wide - 1; a++) visit(b * wide + a);
  }
}

/** The points within `reach` of one that is marked, along rows and then along columns. */
function about(marked: Uint8Array, wide: number, reach: number): Uint8Array {
  let from = marked;
  for (const [along, across] of [
    [1, wide],
    [wide, 1],
  ] as const) {
    const out = new Uint8Array(wide * wide);
    for (let line = 0; line < wide; line++) {
      let until = -1;
      for (let i = -reach; i < wide; i++) {
        const ahead = i + reach;
        if (ahead < wide && from[line * across + ahead * along] === 1) {
          until = ahead + reach;
        }
        if (i >= 0 && i <= until) out[line * across + i * along] = 1;
      }
    }
    from = out;
  }
  return from;
}

/** How steep the ground stands at a point, over two cells each way. */
const climbAt = (h: Float32Array, k: number, wide: number): number =>
  Math.hypot(
    (h[k + 1] as number) - (h[k - 1] as number),
    (h[k + wide] as number) - (h[k - wide] as number),
  );

/** Reads the ground between the points of the bench. */
function heightIn(
  { wide, cell, x0, z0 }: Bench,
  h: Float32Array,
  x: number,
  z: number,
): number {
  const u = clamp((x - x0) / cell, 0, wide - 1.001);
  const v = clamp((z - z0) / cell, 0, wide - 1.001);
  const p = Math.floor(u);
  const q = Math.floor(v);
  const k = q * wide + p;
  return lerp(
    lerp(h[k] as number, h[k + 1] as number, u - p),
    lerp(h[k + wide] as number, h[k + wide + 1] as number, u - p),
    v - q,
  );
}

/** How much a steep place is a cliff, 0 to 1, and not only a bank: whether the land climbs some five meters within six. Rock stands only where it is: a low wall in a meadow looks built. */
function cliffAt(bench: Bench, h: Float32Array, k: number): number {
  const at = (x: number, z: number): number => heightIn(bench, h, x, z);
  const [x, z] = placeOf(bench, k);
  /** The way up at a place, and how much of a cliff it climbs. */
  const climb = (
    px: number,
    pz: number,
  ): readonly [share: number, dx: number, dz: number] => {
    const a = at(px + 0.75, pz) - at(px - 0.75, pz);
    const b = at(px, pz + 0.75) - at(px, pz - 0.75);
    const l = Math.hypot(a, b) || 1;
    const dx = a / l;
    const dz = b / l;
    const rise = at(px + dx * 3, pz + dz * 3) - at(px - dx * 3, pz - dz * 3);
    return [smooth(4.7, 5.6, rise), dx, dz];
  };
  const [share, dx, dz] = climb(x, z);
  if (share === 0) return 0;
  // A wall goes on to both sides. A few steep meters alone are a bank, or a lone slab would stand there.
  const beside =
    (climb(x - dz * 4, z + dx * 4)[0] + climb(x + dz * 4, z - dx * 4)[0]) / 2;
  return share * smooth(0.2, 0.7, beside + 0.2 * share);
}

/** The highest ground that could lie at each point if no slope from any point of `from` were steeper than `steps` allow, or with `sign` -1 the lowest. */
function spread(
  from: Float32Array,
  steps: Float32Array,
  wide: number,
  sign: 1 | -1,
): Float32Array {
  const m = sign === 1 ? from.slice() : from.map((h) => -h);
  const reach = (k: number, side: 1 | -1): void => {
    const step = steps[k] as number;
    const slant = step * Math.SQRT2;
    const row = side * wide;
    let h = m[k] as number;
    const beside = (m[k + side] as number) + step;
    if (beside < h) h = beside;
    const over = (m[k + row] as number) + step;
    if (over < h) h = over;
    const near = (m[k + row + side] as number) + slant;
    if (near < h) h = near;
    const far = (m[k + row - side] as number) + slant;
    if (far < h) h = far;
    m[k] = h;
  };
  for (let b = 1; b < wide; b++) {
    for (let a = 1; a < wide - 1; a++) reach(b * wide + a, -1);
  }
  for (let b = wide - 2; b >= 0; b--) {
    for (let a = wide - 2; a > 0; a--) reach(b * wide + a, 1);
  }
  return sign === 1 ? m : m.map((h) => -h);
}

/** Replaces every point by the most within `reach`, along rows and then along columns, or with `sign` -1 by the least. */
function grown(
  v: Float32Array,
  wide: number,
  reach: number,
  sign: 1 | -1,
): Float32Array {
  const out = v.slice();
  for (const by of [1, wide]) {
    const had = out.slice();
    for (let k = reach * wide; k < wide * (wide - reach); k++) {
      let best = out[k] as number;
      for (let d = -reach; d <= reach; d++) {
        const near = had[k + d * by] as number;
        if ((near - best) * sign > 0) best = near;
      }
      out[k] = best;
    }
  }
  return out;
}

/** The points that hang together with one, all with more than nothing in them. */
function pieceAt(
  first: number,
  cliff: Float32Array,
  seen: Uint8Array,
  wide: number,
): number[] {
  const piece = [first];
  seen[first] = 1;
  for (const p of piece) {
    const a = p % wide;
    const b = (p - a) / wide;
    if (a === 0 || b === 0 || a === wide - 1 || b === wide - 1) continue;
    for (const q of [p - 1, p + 1, p - wide, p + wide]) {
      if (seen[q] === 1 || (cliff[q] as number) <= 0) continue;
      seen[q] = 1;
      piece.push(q);
    }
  }
  return piece;
}

/** Whether a piece of cliff is long and whole enough for a wall. What leaves the bench is longer than one wherever it comes into the square. */
function isWall(
  piece: readonly number[],
  torn: Float32Array,
  { wide, cell }: Bench,
): boolean {
  let [a0, a1, b0, b1, whole] = [wide, 0, wide, 0, 0];
  for (const p of piece) {
    const a = p % wide;
    const b = (p - a) / wide;
    a0 = Math.min(a0, a);
    a1 = Math.max(a1, a);
    b0 = Math.min(b0, b);
    b1 = Math.max(b1, b);
    if ((torn[p] as number) > 0.5) whole++;
  }
  if (a0 <= 2 || b0 <= 2 || a1 >= wide - 3 || b1 >= wide - 3) return true;
  return (Math.hypot(a1 - a0, b1 - b0) * cell * whole) / piece.length >= WALL;
}

/** One square on its bench. */
class Laying {
  readonly #bench: Bench;
  readonly #raw: Float32Array;
  /** The points that no bank moves. */
  readonly #fixed: Uint8Array;
  /** How much higher the ground may lie from each point to the next. Turf holds only so much, and over a true cliff the land may step. */
  readonly #steps: Float32Array;
  readonly #turf: number;
  height: Float32Array;
  cliff: Float32Array;

  constructor(bench: Bench, raw: Float32Array, fixed: Uint8Array) {
    this.#bench = bench;
    this.#raw = raw;
    this.#fixed = fixed;
    this.#turf = TURF * bench.cell;
    this.#steps = new Float32Array(raw.length);
    this.height = raw;
    this.cliff = new Float32Array(raw.length).fill(1);
  }

  /** Lets the ground step at a point that is `share` of a cliff, and beside it. */
  #loosen(k: number, share: number): void {
    const { wide } = this.#bench;
    for (const q of [k, k - 1, k + 1, k - wide, k + wide]) {
      this.#steps[q] = Math.max(
        this.#steps[q] as number,
        this.#turf * (1 + 14 * share),
      );
    }
  }

  /** Finds the cliffs in the ground as it lies now, among those there were before. */
  findCliffs(): { readonly isAny: boolean; readonly areFewer: boolean } {
    const { cliff, height } = this;
    const { wide } = this.#bench;
    let isAny = false;
    let areFewer = false;
    this.#steps.fill(this.#turf);
    eachInside(wide, (k) => {
      const was = cliff[k] as number;
      if (was === 0) return;
      const now =
        climbAt(height, k, wide) < 2 * this.#turf
          ? 0
          : Math.min(was, smooth(0.6, 0.9, cliffAt(this.#bench, height, k)));
      if (now < was - 0.3) areFewer = true;
      cliff[k] = now;
      if (now === 0) return;
      isAny = true;
      this.#loosen(k, now);
    });
    return { isAny, areFewer };
  }

  /** Lays every bank back as steep as it may stand: halfway between the ground that filling and that cutting would give, and never over or under what a fixed point allows. */
  lay(): void {
    const { wide } = this.#bench;
    const [raw, fixed, steps] = [this.#raw, this.#fixed, this.#steps];
    const only = (none: number): Float32Array =>
      raw.map((v, k) => (fixed[k] === 1 ? v : none));
    const up = spread(raw, steps, wide, 1);
    const down = spread(raw, steps, wide, -1);
    const most = spread(only(1e6), steps, wide, 1);
    const least = spread(only(-1e6), steps, wide, -1);
    this.height = raw.map((v, k) => {
      if (fixed[k] === 1) return v;
      const hi = most[k] as number;
      const lo = least[k] as number;
      const middle = ((up[k] as number) + (down[k] as number)) / 2;
      return hi < lo ? (hi + lo) / 2 : clamp(middle, lo, hi);
    });
  }

  /** Settles what is a cliff and lays the banks about it. At its ends a bank comes round it from both sides, and less of it is a cliff then, so it is looked at again. */
  standCliffs(): void {
    for (let t = 0; t < 3; t++) {
      const { isAny, areFewer } = this.findCliffs();
      if (!isAny || !areFewer) break;
      this.lay();
    }
    this.#closeWalls();
    this.lay();
    this.#joinBeside();
  }

  /** Where a wall runs down into easy ground its points answer this way and that, which would leave scraps of rock and teeth of turf. So holes in it close, and what is too short, or was mostly holes, is a bank. */
  #closeWalls(): void {
    const bench = this.#bench;
    const { wide } = bench;
    const reach = Math.round(HOLES / bench.cell);
    const torn = this.cliff;
    const cliff = grown(grown(torn, wide, reach, 1), wide, reach, -1);
    const seen = new Uint8Array(cliff.length);
    for (let k = 0; k < cliff.length; k++) {
      if (seen[k] === 1 || (cliff[k] as number) <= 0) continue;
      const piece = pieceAt(k, cliff, seen, wide);
      if (!isWall(piece, torn, bench)) for (const p of piece) cliff[p] = 0;
    }
    this.cliff = cliff;
    // The ground stands steep only where the rock will cover it.
    this.#steps.fill(this.#turf);
    eachInside(wide, (k) => {
      const share = smooth(0, 0.5, cliff[k] as number);
      if (share > 0) this.#loosen(k, share);
    });
  }

  /** Right beside a wall the ground that came out of this may be part of it too: what is a cliff by itself, and what stands steeper than turf can. */
  #joinBeside(): void {
    const { cliff, height } = this;
    const { wide, cell } = this.#bench;
    const beside = grown(cliff, wide, Math.round(HOLES / cell), 1);
    eachInside(wide, (k) => {
      const own = cliff[k] as number;
      const near = beside[k] as number;
      if (near <= own) return;
      const steep = smooth(0.8, 1.05, climbAt(height, k, wide) / (2 * cell));
      const as = Math.max(cliffAt(this.#bench, height, k), steep);
      cliff[k] = Math.max(own, Math.min(near, as));
    });
  }

  /** Wears round the bends at the top and the foot of every bank that was moved, and keeps it over the water beside it. */
  wear(brim: Rough["brim"]): void {
    const { height: h } = this;
    const [raw, fixed, bench] = [this.#raw, this.#fixed, this.#bench];
    const { wide } = bench;
    const soft = h.slice();
    eachInside(wide, (k) => {
      if (fixed[k] === 1) return;
      const own = h[k] as number;
      const moved = Math.abs(own - (raw[k] as number));
      if (moved < 0.01) return;
      const at = (d: number): number => h[k + d] as number;
      const mean =
        (4 * own +
          2 * (at(-1) + at(1) + at(-wide) + at(wide)) +
          at(-wide - 1) +
          at(-wide + 1) +
          at(wide - 1) +
          at(wide + 1)) /
        16;
      soft[k] = lerp(own, mean, smooth(0.01, 0.15, moved));
    });
    for (let k = 0; k < soft.length; k++) {
      if (fixed[k] === 1) continue;
      const least = Math.min(raw[k] as number, brim(...placeOf(bench, k)));
      soft[k] = Math.max(soft[k] as number, least);
    }
    this.height = soft;
  }
}

/** Marks every point from which the ground climbs or falls more than `turf` to the next one. */
function steepIn(raw: Float32Array, wide: number, turf: number): Uint8Array {
  const steep = new Uint8Array(raw.length);
  for (let b = 0; b < wide - 1; b++) {
    for (let a = 0; a < wide - 1; a++) {
      const k = b * wide + a;
      const h = raw[k] as number;
      const isSteep =
        Math.abs((raw[k + wide] as number) - h) > turf ||
        Math.abs((raw[k + 1] as number) - h) > turf;
      if (isSteep) steep[k] = 1;
    }
  }
  return steep;
}

/** The square that starts at (x0, z0), with a point every `cell` meters. */
export function laidBack(
  rough: Rough,
  x0: number,
  z0: number,
  cell: number,
): Laid {
  const margin = Math.round(MARGIN / cell);
  const n = Math.round(CHUNK / cell);
  const wide = n + 1 + 2 * margin;
  const corner = (v: number): number => v - margin * cell;
  const bench = { wide, cell, x0: corner(x0), z0: corner(z0) };
  /** The square itself, with one row more on every side. */
  const cut = (from: Float32Array): Float32Array => {
    const side = n + 3;
    const out = new Float32Array(side * side);
    for (let b = 0; b < side; b++) {
      const row = (b + margin - 1) * wide + margin - 1;
      out.set(from.subarray(row, row + side), b * side);
    }
    return out;
  };
  const raw = new Float32Array(wide * wide);
  for (let k = 0; k < raw.length; k++) {
    raw[k] = rough.height(...placeOf(bench, k));
  }
  const steep = steepIn(raw, wide, TURF * cell);
  if (!steep.includes(1)) return { height: cut(raw) };
  // Nothing farther from a steep place than a bank can spread will move.
  const moves = about(steep, wide, Math.round(SPREADS / cell));
  const fixed = moves.map((may, k) =>
    may === 0 || rough.isFirm(...placeOf(bench, k)) ? 1 : 0,
  );
  const laying = new Laying(bench, raw, fixed);
  const { isAny } = laying.findCliffs();
  laying.lay();
  if (isAny) laying.standCliffs();
  laying.wear(rough.brim);
  const height = cut(laying.height);
  if (!isAny) return { height };
  const cliff = cut(laying.cliff);
  return cliff.some((v) => v > 0) ? { height, cliff } : { height };
}
