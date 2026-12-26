// One way as an even line of samples, at the heights of the land it lies on.

import { clamp, lerp } from "@gaia/numbers";
import type { Box, Notes } from "@gaia/plan";
import type { Land } from "../../relief/land.ts";
import { STEP, type Tracks } from "./tracks.ts";

/** A place along a way: where it is, and the way it runs there over the ground. */
interface Pace {
  readonly x: number;
  readonly z: number;
  readonly dx: number;
  readonly dz: number;
}

/** Heights are read only where someone asks for them, because each one may have a whole square of land worked out. */
export class Walk {
  readonly id: number;
  /** Half its width, in meters. */
  readonly half: number;
  /** Whether it is single stones through the grass. */
  readonly isStepping: boolean;
  /** Where its samples lie. */
  readonly #x: Float64Array;
  readonly #z: Float64Array;
  readonly #y: Float64Array;
  readonly #notes: Notes;
  /** The piece for which the heights were read. */
  #piece = 0;
  readonly #height: Land["height"];
  /** The least and the most x and z of its samples. */
  readonly #box: Box;

  constructor(
    tracks: Tracks,
    id: number,
    { height, notes }: Pick<Land, "height" | "notes">,
  ) {
    this.id = id;
    this.#notes = notes;
    this.half = tracks.half[id] as number;
    this.isStepping = tracks.stepping[id] === 1;
    const from = tracks.starts[id] as number;
    const to = tracks.starts[id + 1] as number;
    this.#x = tracks.x.subarray(from, to);
    this.#z = tracks.z.subarray(from, to);
    this.#y = new Float64Array(to - from).fill(NaN);
    this.#height = height;
    this.#box = [
      this.#x.reduce((a, b) => Math.min(a, b)),
      this.#z.reduce((a, b) => Math.min(a, b)),
      this.#x.reduce((a, b) => Math.max(a, b)),
      this.#z.reduce((a, b) => Math.max(a, b)),
    ];
  }

  /** Whether any of it may lie in a square box, `reach` meters from its middle to each side. */
  isNear(x: number, z: number, reach: number): boolean {
    const [x0, z0, x1, z1] = this.#box;
    return (
      x0 <= x + reach && x1 >= x - reach && z0 <= z + reach && z1 >= z - reach
    );
  }

  /** Where its samples lie. */
  get x(): Float64Array {
    this.#notes.whole("way", this.id);
    return this.#x;
  }

  get z(): Float64Array {
    this.#notes.whole("way", this.id);
    return this.#z;
  }

  get count(): number {
    return this.x.length;
  }

  /** Its length, in meters. */
  get length(): number {
    return (this.count - 1) * STEP;
  }

  /** Its own height at a sample: the land's rise, smoothed over a stride. */
  y(i: number): number {
    if (this.#piece !== this.#notes.piece) {
      this.#y.fill(NaN);
      this.#piece = this.#notes.piece;
    }
    const had = this.#y[i] as number;
    if (!Number.isNaN(had)) return had;
    let sum = 0;
    let all = 0;
    for (let k = -3; k <= 3; k++) {
      const j = clamp(i + k, 0, this.count - 1);
      const w = 4 - Math.abs(k);
      sum += this.#height(this.x[j] as number, this.z[j] as number) * w;
      all += w;
    }
    const y = sum / all;
    this.#y[i] = y;
    return y;
  }

  /** How much it rises for each meter walked, over a couple of strides about `s` meters along it. */
  slope(s: number): number {
    const i = Math.round(s / STEP);
    const a = clamp(i - 3, 0, this.count - 1);
    const b = clamp(i + 3, 0, this.count - 1);
    return b === a ? 0 : (this.y(b) - this.y(a)) / ((b - a) * STEP);
  }

  /** Its own height `s` meters along it. */
  heightAt(s: number): number {
    const i = clamp(Math.floor(s / STEP), 0, this.count - 2);
    return lerp(this.y(i), this.y(i + 1), clamp(s / STEP - i));
  }

  /** The place `s` meters along it. */
  at(s: number): Pace {
    const i = clamp(Math.floor(s / STEP), 0, this.count - 2);
    const t = clamp(s / STEP - i);
    const ax = this.x[i] as number;
    const az = this.z[i] as number;
    const bx = this.x[i + 1] as number;
    const bz = this.z[i + 1] as number;
    const long = Math.hypot(bx - ax, bz - az) || 1;
    return {
      x: lerp(ax, bx, t),
      z: lerp(az, bz, t),
      dx: (bx - ax) / long,
      dz: (bz - az) / long,
    };
  }
}
