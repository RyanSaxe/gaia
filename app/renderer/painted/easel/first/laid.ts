// A land that is measured but not built yet: what the builder sends of it, long before
// anything can be drawn.

import type { LandPlan } from "@gaia/land";
import { clamp } from "@gaia/numbers";
import { COUNTRIES, type Country } from "./colors.ts";

/** Where the values of a raster lie: the first at (`min`, `min`), `n` in a row along x, and row after row along z. */
interface Spots {
  readonly min: number;
  readonly step: number;
  readonly n: number;
}
interface Heights extends Spots {
  readonly height: Float32Array;
  /** How high the water over a spot stands, and NaN where there is none. */
  readonly water: Float32Array;
  /** The number of the palette that has the larger share. */
  readonly palette: Uint8Array;
}

/** What the builder says once the land is measured. */
export interface Laid {
  readonly plan: LandPlan;
  /** The land itself, and more coarsely all that is seen past its edge. */
  readonly near: Heights;
  readonly far: Heights;
  /** How dry the land is, 0 fresh to 255 failed. */
  readonly care: Spots & { readonly dryness: Uint8Array };
  /** For the middle of each cell of the land, the share of the work after which it is done, from 0 to 255. */
  readonly built: Spots & { readonly share: Uint8Array };
}

/** The value of the spot nearest to a place, or undefined beyond the raster. */
function nearest(
  { min, step, n }: Spots,
  values: Uint8Array | Float32Array,
  [x, z]: readonly [number, number],
): number | undefined {
  const i = Math.round((x - min) / step);
  const j = Math.round((z - min) / step);
  if (i < 0 || j < 0 || i >= n || j >= n) return undefined;
  return values[j * n + i];
}

const isIn = ({ min, step, n }: Spots, x: number, z: number): boolean =>
  Math.min(x, z) >= min && Math.max(x, z) < min + (n - 1) * step;

/** What the land says at any place. */
export class LaidLand {
  readonly #laid: Laid;

  constructor(laid: Laid) {
    this.#laid = laid;
  }

  /** How high the ground lies, or the bed of a water. */
  height(x: number, z: number): number {
    const raster = this.#at(x, z);
    const { min, step, n, height } = raster;
    const u = clamp((x - min) / step, 0, n - 1.001);
    const v = clamp((z - min) / step, 0, n - 1.001);
    const [i, j] = [Math.floor(u), Math.floor(v)];
    const [f, g] = [u - i, v - j];
    const first = j * n + i;
    const above =
      (height[first] as number) * (1 - f) + (height[first + 1] as number) * f;
    const below =
      (height[first + n] as number) * (1 - f) +
      (height[first + n + 1] as number) * f;
    return above * (1 - g) + below * g;
  }

  /** How high the face of the water stands there, or undefined on dry land. The shore is where the ground comes out of the water, so it is finer than the raster. */
  water(x: number, z: number): number | undefined {
    const { min, step, n, water } = this.#at(x, z);
    const i = clamp(Math.floor((x - min) / step), 0, n - 2);
    const j = clamp(Math.floor((z - min) / step), 0, n - 2);
    const first = j * n + i;
    let level = -Infinity;
    for (const at of [first, first + 1, first + n, first + n + 1]) {
      const own = water[at] as number;
      if (own > level) level = own;
    }
    return level > this.height(x, z) ? level : undefined;
  }

  /** What one stands on or swims on. */
  surface(x: number, z: number): number {
    return Math.max(this.height(x, z), this.water(x, z) ?? -Infinity);
  }

  country(x: number, z: number): Country {
    const raster = this.#at(x, z);
    const number = nearest(raster, raster.palette, [x, z]) ?? 0;
    return COUNTRIES[number] as Country;
  }

  /** How dry the land is, from 0 to 1. */
  dryness(x: number, z: number): number {
    const { care } = this.#laid;
    return (nearest(care, care.dryness, [x, z]) ?? 0) / 255;
  }

  /** The share of the work after which a place is done, from 0 to 1. Past the edge of the land nothing has to be made. */
  doneAt(x: number, z: number): number {
    const { built } = this.#laid;
    return (nearest(built, built.share, [x, z]) ?? 0) / 255;
  }

  #at(x: number, z: number): Heights {
    const { near, far } = this.#laid;
    return isIn(near, x, z) ? near : far;
  }
}
