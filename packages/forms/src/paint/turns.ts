// Turns of parts, reckoned by three.js as the page will reckon them, so what is
// painted here stands exactly where it is drawn.

import { type Vec3, cross, onto } from "@gaia/numbers";
import { Matrix4, Quaternion, Vector3 } from "../three.ts";

/** A turn in space, as a quaternion. */
export type Turn = readonly [x: number, y: number, z: number, w: number];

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

/** A yaw that brings a part's x to the level direction `to`. */
export const toward = (to: Vec3): number => Math.atan2(-to[2], to[0]);
