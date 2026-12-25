// What a way of building with stones hands to whoever dresses them, and what all
// ways share.

import { type Stream, TAU, type Vec3 } from "@gaia/numbers";
import type { Mesh } from "../mesh.ts";
import { hump } from "./shapes.ts";
import { type Stone, highest, lowest, moved, tilted, turned } from "./stone.ts";

export interface Group {
  readonly stones: readonly Stone[];
  /** Earth heaped over or behind the stones, to be turfed. */
  readonly mound?: Mesh;
  /** The packing inside a wall or a heap, seen only as shade between its stones. */
  readonly core?: Mesh;
  /** The dark inside a doorway. */
  readonly dark?: Mesh;
  /** Where a person arrives, if it has a front. */
  readonly front?: { readonly at: Vec3; readonly turn: number };
  /** How readily moss takes hold here, as a share of the usual. */
  readonly moss?: number;
  /** How likely ivy is to take it once nobody looks after it, 0 to 1. */
  readonly ivy?: number;
  /** Clefts where a seed may lodge, each a point in the gap. */
  readonly clefts?: readonly Vec3[];
  /** Added to the tone, for stone that feet and water keep clean. */
  readonly pale?: number;
  /** How readily ferns come. */
  readonly ferns?: number;
}

/** From trivial to vital. */
export type Weight = 0 | 1 | 2 | 3 | 4;
/** From thriving to ruined. */
export type Age = 0 | 1 | 2 | 3 | 4;
export type Maker = (weight: Weight, age: Age, r: Stream) => Group;

/** A place on the ground. */
export type Spot = readonly [x: number, z: number];

export const polar = (a: number, d: number): Spot => [
  Math.sin(a) * d,
  Math.cos(a) * d,
];

/** A stone set at a place with `share` of its height below the ground. */
export function sunk(s: Stone, [x, z]: Spot, share: number): Stone {
  const low = lowest(s);
  return moved(s, [x, -low - share * 2 * Math.abs(low), z]);
}

/** Tilts a stone the way `n` points, about a place. */
export const leaned = (s: Stone, n: Vec3, by: number, about?: Vec3): Stone =>
  tilted(s, [n[2], 0, -n[0]], by, about);

/** Some axis that lies level. */
export const levelAxis = (r: Stream): Vec3 => [
  r.range(-1, 1),
  0,
  r.range(-1, 1),
];

/** Tilts a stone about some level axis. */
export const tipped = (s: Stone, r: Stream, low: number, high: number): Stone =>
  tilted(s, levelAxis(r), r.range(low, high));

/** How high the lowest of these stones reaches. */
export const lowestTop = (of: readonly Stone[]): number =>
  Math.min(...of.map(highest));

/** Broken pieces about a group, half buried. */
export const crumbs = (
  r: Stream,
  count: number,
  from: number,
  to: number,
  big: number,
): Stone[] =>
  Array.from({ length: count }, (_, i) => {
    const f = r.fork(`crumb ${i}`);
    const k = big * f.range(0.4, 1) ** 1.4;
    const at = polar(f.range(0, 6.283), f.range(from, to));
    const size: Vec3 = [k, k * f.range(0.5, 0.75), k * f.range(0.65, 0.95)];
    const s = turned(hump(size, f), f.range(0, 6.283));
    return sunk(s, at, f.range(0.3, 0.5));
  });

/** A stone turned any way. */
export const anyway = (s: Stone, r: Stream): Stone =>
  turned(s, r.range(0, TAU));
