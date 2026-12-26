// How parts are turned to lie on walls and roofs.

import { UP } from "../beds/chance.ts";
import { type Vec3, clamp } from "@gaia/numbers";
import type { Turn } from "../paint/turns.ts";
import { Matrix4, Quaternion, Vector3 } from "../three.ts";
import { TILT } from "./foliage.ts";
import { OUT, RIGHT } from "./laying.ts";

const about = (axis: Vec3, angle: number): Quaternion =>
  new Quaternion().setFromAxisAngle(new Vector3(...axis), angle);

const turning = (x: Vector3, z: Vector3): Quaternion =>
  new Quaternion().setFromRotationMatrix(
    new Matrix4().makeBasis(x, new Vector3().crossVectors(z, x), z),
  );

/** The way across a surface that faces `n`, on the level. */
const levelOn = (n: Vec3): Vector3 =>
  Math.abs(n[1]) > 0.999
    ? new Vector3(1, 0, 0)
    : new Vector3(n[2], 0, -n[0]).normalize();

/** A turn that takes the x and z of a part to these two, which must be square to each other. */
export const oriented = (x: Vec3, z: Vec3): Turn =>
  turning(new Vector3(...x), new Vector3(...z)).toArray();

/** A turn that lays a part on a surface that faces `n`, its y as far up as the surface allows, and then spins it there. */
export const facing = (n: Vec3, spin = 0): Turn =>
  turning(levelOn(n), new Vector3(...n))
    .multiply(about(OUT, spin))
    .toArray();

/** Stands a part that is painted on a slope upon another slope. */
export const sloped = (n: Vec3): Turn =>
  about(UP, Math.atan2(n[0], n[2]))
    .multiply(about(RIGHT, Math.acos(clamp(n[1], -1, 1)) - TILT))
    .toArray();

/** The two ways across a surface that faces `n`: on the level, and up it. */
export function acrossOn(n: Vec3): readonly [Vec3, Vec3] {
  const x = levelOn(n);
  const y = new Vector3().crossVectors(new Vector3(...n), x);
  return [x.toArray(), y.toArray()];
}
