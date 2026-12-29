// What every kind of form is asked for, and what it gives back.

import type { Vec3 } from "@gaia/numbers";
import type { Paint } from "./paint/paint.ts";

/** From trivial to vital. */
export type Weight = 0 | 1 | 2 | 3 | 4;
/** From thriving to ruined. */
export type Age = 0 | 1 | 2 | 3 | 4;

/** Something a person cannot walk through: a post round `at`, which is its foot. */
export interface Post {
  readonly at: Vec3;
  readonly radius: number;
  readonly height: number;
}

/** A wall or a whole house: a box about `at`, turned about the upright axis. */
export interface Block {
  readonly at: Vec3;
  readonly half: Vec3;
  readonly turn: number;
}

/** A light that shines at night, and how far it reaches, in meters. */
export interface Lamp {
  readonly at: Vec3;
  readonly reach?: number;
}

export interface Form {
  /** What it is painted with, one after another. */
  readonly paints: readonly Paint[];
  /** The ground it covers, and its height, in meters. */
  readonly radius: number;
  readonly height: number;
  /** How far it is built to sink into a slope. */
  readonly sink: number;
  /** The height up to which it leans with the slope it stands on, less and less as it rises. Left out, all of it leans. */
  readonly drape?: number;
  readonly solids: readonly (Post | Block)[];
  readonly lamps?: readonly Lamp[];
  /** Local-space chimney or flue mouths that emit smoke when inhabited. */
  readonly chimneys?: readonly Vec3[];
  /** Where a person arrives, if it has a front: a place and the way it faces. */
  readonly front?: { readonly at: Vec3; readonly turn: number };
}
