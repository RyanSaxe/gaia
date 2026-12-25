// Turns of parts, reckoned by three.js as the page will reckon them, so what is
// painted here stands exactly where it is drawn.

import { type Vec3, cross, onto } from "@gaia/numbers";
import { Matrix4, Quaternion, Vector3 } from "../three.ts";
import type { Pose } from "./solids.ts";

/** A turn in space, as a quaternion. */
export type Turn = readonly [x: number, y: number, z: number, w: number];

const UP: Vec3 = [0, 1, 0];
const quaternion = (turn: Turn): Quaternion => new Quaternion(...turn);

/** Unit length. A zero vector stays as it is. */
export function normalized(a: Vec3): Vec3 {
  const by = 1 / (Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]) || 1);
  return [a[0] * by, a[1] * by, a[2] * by];
}

/** The turn that lays a part's floor on a face that looks along `n`, with the part's x toward `to`. */
export function lying(n: Vec3, to: Vec3): Turn {
  const x = onto(to, n, onto([0, 0, 1], n));
  const z = cross(x, n);
  const basis = new Matrix4().makeBasis(
    new Vector3(...x),
    new Vector3(...n),
    new Vector3(...z),
  );
  const q = new Quaternion().setFromRotationMatrix(basis);
  return [q.x, q.y, q.z, q.w];
}

/** The turn that takes one way to another. */
export const between = (from: Vec3, to: Vec3): Turn =>
  new Quaternion()
    .setFromUnitVectors(new Vector3(...from), new Vector3(...to))
    .toArray();

/** A turn after another. */
export const after = (second: Turn, first: Turn): Turn =>
  quaternion(second).multiply(quaternion(first)).toArray();

/** Where a way leads once it is turned. */
export const turned = (a: Vec3, turn: Turn): Vec3 =>
  new Vector3(...a).applyQuaternion(quaternion(turn)).toArray();

/** The turn of what stands on ground that faces `n`: `yaw` about itself, then tipped with the ground. */
export const tipped = (n: Vec3, yaw: number): Turn =>
  after(
    between(UP, n),
    new Quaternion().setFromAxisAngle(new Vector3(...UP), yaw).toArray(),
  );

/** The pose of a piece at a place, its own three axes laid along these ways. */
export const poseOf = (x: Vec3, y: Vec3, z: Vec3, at: Vec3): Pose =>
  new Matrix4()
    .makeBasis(new Vector3(...x), new Vector3(...y), new Vector3(...z))
    .setPosition(...at);

/** A yaw that brings a part's x to the level direction `to`. */
export const toward = (to: Vec3): number => Math.atan2(-to[2], to[0]);
