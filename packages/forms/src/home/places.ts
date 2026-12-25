// Places along the foot of the walls, and which of them are taken.

import { type Vec3, oneOf } from "@gaia/numbers";
import type { Draw } from "../beds/chance.ts";
import type { Matrix4 } from "../three.ts";
import type { Spot } from "./openings.ts";
import type { Site } from "./site.ts";
import { frameAt, placeIn, within } from "./space.ts";
import type { Wall } from "./walls.ts";

/** A place that something has, with a frame a little before the wall. */
export interface Claim extends Spot {
  readonly frame: Matrix4;
}

export class Places {
  readonly #site: Site;
  readonly #taken: (Spot & { readonly wide: number })[] = [];

  constructor(site: Site) {
    this.#site = site;
  }

  /** Whether a point lies on the porch, or no more than `margin` beside it. */
  isInPorch([x, , z]: Vec3, margin: number): boolean {
    const { porch } = this.#site.plan;
    return (
      porch !== undefined &&
      x > porch.x0 - margin &&
      x < porch.x1 + margin &&
      z > porch.back - margin &&
      z < porch.front + margin
    );
  }

  /** How far a point is from the ground a person needs before the door, `out` meters before it. */
  fromDoor([x, , z]: Vec3, out: number): number {
    const { door } = this.#site.plan;
    return Math.hypot(x - door.x, z - door.z - out);
  }

  take(wall: Wall, x: number, wide: number): void {
    this.#taken.push({ wall, x, wide });
  }

  /** Whether something stands within `far` of a place, beyond its own width. */
  isTaken(wall: Wall, x: number, far: number): boolean {
    return this.#taken.some(
      (o) => o.wall === wall && Math.abs(o.x - x) < o.wide / 2 + far,
    );
  }

  /** The free places along a wall for something `wide`. */
  along(wall: Wall, wide: number, step = 0.4): number[] {
    const out: number[] = [];
    const end = wall.w / 2 - wide / 2 - 0.2;
    for (let x = -wall.w / 2 + wide / 2 + 0.2; x <= end; x += step) {
      if (this.#isFree(wall, x, wide)) out.push(x);
    }
    return out;
  }

  #isFree(wall: Wall, x: number, wide: number): boolean {
    const site = this.#site;
    const isBeforeDoor = site
      .holesIn(wall)
      .some((o) => o.isDoor && Math.abs(o.x - x) < o.w / 2 + wide / 2 + 0.15);
    if (isBeforeDoor) return false;
    const isHidden = [-0.5, 0, 0.5].some((d) =>
      site.hides(placeIn(wall.frame, x + d * wide, 0.5, 0.45), undefined, 0.1),
    );
    if (isHidden) return false;
    const p = placeIn(wall.frame, x, 0, 0.5);
    if (this.#isAtPorch(p, wide)) return false;
    if (this.fromDoor(p, 0.9) < 1.1 + wide / 2) return false;
    return !this.#isAtShed(p, wide) && !this.isTaken(wall, x, wide / 2);
  }

  #isAtPorch([x, , z]: Vec3, wide: number): boolean {
    const { porch } = this.#site.plan;
    return (
      porch !== undefined &&
      x > porch.x0 - wide / 2 &&
      x < porch.x1 + wide / 2 &&
      z > porch.back - 0.1 &&
      z < porch.front + 0.7
    );
  }

  /** Whether a store or a glasshouse stands there. */
  #isAtShed([x, , z]: Vec3, wide: number): boolean {
    return this.#site.plan.volumes.some(
      (v) =>
        (v.skin === "posts" || v.skin === "glass") &&
        v.covers(x, z, 0.3 + wide / 2),
    );
  }

  #isLevel(wall: Wall, x: number, wide: number): boolean {
    const heights = [-0.5, 0, 0.5].map((k) => {
      const p = placeIn(wall.frame, x + k * wide, 0, 0.4);
      return this.#site.ground.at(p[0], p[2]);
    });
    return Math.max(...heights) - Math.min(...heights) < 0.15;
  }

  /** Takes a free place on one of the walls, if there is any. Nobody sets things down on a slope while there is a level place. */
  claim(walls: readonly Wall[], wide: number, draw: Draw): Claim | undefined {
    for (let i = 0; i < 24; i++) {
      const wall = walls[Math.trunc(draw() * walls.length)];
      if (wall === undefined) return undefined;
      const all = this.along(wall, wide);
      const level = all.filter((a) => this.#isLevel(wall, a, wide));
      const free = level.length > 0 || i < 12 ? level : all;
      if (free.length === 0) continue;
      const x = oneOf(free, draw);
      this.take(wall, x, wide);
      return { wall, x, frame: within(wall.frame, frameAt(x, 0, 0.1, 0)) };
    }
    return undefined;
  }
}
