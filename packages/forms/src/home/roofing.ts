// What the roofs of one house have in common.

import { type Vec3, drawsFrom, smooth } from "@gaia/numbers";
import { R } from "../paint/light.ts";
import { TILE } from "./fabric.ts";
import type { Site } from "./site.ts";
import type { Tradition } from "./traditions.ts";

export interface Cover {
  readonly row: number;
  readonly tone: number;
  readonly patch: number;
  /** A hard roof drifts from its own ramp into this one, in fields some strides across, so clay is rose here and brown there and never one hot orange. */
  readonly drift: number;
}

export const COVERS: Readonly<Record<Tradition["cover"], Cover>> = {
  thatch: { row: R.thatch, drift: R.straw, tone: -0.1, patch: 1.6 },
  tile: { row: R.clay, drift: R.timber, tone: -0.12, patch: 1.2 },
  slate: { row: R.slate, drift: R.lead, tone: -0.12, patch: 1.2 },
  shingle: { row: R.timber, drift: R.bark, tone: -0.14, patch: 1.2 },
  pantile: { row: R.clay, drift: R.timber, tone: -0.07, patch: 1.2 },
  turf: { row: R.lawn, drift: R.lawn, tone: -0.12, patch: 1.4 },
};

export class Roofing {
  readonly site: Site;
  readonly cover: Cover;
  /** How far ridges dip, and how much more an old one hangs between its gables, for the rafters have given way. */
  readonly dip: number;
  readonly tired: number;
  /** Whether the climber has it all, or it is thatched, or of turf. */
  readonly isOvergrown: boolean;
  readonly isReed: boolean;
  readonly isTurf: boolean;
  /** The way the side of the house faces that dries last, somewhere behind it. */
  readonly damp: Vec3;

  constructor(site: Site) {
    const { t, care, like, seed } = site;
    this.site = site;
    this.cover = COVERS[t.cover];
    this.dip = 0.55 + 1.3 * care.sag;
    this.isOvergrown = like.green > 0.8;
    this.isReed = t.cover === "thatch";
    this.isTurf = t.cover === "turf";
    this.tired = this.isReed
      ? 1 + care.worn
      : 1 + 1.1 * smooth(0.3, 0.7, care.worn);
    const north = drawsFrom(seed + 44)() * 1.8 - 0.9;
    this.damp = [Math.sin(north), 0, -Math.cos(north)];
  }

  /** Whether it is a thick soft coat. */
  get isBulky(): boolean {
    return this.isReed || this.isTurf;
  }
  /** Whether its tiles show. */
  get isHard(): boolean {
    return !this.isBulky && !this.isOvergrown;
  }

  /** How wide one of its tiles is, and how deep a course and the shade under it. */
  get tile(): readonly [wide: number, course: number, lip: number] {
    const { cover } = this.site.t;
    if (cover === "thatch" || cover === "turf") {
      throw new Error(`A roof of ${cover} has no tiles`);
    }
    return TILE[cover];
  }
}
