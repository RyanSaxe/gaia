// What a tree is painted into, and how its wood is laid there.

import { type Vec3, add, dot } from "@gaia/numbers";
import type { Limb } from "../limb.ts";
import type { Planter } from "../shrub/sow.ts";

export interface Growth {
  readonly planter: Planter;
  /** Which bag its crown lies in. */
  readonly crown: "canopy" | "leaves";
  /** How thick its painted twigs are, in meters. They and the single leaves on them go together. 0 where a twig holds up what is seen from afar. */
  readonly stem: number;
  /** Whether no leaves hide its limbs. */
  readonly isBare: boolean;
}

/** Lays a limb in the wood of a tree. */
export function timber(
  { planter, isBare }: Growth,
  { surface, rings }: Limb,
  row: number,
  tone: number,
): void {
  const free = rings.free || isBare;
  planter.paint.wood.sweep(surface, { ...rings, free }, row, tone);
}

/** How long a way is, reckoned as three.js does. */
export const sizeOf = (a: Vec3): number => Math.sqrt(dot(a, a));

/** How far a place lies from the upright axis. */
export const reachOf = ([x, , z]: Vec3): number => Math.hypot(x, z);

/** An angle brought to within half a turn of nothing. */
export const wrapped = (a: number): number =>
  Math.atan2(Math.sin(a), Math.cos(a));

export const raised = (p: Vec3, by: number): Vec3 => add(p, [0, by, 0]);

export const atHeight = ([x, , z]: Vec3, y: number): Vec3 => [x, y, z];
