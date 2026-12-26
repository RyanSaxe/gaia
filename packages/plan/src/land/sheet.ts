// Rasters over the land read as smooth sheets, so nothing made of them shows the
// cells they are kept in.

import type { Notes } from "./notes.ts";
import { clamp } from "@gaia/numbers";

export interface Cells {
  readonly step: number;
  readonly n: number;
  readonly min: number;
  /** The width that the land had at first, where it has become wider since. */
  readonly drawn?: number | undefined;
}

/** Where the first raster of a land began, and how many cells it has won on each side since. */
export interface Won {
  readonly min: number;
  readonly won: number;
}

/** Points are found by the first raster of a land, however wide it has become. From another corner the last digit would come out otherwise, and every house would find other ground under it. */
export function wonBy({ n, step, min, drawn }: Cells): Won {
  const first = drawn === undefined ? n : Math.ceil(drawn / step);
  return first >= n
    ? { min, won: 0 }
    : { min: (-first * step) / 2, won: (n - first) / 2 };
}

/** Finds the share of each of the four cells in a row about a point, `t` of the way from the second to the third. */
function sharesOf(t: number, into: Float64Array): void {
  const u = 1 - t;
  into[0] = (u * u * u) / 6;
  into[1] = (3 * t * t * t - 6 * t * t + 4) / 6;
  into[2] = (3 * u * u * u - 6 * u * u + 4) / 6;
  into[3] = (t * t * t) / 6;
}

/** Reads rasters at one point after another, each time from the sixteen cells about it. */
export class Sheet {
  readonly #n: number;
  readonly #step: number;
  readonly #first: Won;
  readonly #notes: Notes;
  readonly #across = new Float64Array(4);
  readonly #down = new Float64Array(4);
  readonly #at = new Int32Array(16);
  readonly #shares = new Float64Array(16);

  constructor(cells: Cells, notes: Notes) {
    this.#notes = notes;
    this.#n = cells.n;
    this.#step = cells.step;
    this.#first = wonBy(cells);
  }

  /** Several rasters are read at each point, so the cells and their shares are found once. */
  aim(x: number, z: number): void {
    this.#notes.at(x, z);
    const n = this.#n;
    const step = this.#step;
    const { min, won } = this.#first;
    const u = (x - min) / step - 0.5;
    const v = (z - min) / step - 0.5;
    const i = Math.floor(u);
    const j = Math.floor(v);
    const across = this.#across;
    const down = this.#down;
    sharesOf(u - i, across);
    sharesOf(v - j, down);
    const at = this.#at;
    const shares = this.#shares;
    for (let q = 0; q < 4; q++) {
      const row = clamp(j + won - 1 + q, 0, n - 1) * n;
      for (let p = 0; p < 4; p++) {
        at[q * 4 + p] = row + clamp(i + won - 1 + p, 0, n - 1);
        shares[q * 4 + p] = (down[q] as number) * (across[p] as number);
      }
    }
  }

  read(raster: Float64Array): number {
    const at = this.#at;
    const shares = this.#shares;
    let sum = 0;
    for (let k = 0; k < 16; k++) {
      sum += (shares[k] as number) * (raster[at[k] as number] as number);
    }
    return sum;
  }
}

/** 1 in the cells for which `is` holds and 0 in the others, passing over within some `reach` meters. */
export function softly(
  { n, step }: Cells,
  is: (q: number) => boolean,
  reach: number,
): Float64Array {
  const k = Math.max(1, Math.round(reach / step));
  const near = (i: number): number => clamp(i, 0, n - 1);
  const spread = (
    from: Float64Array,
    along: number,
    across: number,
  ): Float64Array => {
    const out = new Float64Array(n * n);
    for (let l = 0; l < n; l++) {
      const at = (i: number): number =>
        from[l * across + near(i) * along] as number;
      let sum = 0;
      for (let i = -k; i <= k; i++) sum += at(i);
      for (let i = 0; i < n; i++) {
        out[l * across + i * along] = sum / (2 * k + 1);
        sum += at(i + k + 1) - at(i - k);
      }
    }
    return out;
  };
  let of: Float64Array = Float64Array.from({ length: n * n }, (_, q) =>
    is(q) ? 1 : 0,
  );
  for (let t = 0; t < 2; t++) of = spread(spread(of, 1, n), n, 1);
  return of;
}

/** Carries a raster past the land's edge, each cell from the nearest one that has a region. */
export function carriedOut(
  n: number,
  region: Int16Array,
  base: Float64Array,
): void {
  const beside = (q: number): number[] => [
    q % n > 0 ? q - 1 : -1,
    q % n < n - 1 ? q + 1 : -1,
    q - n,
    q + n,
  ];
  let front = [...region.keys()].filter((q) => (region[q] as number) >= 0);
  while (front.length > 0) {
    const next: number[] = [];
    for (const q of front) {
      for (const p of beside(q)) {
        // Cells past the raster hold nothing.
        if ((region[p] ?? 0) >= 0) continue;
        region[p] = region[q] as number;
        base[p] = base[q] as number;
        next.push(p);
      }
    }
    front = next;
  }
}
