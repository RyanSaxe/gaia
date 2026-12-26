// Places in frames. A frame says where a wall, a roof or a step stands, and which
// way it is turned. The z of a wall's frame points out of the wall.

import { type Vec3, dot } from "@gaia/numbers";
import { Matrix4, Quaternion, Vector3 } from "../three.ts";

/** A stretch along something. */
export type Run = readonly [from: number, to: number];

/** A frame at a place, turned about the upright axis. */
export const frameAt = (
  x: number,
  y: number,
  z: number,
  turn: number,
): Matrix4 => new Matrix4().makeRotationY(turn).setPosition(x, y, z);

/** A frame within another. */
export const within = (outer: Matrix4, ...inner: readonly Matrix4[]): Matrix4 =>
  inner.reduce((all, one) => all.multiply(one), outer.clone());

/** Where a point of a frame lies in the space round it. */
export const placeIn = (
  frame: Matrix4,
  x: number,
  y: number,
  z: number,
): Vec3 => new Vector3(x, y, z).applyMatrix4(frame).toArray();
/** The same for a direction, at unit length. */
export const wayIn = (frame: Matrix4, x: number, y: number, z: number): Vec3 =>
  new Vector3(x, y, z).transformDirection(frame).toArray();

/** The way out of a wall. */
export const outOf = (frame: Matrix4): Vec3 => wayIn(frame, 0, 0, 1);

export const lengthOf = (v: Vec3): number => Math.sqrt(dot(v, v));

/** The turn that brings one way to another. */
export const turnFrom = (from: Vec3, to: Vec3): Matrix4 =>
  new Matrix4().makeRotationFromQuaternion(
    new Quaternion().setFromUnitVectors(
      new Vector3(...from),
      new Vector3(...to),
    ),
  );

/** A line in `n` steps, from a function of the share of the way along. */
export const steps = <T>(n: number, at: (share: number) => T): T[] =>
  Array.from({ length: n + 1 }, (_, i) => at(i / n));
