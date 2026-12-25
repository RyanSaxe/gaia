import type { Vec3 } from "@gaia/numbers";
import type { Solids } from "../paint/solids.ts";
import type { Surface } from "../surface.ts";
import type { Matrix4 } from "../three.ts";
import { placeIn, wayIn } from "./space.ts";

/** Builds in one frame: planks, beams and anything else that is solid. */
export class Joiner {
  readonly frame: Matrix4;
  readonly #built: Solids;

  constructor(built: Solids, frame: Matrix4) {
    this.#built = built;
    this.frame = frame;
  }

  /** Where a point of this frame lies in the house. */
  at(x: number, y: number, z: number): Vec3 {
    return placeIn(this.frame, x, y, z);
  }
  way(x: number, y: number, z: number): Vec3 {
    return wayIn(this.frame, x, y, z);
  }

  /** A plank about its middle. */
  box(at: Vec3, size: Vec3, row: number, tone = 0, roll = 0): void {
    this.#built.box(at, size, row, tone, { roll, pose: this.frame });
  }

  bar(
    a: Vec3,
    b: Vec3,
    wide: number,
    row: number,
    tone = 0,
    deep = wide,
  ): void {
    this.#built.bar(a, b, [wide, deep], row, tone, this.frame);
  }

  add(surface: Surface, row: number, tone = 0): void {
    this.#built.add(surface, row, tone, this.frame);
  }
}
