// What is known of the land by whoever looks for a way over it. It asks the very ground
// that the walk asks, so nothing stops them that the way did not know of.

import {
  EYE,
  type Flat,
  type Ground,
  LOW,
  STEP,
  isSteep,
} from "../walk/ground.ts";

/** What lies at a place: nothing one could stand in, open ground, something low that is climbed over, or water in which one swims. */
export type Kind = "shut" | "free" | "low" | "deep";
export interface Cell extends Flat {
  readonly y: number;
  readonly kind: Kind;
  readonly wades: boolean;
  /** How far the place was moved to give a body room. */
  readonly px: number;
  readonly pz: number;
}

/** A search does a little at a time, since the land is wide and no picture may wait for it. */
export type Bit<Result> = Generator<void, Result>;

/** Half a meter: a gate as wide as a body and a half always has a cell in it, and no two cells lie on both sides of a fence. */
export const CELL = 0.5;
/** A place is still the same after a body was moved by so little. */
const NUDGE = 0.2;
const SAME = 0.05;
/** The air a body likes to have on both sides, in meters, and what it makes do with where there is less, as in a gate. */
export const AIR = [0.5, 0.25, 0.08] as const;
const [ROOMY] = AIR;
/** Squares of land that are asked once whether anything stands in them at all, in meters. */
const TILE = 4;
const OVER = TILE / Math.SQRT2 + 1;
/** Water in which one swims, and where the current is about to begin. */
const DEEP = 0.95;
const ADRIFT = 38;
/** So many cells are kept. */
const MOST = 400_000;

/** Eight kilometers to each side, and still a small whole number, which a map finds fastest. */
export const keyOf = (i: number, j: number): number =>
  ((i + 16_384) << 15) | (j + 16_384);
export const cellOf = (key: number): readonly [i: number, j: number] => [
  (key >> 15) - 16_384,
  (key & 32_767) - 16_384,
];

const isMoved = ({ px, pz }: Cell): boolean => Math.hypot(px, pz) > SAME;
const isFirm = ({ kind }: Cell): boolean => kind === "shut" || kind === "low";

/** How one wants to go straight. */
export interface Straight {
  /** All of the way lies on this kind of ground. */
  readonly kind: Kind;
  /** Meters of air on both sides. */
  readonly air: number;
  readonly isDry?: boolean;
  /** Places that nobody is led to again. */
  readonly isClosed: (at: Flat) => boolean;
}

export interface Tight extends Flat {
  readonly air: number;
}

export class Chart {
  readonly #ground: Ground;
  readonly #isEmpty: (
    x: number,
    z: number,
    reach: number,
  ) => boolean | undefined;
  readonly #cells = new Map<number, Cell>();
  readonly #tiles = new Map<number, boolean>();

  /** `isEmpty` tells whether nothing at all stands within `reach` meters of a place. Undefined where that isn't known yet and has to be asked again. */
  constructor(
    ground: Ground,
    isEmpty: (x: number, z: number, reach: number) => boolean | undefined,
  ) {
    this.#ground = ground;
    this.#isEmpty = isEmpty;
  }

  #isBare(x: number, z: number): boolean | undefined {
    const [a, b] = [Math.floor(x / TILE), Math.floor(z / TILE)];
    const key = keyOf(a, b);
    const had = this.#tiles.get(key);
    if (had !== undefined) return had;
    const is = this.#isEmpty((a + 0.5) * TILE, (b + 0.5) * TILE, OVER);
    if (is !== undefined) this.#tiles.set(key, is);
    return is;
  }

  /** Undefined where the land isn't ready to be asked. */
  look(x: number, z: number): Cell | undefined {
    const isBare = this.#isBare(x, z);
    if (isBare === undefined) return undefined;
    const ground = this.#ground;
    const y = ground.floor(x, z);
    const deep = Math.max(0, (ground.water(x, z, y) ?? y) - y);
    const cell = (kind: Kind, px = 0, pz = 0): Cell => {
      return { x: x + px, z: z + pz, y, kind, wades: deep > 0.35, px, pz };
    };
    if (!this.#holds(x, z, deep)) return cell("shut");
    const kind = deep < DEEP ? "free" : "deep";
    if (isBare) return cell(kind);
    const at = ground.clear(x, z, y, y + EYE);
    const [px, pz] = [at.x - x, at.z - z];
    if (Math.hypot(px, pz) < NUDGE) return cell(kind, px, pz);
    return cell(kind === "free" && this.#isLow(x, z, y) ? "low" : "shut");
  }

  /** Whether a person can be at a place at all: the current doesn't take them, and the ground doesn't give way. */
  #holds(x: number, z: number, deep: number): boolean {
    if (deep > 0.4 && this.#ground.adrift(x, z) > ADRIFT) return false;
    return deep >= DEEP || !isSteep(this.#ground, x, z);
  }

  #isLow(x: number, z: number, y: number): boolean {
    const feet = y + LOW - STEP;
    const over = this.#ground.clear(x, z, feet, feet + EYE);
    return Math.hypot(over.x - x, over.z - z) < NUDGE && over.lift <= LOW;
  }

  *ask(x: number, z: number): Bit<Cell> {
    for (;;) {
      const cell = this.look(x, z);
      if (cell) return cell;
      yield;
    }
  }

  /** A cell of the land, whose places are kept. */
  *cell(i: number, j: number): Bit<Cell> {
    const key = keyOf(i, j);
    const had = this.#cells.get(key);
    if (had) return had;
    const cell = yield* this.ask(i * CELL, j * CELL);
    if (this.#cells.size > MOST) this.#cells.clear();
    this.#cells.set(key, cell);
    return cell;
  }

  /** Whether a cell that was looked at before is no ground to walk on. */
  isFirm(i: number, j: number): boolean {
    const cell = this.#cells.get(keyOf(i, j));
    return cell !== undefined && isFirm(cell);
  }

  /** Whether one can go straight from a to b with some air on both sides. */
  *straight(
    a: Flat,
    b: Flat,
    { kind, air, isDry = false, isClosed }: Straight,
  ): Bit<boolean> {
    const [dx, dz] = [b.x - a.x, b.z - a.z];
    const steps = Math.ceil(Math.hypot(dx, dz) / 0.35);
    const long = Math.hypot(dx, dz) || 1;
    const [sx, sz] = [(-dz / long) * air, (dx / long) * air];
    for (let k = 1; k < steps; k++) {
      const at = yield* this.ask(
        a.x + (dx * k) / steps,
        a.z + (dz * k) / steps,
      );
      const isSame = at.kind === kind && !(isDry && at.wades);
      if (!isSame || isMoved(at) || isClosed(at)) return false;
      yield;
      if (!(yield* this.#hasAir(at, { x: sx, z: sz }))) return false;
    }
    return true;
  }

  /** Whether there is room on both sides of a place, so many meters across. */
  *#hasAir(at: Flat, across: Flat): Bit<boolean> {
    if (this.#isBare(at.x, at.z) === true) return true;
    for (const side of [1, -1]) {
      const beside = yield* this.ask(
        at.x + across.x * side,
        at.z + across.z * side,
      );
      if (isFirm(beside) || isMoved(beside)) return false;
      yield;
    }
    return true;
  }

  /** The most air there is on both sides of a place, of what a body makes do with. */
  *#airAt(at: Flat, across: Flat): Bit<number> {
    for (const air of AIR) {
      let isFree = true;
      for (const side of [air, -air]) {
        const beside = yield* this.ask(
          at.x + across.x * side,
          at.z + across.z * side,
        );
        isFree &&= !isFirm(beside) && !isMoved(beside);
      }
      yield;
      if (isFree) return air;
    }
    return AIR[2];
  }

  /** The places between a and b where there is less air than one likes, and how much of it there is. */
  *pinched(a: Flat, b: Flat): Bit<readonly Tight[]> {
    const [dx, dz] = [b.x - a.x, b.z - a.z];
    const long = Math.hypot(dx, dz);
    const steps = Math.max(1, Math.ceil(long / 0.4));
    const across = { x: -dz / (long || 1), z: dx / (long || 1) };
    const found: Tight[] = [];
    for (let k = 0; k <= steps; k++) {
      const at = { x: a.x + (dx * k) / steps, z: a.z + (dz * k) / steps };
      if (this.#isBare(at.x, at.z) === true) continue;
      const air = yield* this.#airAt(at, across);
      if (air < ROOMY) found.push({ ...at, air });
    }
    return found;
  }
}
