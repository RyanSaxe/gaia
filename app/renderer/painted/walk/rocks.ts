// The drawn rock as a body meets it. Its stones stand out from the land, lean over
// level ground and hang over their own foot, so only the stones themselves tell where
// the rock is.

import { CHUNK } from "@gaia/land";
import { CELL, type Columns, SIDE, columnsFrom } from "./columns.ts";
import type { Stones } from "./stones.ts";
import { STEP } from "./ground.ts";

/** Stones with the box they lie in, seen from above. */
interface Kept extends Stones {
  readonly low: Flat;
  readonly high: Flat;
}
type Flat = readonly [x: number, z: number];

/** How far over the eye rock is still in a body's way. */
const BROW = 0.25;
/** How far round a body rock is felt, and how much of that round may be rock. Before a plain face this keeps the eye an arm's length off, 0.9 m, and as both change little by little, so does the way along it. */
const REACH = 1.8;
const SHARE = 0.08;
/** How far a body looks for room where it has none. */
const DEEP = 10;
/** For how many pictures a square that was asked for is kept, about half a minute. */
const KEPT = 1800;

/** The cells that may lie in that round. */
const WIDE = Math.ceil(REACH / CELL);
const AROUND: readonly Flat[] = Array.from(
  { length: (2 * WIDE + 1) ** 2 },
  (_, k): Flat => [
    Math.floor(k / (2 * WIDE + 1)) - WIDE,
    (k % (2 * WIDE + 1)) - WIDE,
  ],
).filter(([a, b]) => Math.hypot(a, b) <= WIDE + 0.5);

/** A square and those round it, the nearest first. */
const NEAR: readonly Flat[] = [
  [0, 0],
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
];

const keyOf = (i: number, j: number): string => `${i},${j}`;
const cellOf = (x: number): number => Math.floor(x / CELL);
const squareOf = (x: number): number => Math.floor(x / CHUNK);

/** What stands over one cell for a body there: whether rock is in its way, and the highest rock it can stand on. */
interface Over {
  readonly isRock: boolean;
  readonly top: number;
}
const OPEN: Over = { isRock: false, top: -Infinity };

/** A body from its feet to its eye. */
interface Upright {
  readonly feet: number;
  readonly eye: number;
}

function overCell(
  { first, heights, isTop }: Columns,
  k: number,
  { feet, eye }: Upright,
): Over {
  let top = -Infinity;
  for (let e = first[k] as number; e < (first[k + 1] as number); e++) {
    const height = heights[e] as number;
    if (height > feet + STEP) {
      // Whoever sees the upper side of a stone over their head is inside it.
      return { isRock: height < eye + BROW || isTop[e] === 1, top };
    }
    if (isTop[e] === 1) top = height;
  }
  return { isRock: false, top };
}

function kept(stones: Stones): Kept {
  const { corners } = stones;
  const [low, high] = [
    [Infinity, Infinity] as [number, number],
    [-Infinity, -Infinity] as [number, number],
  ];
  for (let k = 0; k < corners.length; k += 3) {
    for (const [axis, at] of [corners[k], corners[k + 2]].entries()) {
      low[axis] = Math.min(low[axis] as number, at as number);
      high[axis] = Math.max(high[axis] as number, at as number);
    }
  }
  return { ...stones, low, high };
}

const isBeside = ({ low, high }: Kept, i: number, j: number): boolean =>
  high[0] >= i * CHUNK &&
  high[1] >= j * CHUNK &&
  low[0] <= (i + 1) * CHUNK &&
  low[1] <= (j + 1) * CHUNK;

type Work = Generator<void, Columns | null>;

/** The columns of all squares. They are worked out where somebody comes, a slice for each picture, and at once where somebody is already. */
class Ground {
  readonly #stones = new Map<string, Kept>();
  readonly #columns = new Map<string, Columns | null>();
  readonly #begun = new Map<string, Work>();
  /** The square looked at last. Nearly every question is about the same one, and this answers it without a search. */
  #last:
    | { readonly i: number; readonly j: number; readonly of: Columns | null }
    | undefined;

  /** Takes the stones of a square, in place of what it had. They may reach a few meters over its border. */
  lay(i: number, j: number, stones: Stones | undefined): void {
    this.#last = undefined;
    if (stones) this.#stones.set(keyOf(i, j), kept(stones));
    else if (!this.#stones.delete(keyOf(i, j))) return;
    for (const [a, b] of NEAR) this.forget(keyOf(i + a, j + b));
  }

  stonesOf(i: number, j: number): Stones | undefined {
    return this.#stones.get(keyOf(i, j));
  }

  forget(key: string): void {
    this.#columns.delete(key);
    this.#begun.delete(key);
  }

  get known(): readonly string[] {
    return [...this.#columns.keys(), ...this.#begun.keys()];
  }

  has(i: number, j: number): boolean {
    return this.#columns.has(keyOf(i, j));
  }

  #work(i: number, j: number): Work {
    const key = keyOf(i, j);
    const begun = this.#begun.get(key);
    if (begun) return begun;
    const around = NEAR.flatMap(
      ([a, b]) => this.#stones.get(keyOf(i + a, j + b)) ?? [],
    ).filter((stones) => isBeside(stones, i, j));
    const work = columnsFrom(around, i, j);
    this.#begun.set(key, work);
    return work;
  }

  /** Goes on with a square for one slice. Undefined while it isn't ready. */
  slice(i: number, j: number): Columns | null | undefined {
    const key = keyOf(i, j);
    const had = this.#columns.get(key);
    if (had !== undefined) return had;
    const { done, value } = this.#work(i, j).next();
    if (done !== true) return undefined;
    this.#begun.delete(key);
    this.#columns.set(key, value);
    return value;
  }

  at(i: number, j: number): Columns | null {
    const last = this.#last;
    if (last?.i === i && last.j === j) return last.of;
    let of = this.slice(i, j);
    while (of === undefined) of = this.slice(i, j);
    this.#last = { i, j, of };
    return of;
  }
}

export class Rocks {
  readonly #ground = new Ground();
  /** Squares that somebody far off has asked for, and when. They are kept for a while, so that a way there isn't worked out again and again. */
  readonly #asked = new Map<string, number>();
  #pictures = 0;

  lay(i: number, j: number, stones: Stones | undefined): void {
    this.#ground.lay(i, j, stones);
  }

  /** Takes the stones of a square as others have them. */
  carry(i: number, j: number, others: Rocks): void {
    this.#ground.lay(i, j, others.#ground.stonesOf(i, j));
  }

  /** Goes on for a moment with making the squares about a place ready, and forgets those far behind. Called once a picture, it is always ahead of a runner. */
  prepare(x: number, z: number): void {
    this.#pictures++;
    const [i, j] = [squareOf(x), squareOf(z)];
    const next = NEAR.find(([a, b]) => !this.#ground.has(i + a, j + b));
    if (next) {
      this.#ground.slice(i + next[0], j + next[1]);
      return;
    }
    for (const key of this.#ground.known) {
      const [p = 0, q = 0] = key.split(",").map(Number);
      const far = Math.max(Math.abs(p - i), Math.abs(q - j));
      const since = this.#pictures - (this.#asked.get(key) ?? -Infinity);
      if (far > 2 && since > KEPT) this.#ground.forget(key);
    }
  }

  /** Makes all squares about a place ready at once, for somebody who is set down there. */
  ready(x: number, z: number): void {
    for (const [a, b] of NEAR) {
      this.#ground.at(squareOf(x) + a, squareOf(z) + b);
    }
  }

  /** Whether no stone lies within `reach` meters. Undefined while a square there isn't ready: each question goes on with that for a moment, however far off it lies. */
  isBare(x: number, z: number, reach: number): boolean | undefined {
    const r = reach + REACH;
    let isBare = true;
    for (let i = squareOf(x - r); i <= squareOf(x + r); i++) {
      for (let j = squareOf(z - r); j <= squareOf(z + r); j++) {
        this.#asked.set(keyOf(i, j), this.#pictures);
        const columns = this.#ground.slice(i, j);
        if (columns === undefined) return undefined;
        if (columns !== null) isBare = false;
      }
    }
    return isBare;
  }

  #over(a: number, b: number, body: Upright): Over {
    const [i, j] = [Math.floor(a / SIDE), Math.floor(b / SIDE)];
    const columns = this.#ground.at(i, j);
    if (columns === null) return OPEN;
    return overCell(columns, (b - j * SIDE) * SIDE + a - i * SIDE, body);
  }

  /** How much of the round about a place is rock, and which way leads out of it. */
  #feel(
    x: number,
    z: number,
    body: Upright,
  ): { readonly share: number; readonly out: Flat } {
    const [a, b] = [cellOf(x), cellOf(z)];
    let [all, rock, dx, dz] = [0, 0, 0, 0];
    for (const [p, q] of AROUND) {
      const ox = (a + p + 0.5) * CELL - x;
      const oz = (b + q + 0.5) * CELL - z;
      const near = 1 - (ox * ox + oz * oz) / (REACH * REACH);
      if (near <= 0) continue;
      const weight = near * near;
      all += weight;
      if (!this.#over(a + p, b + q, body).isRock) continue;
      rock += weight;
      dx -= ox * near;
      dz -= oz * near;
    }
    const long = Math.hypot(dx, dz) || 1;
    return { share: rock / all, out: [dx / long, dz / long] };
  }

  /** The nearest place beside the rock for a body, and the top of the rock under it, or -Infinity. */
  clear(
    x: number,
    z: number,
    body: Upright,
  ): { readonly x: number; readonly z: number; readonly top: number } {
    const at = (px: number, pz: number): ReturnType<Rocks["clear"]> => ({
      x: px,
      z: pz,
      top: this.#over(cellOf(px), cellOf(pz), body).top,
    });
    let [px, pz] = [x, z];
    for (let turn = 0; turn < 16; turn++) {
      const { share, out } = this.#feel(px, pz, body);
      if (share < SHARE + 0.002) return at(px, pz);
      const by = (share - SHARE) * REACH;
      px += out[0] * by;
      pz += out[1] * by;
    }
    const [nx, nz] = this.#room(x, z, body) ?? [px, pz];
    return at(nx, nz);
  }

  /** In a cranny one side pushes against the other, and whoever was set down inside the rock is pushed nowhere. They belong at the nearest place with room for a body. */
  #room(x: number, z: number, body: Upright): Flat | undefined {
    for (let r = CELL; r < DEEP; r += CELL) {
      for (let t = 0; t < 16; t++) {
        const nx = x + r * Math.cos((t * Math.PI) / 8);
        const nz = z + r * Math.sin((t * Math.PI) / 8);
        if (this.#over(cellOf(nx), cellOf(nz), body).isRock) continue;
        if (this.#feel(nx, nz, body).share <= SHARE) return [nx, nz];
      }
    }
    return undefined;
  }
}
