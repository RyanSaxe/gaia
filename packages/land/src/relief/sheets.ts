// Sheets of water, as whoever draws them needs them. They are no washes: water has
// depth, banks that stand in it and a way it runs.

import type { Mesh } from "@gaia/forms";

/** The skyline round a point on the water: how steeply it stands on average, and how much steeper it is to the east and to the south. */
export type Bank = readonly [all: number, east: number, south: number];

/** A sheet of water. Every list holds its numbers for one vertex after another. */
export interface Water {
  readonly mesh: Mesh;
  /** Meters to the ground under it, by which it is colored. A little below zero where the sheet runs on under its bank. On a fall it is that of the pool and not of the air behind the water. */
  readonly depth: readonly number[];
  /** How high the banks stand round a point, 0 open sky to 1 tall wood. */
  readonly ao: readonly number[];
  /** The skyline there, in three numbers. */
  readonly bank: ArrayLike<number>;
  /** 0 still to about 1 falling. */
  readonly mix: ArrayLike<number>;
  /** The way it runs, times its speed, in two numbers. */
  readonly flow: ArrayLike<number>;
}

/** One number for how much a bank closes in. */
export const openness = (bank: number): number => Math.min(1, bank * 1.6);

/** The normals of a level sheet of so many vertices. */
export const levelNormals = (count: number): Float32Array =>
  Float32Array.from({ length: count * 3 }, (_, i) => (i % 3 === 1 ? 1 : 0));
