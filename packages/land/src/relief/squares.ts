// The finished ground of every square near the land, shared by all threads. A
// square is worked out when a thread first asks for it.

import { type Notes, SKIRT, SPURS, cellNumber } from "@gaia/plan";
import { CHUNK, type Laid, type Rough, laidBack } from "./laid.ts";

/** Meters between two points of the ground as it is kept. */
export const CELL = 0.75;
/** Cells across a square, and points across it with one row more on every side. */
export const SIDE = CHUNK / CELL;
const WIDE = SIDE + 3;
const POINTS = WIDE * WIDE;

/** What is known of a square: nothing, its heights, or its heights and its cliffs. */
const EMPTY = 0;
const BANKS = 1;
const CLIFFS = 2;

/** Squares kept for ground beyond all that is shared, where somebody asks now and then. */
const MOST_OUTSIDE = 32;

/** The shared memory of all squares. Pages that nobody writes to take no room, so one without a cliff costs only its heights. */
export interface SquareMemory {
  /** They run from `-half` to `half - 1` along both sides. */
  readonly half: number;
  readonly states: Int32Array;
  readonly heights: Float32Array;
  readonly cliffs: Float32Array;
}

/** A page has no memory to share, and says so. */
export function squareMemoryFor(
  size: number,
  Memory:
    | ArrayBufferConstructor
    | SharedArrayBufferConstructor = SharedArrayBuffer,
): SquareMemory {
  // One square more on every side, for whoever looks a few steps past the last one.
  const half = Math.ceil((size / 2 + SKIRT + SPURS) / CHUNK) + 1;
  const count = (2 * half) ** 2;
  const numbers = (): Float32Array =>
    new Float32Array(new Memory(count * POINTS * 4));
  return {
    half,
    states: new Int32Array(new Memory(count * 4)),
    heights: numbers(),
    cliffs: numbers(),
  };
}

/** A grid of one square: where its numbers lie. `cliffs` is absent where there is none. */
export interface Found {
  readonly heights: Float32Array;
  readonly cliffs: Float32Array | undefined;
}

export class Squares {
  readonly #memory: SquareMemory;
  readonly #rough: Rough;
  readonly #notes: Notes;
  /** The squares that this thread has seen finished. */
  readonly #found: (Found | undefined)[];
  readonly #outside = new Map<string, Found>();

  constructor(memory: SquareMemory, rough: Rough, notes: Notes) {
    this.#notes = notes;
    this.#memory = memory;
    this.#rough = rough;
    this.#found = Array.from({ length: memory.states.length });
  }

  #laid(i: number, j: number): Laid {
    return this.#notes.aside(() =>
      laidBack(this.#rough, i * CHUNK, j * CHUNK, CELL),
    );
  }

  /**
   * A reader must never see a square half written. So the numbers are written
   * first and its state is stored last, and the state is loaded before any number
   * is read: what one thread wrote before an atomic store, another sees after it
   * has loaded that store. Two threads may work out one square at once. Both write
   * the same numbers, which wastes a little time and harms nobody.
   */
  #shared(square: number, i: number, j: number): Found {
    const { states, heights, cliffs } = this.#memory;
    const own = (of: Float32Array): Float32Array =>
      of.subarray(square * POINTS, (square + 1) * POINTS);
    let state = Atomics.load(states, square);
    if (state === EMPTY) {
      const laid = this.#laid(i, j);
      own(heights).set(laid.height);
      if (laid.cliff !== undefined) own(cliffs).set(laid.cliff);
      state = laid.cliff === undefined ? BANKS : CLIFFS;
      Atomics.store(states, square, state);
    }
    return {
      heights: own(heights),
      cliffs: state === CLIFFS ? own(cliffs) : undefined,
    };
  }

  #beyond(i: number, j: number): Found {
    const key = `${i},${j}`;
    const had = this.#outside.get(key);
    if (had !== undefined) return had;
    const { height, cliff } = this.#laid(i, j);
    if (this.#outside.size >= MOST_OUTSIDE) this.#outside.clear();
    const found = { heights: height, cliffs: cliff };
    this.#outside.set(key, found);
    return found;
  }

  #at(i: number, j: number): Found {
    this.#notes.whole("square", cellNumber(i, j));
    const { half } = this.#memory;
    if (i < -half || j < -half || i >= half || j >= half) {
      return this.#beyond(i, j);
    }
    const square = (j + half) * 2 * half + i + half;
    return (this.#found[square] ??= this.#shared(square, i, j));
  }

  /** Reads a grid over the same triangles that the ground is drawn in, so a thing set down at a height stands exactly on it. */
  #read(of: Float32Array, u: number, v: number): number {
    const p = Math.min(SIDE - 1, Math.floor(u));
    const q = Math.min(SIDE - 1, Math.floor(v));
    const s = u - p;
    const t = v - q;
    const k = (q + 1) * WIDE + p + 1;
    const b = of[k + 1] as number;
    const c = of[k + WIDE] as number;
    if (s + t <= 1) {
      const a = of[k] as number;
      return a + (b - a) * s + (c - a) * t;
    }
    const d = of[k + WIDE + 1] as number;
    return d + (c - d) * (1 - s) + (b - d) * (1 - t);
  }

  height(x: number, z: number): number {
    const i = Math.floor(x / CHUNK);
    const j = Math.floor(z / CHUNK);
    const { heights } = this.#at(i, j);
    return this.#read(heights, (x - i * CHUNK) / CELL, (z - j * CHUNK) / CELL);
  }

  /** How much of a place is a cliff, 0 to 1. */
  cliff(x: number, z: number): number {
    const i = Math.floor(x / CHUNK);
    const j = Math.floor(z / CHUNK);
    const { cliffs } = this.#at(i, j);
    if (cliffs === undefined) return 0;
    return this.#read(cliffs, (x - i * CHUNK) / CELL, (z - j * CHUNK) / CELL);
  }

  /** Everything that was worked out for a square. */
  laid(i: number, j: number): Found {
    return this.#at(i, j);
  }

  /** The heights of a square with a point every `cell` meters and one row more on every side. Only the finest are kept. */
  grid(i: number, j: number, cell: number): Float32Array {
    return cell === CELL
      ? this.#at(i, j).heights
      : laidBack(this.#rough, i * CHUNK, j * CHUNK, cell).height;
  }
}
