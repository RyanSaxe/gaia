// Which marks of a thing show from outside. A crown is many layers deep, and from
// afar only the outer ones are seen.

import { type Bag, PER_MARK } from "@gaia/forms";
import { FILL } from "../parts/nest.ts";
import { type Company, count } from "./marks.ts";

/** Heights in radians a thing is looked at from: level with it, from a hill, and from a high one. And the ways round it. */
const LOOKS = [0.03, 0.22, 0.5] as const;
const ROUND = 12;
const SIDES = LOOKS.length * ROUND;
/** The share of a mark that has to show from one side for it to stay. */
const SHOWS = 0.03;

/** Every mark as a disc as large as what it paints. */
interface Discs {
  readonly count: number;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly z: Float32Array;
  readonly nx: Float32Array;
  readonly ny: Float32Array;
  readonly nz: Float32Array;
  readonly radius: Float32Array;
  /** Which bag it is of, by its place among all bags. */
  readonly bag: Uint8Array;
  readonly bags: number;
  readonly middle: readonly [x: number, y: number, z: number];
  readonly wide: number;
  readonly high: number;
}

function discsOf(companies: readonly Company[]): Discs {
  const n = companies.reduce((sum, company) => sum + count(company), 0);
  const list = (): Float32Array => new Float32Array(n);
  const [x, y, z, radius] = [list(), list(), list(), list()];
  const [nx, ny, nz] = [list(), list(), list()];
  const bag = new Uint8Array(n);
  const bags: Bag[] = [...new Set(companies.map((own) => own.bag))];
  let [mx, mz, i] = [0, 0, 0];
  for (const { bag: own, marks } of companies) {
    for (let o = 0; o < marks.length; o += PER_MARK, i++) {
      const of = (k: number): number => marks[o + k] as number;
      bag[i] = bags.indexOf(own);
      x[i] = of(0);
      y[i] = of(1);
      z[i] = of(2);
      nx[i] = of(4);
      ny[i] = of(5);
      nz[i] = of(6);
      radius[i] = Math.sqrt(
        (4 / Math.PI) * of(3) * of(7) * (FILL[of(12)] as number),
      );
      mx += of(0) / n;
      mz += of(2) / n;
    }
  }
  let [wide, low, high] = [0, 1e9, -1e9];
  for (i = 0; i < n; i++) {
    const r = radius[i] as number;
    const [dx, dz] = [(x[i] as number) - mx, (z[i] as number) - mz];
    wide = Math.max(wide, Math.hypot(dx, dz) + r);
    low = Math.min(low, (y[i] as number) - r);
    high = Math.max(high, (y[i] as number) + r);
  }
  return {
    count: n,
    x,
    y,
    z,
    nx,
    ny,
    nz,
    radius,
    bag,
    bags: bags.length,
    middle: [mx, (low + high) / 2, mz],
    wide,
    high: high - low,
  };
}

/** A picture that keeps the nearest mark of every pixel. */
class Picture {
  readonly depth: Float32Array;
  readonly nearest: Int32Array;

  constructor(pixels: number) {
    this.depth = new Float32Array(pixels);
    this.nearest = new Int32Array(pixels);
  }

  clear(): void {
    this.depth.fill(1e9);
    this.nearest.fill(-1);
  }

  /** Counts the pixels that each mark has. */
  counted(into: Uint32Array): void {
    const { nearest } = this;
    for (let p = 0; p < nearest.length; p++) {
      const i = nearest[p] as number;
      if (i >= 0) into[i] = (into[i] as number) + 1;
    }
  }
}

/** Draws the discs from all sides, over all and each bag by itself. */
class Looking {
  readonly #discs: Discs;
  /** Meters to a pixel. */
  readonly #fine: number;
  readonly #tall: number;
  readonly #width: number;
  readonly #height: number;
  readonly #all: Picture;
  readonly #own: readonly Picture[];
  readonly #owns: Uint32Array;
  readonly #alone: Uint32Array;
  /** For each mark the shares of it that are left on the sides it faces, and how many those are. */
  readonly #left: Float32Array;
  readonly #sides: Uint8Array;
  readonly shown: Float32Array;

  constructor(discs: Discs, fine: number) {
    this.#discs = discs;
    this.#fine = fine;
    const { wide, high, count: n, bags } = discs;
    this.#tall = high + 2 * wide * Math.sin(LOOKS[LOOKS.length - 1] as number);
    this.#width = Math.ceil((2 * wide) / fine) + 2;
    this.#height = Math.ceil(this.#tall / fine) + 2;
    const pixels = this.#width * this.#height;
    this.#all = new Picture(pixels);
    this.#own = Array.from(
      { length: bags > 1 ? bags : 0 },
      () => new Picture(pixels),
    );
    this.#owns = new Uint32Array(n);
    this.#alone = new Uint32Array(n);
    this.#left = new Float32Array(bags > 1 ? n * SIDES : 0);
    this.#sides = new Uint8Array(n);
    this.shown = new Float32Array(n);
    for (const up of LOOKS) {
      for (let a = 0; a < ROUND; a++) {
        const turn = ((a + ((up * 7) % 1)) / ROUND) * 2 * Math.PI;
        this.#look(up, turn);
      }
    }
  }

  #look(up: number, turn: number): void {
    const { count: n, radius } = this.#discs;
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    const [cu, su] = [Math.cos(up), Math.sin(up)];
    for (const picture of [this.#all, ...this.#own]) picture.clear();
    this.#draw(c, s, cu, su);
    this.#owns.fill(0);
    this.#all.counted(this.#owns);
    if (this.#own.length > 0) this.#compare(c, s, cu, su);
    for (let i = 0; i < n; i++) {
      const pixels = Math.PI * ((radius[i] as number) / this.#fine) ** 2;
      const share = (this.#owns[i] as number) / Math.max(1, pixels);
      this.shown[i] = Math.max(this.shown[i] as number, share);
    }
  }

  #draw(c: number, s: number, cu: number, su: number): void {
    const { count: n, x, y, z, radius, middle, wide, bag } = this.#discs;
    const [mx, my, mz] = middle;
    const fine = this.#fine;
    const width = this.#width;
    const all = this.#all;
    for (let i = 0; i < n; i++) {
      const dx = (x[i] as number) - mx;
      const dz = (z[i] as number) - mz;
      const dy = (y[i] as number) - my;
      const back = dx * s + dz * c;
      const u = (dx * c - dz * s + wide) / fine;
      const v = (dy * cu + back * su + this.#tall / 2) / fine;
      const w = back * cu - dy * su;
      const q = Math.max(0.5, (radius[i] as number) / fine);
      const right = Math.min(width - 1, Math.floor(u + q));
      const top = Math.min(this.#height - 1, Math.floor(v + q));
      const left = Math.max(0, Math.ceil(u - q));
      const own = this.#own[bag[i] as number];
      for (let py = Math.max(0, Math.ceil(v - q)); py <= top; py++) {
        for (let px = left; px <= right; px++) {
          if ((px - u) ** 2 + (py - v) ** 2 > q * q) continue;
          const at = py * width + px;
          if (w < (all.depth[at] as number)) {
            all.depth[at] = w;
            all.nearest[at] = i;
          }
          if (own !== undefined && w < (own.depth[at] as number)) {
            own.depth[at] = w;
            own.nearest[at] = i;
          }
        }
      }
    }
  }

  /** Notes for every mark that faces this side how much of what it shows among its own bag is left among all. */
  #compare(c: number, s: number, cu: number, su: number): void {
    const { count: n, nx, ny, nz } = this.#discs;
    const alone = this.#alone;
    alone.fill(0);
    for (const own of this.#own) own.counted(alone);
    for (let i = 0; i < n; i++) {
      const own = alone[i] as number;
      if (own === 0) continue;
      const level = (nx[i] as number) * s + (nz[i] as number) * c;
      if ((ny[i] as number) * su <= level * cu) continue;
      const side = this.#sides[i] as number;
      this.#left[i * SIDES + side] = (this.#owns[i] as number) / own;
      this.#sides[i] = side + 1;
    }
  }

  /** The middle one of the shares that are left of a mark. From behind it would be the wall it grows on that hides it, so only the sides it faces count. */
  among(i: number): number {
    const sides = this.#sides[i] as number;
    if (sides === 0) return 1;
    const left = this.#left.subarray(i * SIDES, i * SIDES + sides);
    return left.toSorted()[sides >> 1] as number;
  }
}

/**
 * Leaves out the marks that show from no side. Bags are merged each by itself, so
 * the marks of one are made smaller by what the others hide of them: else the
 * petals among the leaves of a bush would become a bush of petals. With `asTheyAre`
 * they keep their size, for something that takes over from marks of just that size.
 */
export function outside(
  companies: readonly Company[],
  mark: number,
  asTheyAre: boolean,
): Company[] {
  const looking = new Looking(discsOf(companies), mark * 0.6);
  let i = 0;
  return companies.map((company) => {
    const { marks } = company;
    const kept = new Float32Array(marks.length);
    let end = 0;
    for (let o = 0; o < marks.length; o += PER_MARK, i++) {
      if ((looking.shown[i] as number) < SHOWS) continue;
      kept.set(marks.subarray(o, o + PER_MARK), end);
      if (!asTheyAre) {
        const side = Math.sqrt(Math.max(0.05, looking.among(i)));
        for (const half of [3, 7]) {
          kept[end + half] = (kept[end + half] as number) * side;
        }
      }
      end += PER_MARK;
    }
    return { ...company, marks: kept.slice(0, end) };
  });
}
