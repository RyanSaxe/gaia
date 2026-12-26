// The heights of a land for its map. Working one out takes long, and the search for the
// ground under a picture asks for millions. So each is worked out once, at points that lie
// even distances apart, and those between are read from them.

import type { HeightAt } from "./eye.ts";
import { between } from "./pixels.ts";

/** Meters between two points on the land, and in the hills round it, which are smooth and far away. */
const STEPS = { land: 2, hills: 16 } as const;
/** Meters past the edge of the land up to which its points lie close, and from the middle of the hills to where they are remembered. */
const EDGE = 40;
const HILLS = 8000;

/** Heights in a square round the middle, each worked out when it is first needed. */
class Raster {
  readonly #height: HeightAt;
  readonly #reach: number;
  readonly #step: number;
  readonly #width: number;
  readonly #known: Float32Array;

  constructor(height: HeightAt, reach: number, step: number) {
    this.#height = height;
    this.#reach = reach;
    this.#step = step;
    this.#width = Math.ceil((2 * reach) / step) + 2;
    this.#known = new Float32Array(this.#width ** 2).fill(Number.NaN);
  }

  at(x: number, z: number): number {
    const u = (x + this.#reach) / this.#step;
    const v = (z + this.#reach) / this.#step;
    const [i, j] = [Math.floor(u), Math.floor(v)];
    const first = j * this.#width + i;
    this.#learn(i, j);
    this.#learn(i + 1, j);
    this.#learn(i, j + 1);
    this.#learn(i + 1, j + 1);
    return between(this.#known, this.#width, u - i, v - j, first);
  }

  #learn(i: number, j: number): void {
    const at = j * this.#width + i;
    if (!Number.isNaN(this.#known[at])) return;
    this.#known[at] = this.#height(
      i * this.#step - this.#reach,
      j * this.#step - this.#reach,
    );
  }
}

/** The heights of a land of a size, each worked out only once. */
export function remembered(height: HeightAt, size: number): HeightAt {
  const edge = size / 2 + EDGE;
  const land = new Raster(height, edge, STEPS.land);
  const hills = new Raster(height, HILLS, STEPS.hills);
  return (x, z) => {
    const out = Math.max(Math.abs(x), Math.abs(z));
    if (out < edge) return land.at(x, z);
    return out < HILLS ? hills.at(x, z) : height(x, z);
  };
}
