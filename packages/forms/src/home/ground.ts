// The ground a house stands on. Its rooms keep one floor, but the land about it
// falls and rises, and whatever stands beside the house stands on that land: it is
// painted as if the land were level, and then let down to it. On level ground
// nothing moves.

import { type Vec3, along } from "@gaia/numbers";
import type { Paint, Place } from "../paint/paint.ts";
import { Matrix4, Vector3 } from "../three.ts";
import {
  type Moves,
  heldBy,
  moveAll,
  moveNumbers,
  moveWashes,
} from "./moving.ts";
import type { Uses } from "./uses.ts";

/** The land about a house, in its own space, where 0 is its floor. */
export interface Land {
  height(x: number, z: number): number;
}

/** A step that goes down to the ground, in a frame whose z points down the stairs. */
export interface Tread {
  readonly frame: Matrix4;
  /** How high its top is. */
  readonly y: number;
  readonly half: number;
  readonly to: number;
}

type Rise = (x: number, z: number) => number;

const raising =
  (by: Rise): Moves =>
  (of, i) => {
    const [x, y, z] = [of[i], of[i + 1], of[i + 2]] as [number, number, number];
    of[i + 1] = y + by(x, z);
  };
const raised =
  (by: Rise) =>
  <T extends Pick<Place, "p">>(at: T): T => ({
    ...at,
    p: along(at.p, [0, 1, 0], by(at.p[0], at.p[2])),
  });

export class Ground {
  readonly #land: Land | undefined;
  readonly #paint: Paint;
  readonly #uses: Uses;
  /** Steps that go down to the ground carry what stands on them. */
  readonly #steps: (Tread & { readonly back: Matrix4 })[] = [];

  constructor(land: Land | undefined, paint: Paint, uses: Uses) {
    this.#land = land;
    this.#paint = paint;
    this.#uses = uses;
  }

  /** How high the ground is at a place. */
  readonly at = (x: number, z: number): number => {
    let high = this.#land?.height(x, z) ?? 0;
    for (const { back, half, to, y } of this.#steps) {
      const p = new Vector3(x, 0, z).applyMatrix4(back);
      const isOn = Math.abs(p.x) < half && p.z > 0 && p.z < to;
      if (isOn) high = Math.max(high, y);
    }
    return high;
  };

  raise(treads: readonly Tread[]): void {
    for (const tread of treads) {
      this.#steps.push({ ...tread, back: tread.frame.clone().invert() });
    }
  }

  /** The lowest ground within `r` of a place. */
  #lowest(x: number, z: number, r: number): number {
    const about: readonly Vec3[] = [
      [0, 0, 0],
      [r, 0, 0],
      [-r, 0, 0],
      [0, 0, r],
      [0, 0, -r],
    ];
    return Math.min(...about.map(([a, , b]) => this.at(x + a, z + b)));
  }

  #moved(by: Rise, paintIt: () => void): void {
    const had = heldBy(this.#paint);
    const first = this.#uses.all.length;
    paintIt();
    moveAll(this.#paint, raising(by), had);
    this.#uses.moveFrom(first, raised(by));
  }

  /** Stands something stiff on the ground, `r` wide each way. No side of it hangs in the air. */
  stand(x: number, z: number, r: number, paintIt: () => void): void {
    const low = this.#lowest(x, z, r);
    this.#moved(() => low, paintIt);
  }

  /** Lays something that follows the ground: plants, a pile of logs, a line of washing. */
  follow(paintIt: () => void): void {
    this.#moved(this.at, paintIt);
  }

  /** The same for all of a paint of its own. */
  settle(own: Paint): void {
    moveAll(own, raising(this.at));
    own.placeAgain(own.placed.map(raised(this.at)));
  }

  /** Walls and steps go a good way into the ground. Where it lies deeper than that, they go down to it. */
  feet(): void {
    const reach: Moves = (of, i) => {
      const [x, y, z] = [of[i], of[i + 1], of[i + 2]] as [
        number,
        number,
        number,
      ];
      if (y <= -1.1) of[i + 1] = y + Math.min(0, this.at(x, z) - 0.3 - y);
    };
    moveNumbers(this.#paint.built.positions, 3, 0, reach);
    moveWashes(this.#paint, 0, reach);
  }
}
