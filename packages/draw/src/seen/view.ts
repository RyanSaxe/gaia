// One look round: a camera, and what stands before its horizon.

import { type Box, ballOf } from "@gaia/pieces";
import { type Camera, type Planes, isInside } from "../view/camera.ts";
import type { Bounds } from "./facts.ts";
import type { Horizon } from "./horizon.ts";

export interface View {
  readonly camera: Camera;
  readonly horizon: Horizon;
}

/** A ball round something that lies still, and how high it reaches. */
export interface Ball {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly radius: number;
  readonly top: number;
}

/** Meters that a ball is wider than what is in it. */
const SPARE = 2;

export function ballRound(bounds: Bounds): Ball {
  const [x, y, z, radius] = ballOf(bounds, SPARE);
  return { x, y, z, radius, top: bounds.high[1] };
}

/** Whether any of a ball may be seen. */
export const isBallSeen = (
  { camera, horizon }: View,
  { x, y, z, radius, top }: Ball,
): boolean =>
  isInside(camera.planes, x, y, z, radius) && !horizon.hides(x, top, z, radius);

/** Whether any of a box may be in the picture. */
export function isBoxInside(planes: Planes, { low, high }: Box): boolean {
  for (let i = 0; i < planes.length; i += 4) {
    const a = planes[i] as number;
    const b = planes[i + 1] as number;
    const c = planes[i + 2] as number;
    const off =
      a * (a >= 0 ? high[0] : low[0]) +
      b * (b >= 0 ? high[1] : low[1]) +
      c * (c >= 0 ? high[2] : low[2]) +
      (planes[i + 3] as number);
    if (off < 0) return false;
  }
  return true;
}

/** Whether all of a box is in the picture. */
export function isBoxWhole(planes: Planes, { low, high }: Box): boolean {
  for (let i = 0; i < planes.length; i += 4) {
    const a = planes[i] as number;
    const b = planes[i + 1] as number;
    const c = planes[i + 2] as number;
    const off =
      a * (a >= 0 ? low[0] : high[0]) +
      b * (b >= 0 ? low[1] : high[1]) +
      c * (c >= 0 ? low[2] : high[2]) +
      (planes[i + 3] as number);
    if (off < 0) return false;
  }
  return true;
}

/** Whether any of a box may be seen. */
export function isBoxSeen({ camera, horizon }: View, box: Box): boolean {
  if (!isBoxInside(camera.planes, box)) return false;
  const { low, high } = box;
  const x = (low[0] + high[0]) * 0.5;
  const z = (low[2] + high[2]) * 0.5;
  const [dx, dz] = [high[0] - x, high[2] - z];
  return !horizon.hides(x, high[1], z, Math.sqrt(dx * dx + dz * dz));
}
