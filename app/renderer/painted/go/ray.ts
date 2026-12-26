// What a person points at lies on a ray from their eye through a spot of the picture.

import type { Camera } from "@gaia/draw";
import type { Vec3 } from "@gaia/numbers";

export interface Ray {
  readonly from: Vec3;
  /** One meter long. */
  readonly along: Vec3;
}

/** A spot of the picture, from 0 to 1 from the upper left. */
export interface PictureSpot {
  readonly x: number;
  readonly y: number;
}

export function rayThrough(
  { eye, lens }: Pick<Camera, "eye" | "lens">,
  { x, y }: PictureSpot,
): Ray {
  const up = Math.tan(lens.upright / 2);
  const a = ((2 * x - 1) * up * lens.width) / lens.height;
  const b = (1 - 2 * y) * up;
  const [cy, sy] = [Math.cos(eye.yaw), Math.sin(eye.yaw)];
  const [cp, sp] = [Math.cos(eye.pitch), Math.sin(eye.pitch)];
  const ahead = cp - b * sp;
  const [dx, dy, dz] = [a * cy - ahead * sy, sp + b * cp, -a * sy - ahead * cy];
  const long = Math.hypot(dx, dy, dz);
  return { from: eye.at, along: [dx / long, dy / long, dz / long] };
}

export const pointAt = ({ from, along }: Ray, far: number): Vec3 => [
  from[0] + along[0] * far,
  from[1] + along[1] * far,
  from[2] + along[2] * far,
];

/** How far away a ray meets the ground, or `reach` when it does not. */
export function toGround(
  ray: Ray,
  ground: (x: number, z: number) => number,
  reach: number,
): number {
  const isAbove = (far: number): boolean => {
    const [x, y, z] = pointAt(ray, far);
    return y > ground(x, z);
  };
  let near = 0;
  for (let far = 0.5; far < reach; far += Math.max(0.5, far * 0.03)) {
    if (!isAbove(far)) return between(near, far, isAbove);
    near = far;
  }
  return reach;
}

function between(
  above: number,
  below: number,
  isAbove: (far: number) => boolean,
): number {
  let [near, far] = [above, below];
  for (let i = 0; i < 12; i++) {
    const middle = (near + far) / 2;
    if (isAbove(middle)) near = middle;
    else far = middle;
  }
  return far;
}
