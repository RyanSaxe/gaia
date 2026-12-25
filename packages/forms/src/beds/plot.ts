import type { Vec3 } from "@gaia/numbers";
import type { Paint } from "../paint/paint.ts";
import { Sheets } from "./sheets.ts";

/** What a bed asks of the ground it lies on. */
export interface Ground {
  height(x: number, z: number): number;
  normal(x: number, z: number): Vec3;
  /** The shift in value of the lawn there. */
  tone(x: number, z: number): number;
  /** Above 0 on a path. */
  onPath(x: number, z: number): number;
}

/** Where a plant stands. */
export interface Spot {
  readonly x: number;
  readonly z: number;
}

/** Anything with a paint to plant in. */
export interface Bed {
  readonly paint: Paint;
}

/** One stretch of garden. Its plants are painted in dabs at once, and its broad leaves and petals are laid when it is done. */
export class Plot implements Bed {
  readonly paint: Paint;
  readonly green = new Sheets();
  readonly petals = new Sheets();

  constructor(paint: Paint) {
    this.paint = paint;
  }

  done(): Paint {
    this.green.wash(this.paint, { patch: 0.5, rough: 0.16 });
    this.petals.wash(this.paint, { patch: 0.16, rough: 0.2 });
    return this.paint;
  }
}
