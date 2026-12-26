// How high the ground lies where it was painted, read from its finished squares.

import { CHUNK } from "@gaia/land";
import { HEIGHTS, type SquareRecord } from "../../../builder/records.ts";

const SIDE = HEIGHTS - 1;
const STEP = CHUNK / SIDE;

/** One number for each square. A lookout asks two thousand times for a picture, too often to put names together. */
const numberOf = (i: number, j: number): number => i * 2 ** 16 + j;

/** Reads over the same triangles that the ground is drawn in. */
export class Heights {
  readonly #squares = new Map<number, Float32Array>();

  take({ i, j, heights }: SquareRecord): void {
    this.#squares.set(numberOf(i, j), heights);
  }

  /** The height at a place, and NaN where no square was painted. */
  readonly at = (x: number, z: number): number => {
    const [i, j] = [Math.floor(x / CHUNK), Math.floor(z / CHUNK)];
    const square = this.#squares.get(numberOf(i, j));
    if (square === undefined) return Number.NaN;
    const u = (x - i * CHUNK) / STEP;
    const v = (z - j * CHUNK) / STEP;
    const [p, q] = [
      Math.min(SIDE - 1, Math.floor(u)),
      Math.min(SIDE - 1, Math.floor(v)),
    ];
    const [s, t] = [u - p, v - q];
    const first = q * HEIGHTS + p;
    const b = square[first + 1] as number;
    const c = square[first + HEIGHTS] as number;
    if (s + t <= 1) {
      const a = square[first] as number;
      return a + (b - a) * s + (c - a) * t;
    }
    const d = square[first + HEIGHTS + 1] as number;
    return d + (c - d) * (1 - s) + (b - d) * (1 - t);
  };
}
