// What the volumes of a home hide from each other, so nothing is painted that
// nobody can see.

import type { Vec3 } from "@gaia/numbers";
import { Vector3 } from "../three.ts";
import { type Ruin, type Ruins, WHOLE } from "./decay.ts";
import { placeIn } from "./space.ts";
import type { Volume } from "./volumes.ts";

/** A volume and a circle round it, for a quick no. */
interface Ringed {
  readonly v: Volume;
  readonly ruin: Ruin;
  readonly x: number;
  readonly z: number;
  readonly radius: number;
}

function ringed(v: Volume, ruin: Ruin): Ringed {
  const [x, , z] = placeIn(v.frame, v.round ? 0 : v.cx, 0, 0);
  const radius = v.round ? v.radius : Math.hypot(v.w, v.l) / 2;
  return { v, ruin, x, z, radius };
}

const isBeyond = (
  { v, x, z, radius }: Ringed,
  p: Vec3,
  margin: number,
): boolean =>
  p[1] > v.top || (p[0] - x) ** 2 + (p[2] - z) ** 2 > (radius + margin) ** 2;

/** Whether a volume with this ruin hides nothing at a height. A roof that has gone hides nothing, nor the ground under a turret. */
const isOpenAt = (
  { v, ruin }: Ringed,
  y: number,
  self: Volume | undefined,
): boolean =>
  (v.round && v.hangs && y < v.from) ||
  (ruin.gone > 0.9 && y > v.h) ||
  // A tower stands whole among fallen rooms.
  (ruin.broke > 0 && self !== undefined && self.isTower);

export class Shell {
  readonly #ruins: Ruins;
  readonly #all: readonly Ringed[];
  readonly #solid: readonly Ringed[];
  readonly #q = new Vector3();

  constructor(volumes: readonly Volume[], ruins: Ruins) {
    this.#ruins = ruins;
    this.#all = volumes.map((v) => ringed(v, this.ruinOf(v)));
    this.#solid = this.#all.filter(
      ({ v }) => v.skin !== "posts" && v.skin !== "glass",
    );
  }

  ruinOf(v: Volume): Ruin {
    return this.#ruins.get(v) ?? WHOLE;
  }

  /** Whether a volume other than `self` swallows a point, or comes within `margin` of it. */
  hides(p: Vec3, self?: Volume, margin = -0.03): boolean {
    const q = this.#q;
    return this.#solid.some((ring) => {
      const { v } = ring;
      if (v === self || isBeyond(ring, p, Math.max(0, margin) * 1.5)) {
        return false;
      }
      q.set(...p).applyMatrix4(v.back);
      if (isOpenAt(ring, q.y, self)) return false;
      return v.within(q.x, q.z, margin) && q.y < v.roofY(q.x, q.z) - 0.05;
    });
  }

  /** Whether a point lies beneath the overhang of another roof, where an eave has run in under it and nothing grows. */
  shelters(p: Vec3, self?: Volume): boolean {
    const q = this.#q;
    return this.#all.some((ring) => {
      const { v, ruin } = ring;
      if (v === self || !v.hasOwnRoof || ruin.gone > 0.8) return false;
      if (isBeyond(ring, p, 2)) return false;
      q.set(...p).applyMatrix4(v.back);
      return q.y < v.roofY(q.x, q.z) - 0.3;
    });
  }
}
