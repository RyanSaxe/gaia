// The lean of the ground in one number, as every stand keeps it and shaders read it:
// 0 where a thing stands upright, and else 1 and the slope toward x and toward z, each
// in steps of a five hundredth from the steepest descent on.

import { clamp } from "./math.ts";

export type Slope = readonly [x: number, z: number];

/** Nothing leans more than this, in meters to the meter. */
export const STEEPEST = 0.5;
const STEPS = 500;
const HALF = STEEPEST * STEPS;
const ROW = 1024;

const stepOf = (v: number): number =>
  Math.round(clamp(v, -STEEPEST, STEEPEST) * STEPS) + HALF;

export const packSlope = ([x, z]: Slope): number =>
  x === 0 && z === 0 ? 0 : 1 + stepOf(x) + stepOf(z) * ROW;

export function slopeOf(packed: number): Slope {
  if (packed === 0) return [0, 0];
  const code = packed - 1;
  return [
    ((code % ROW) - HALF) * 0.002,
    (Math.floor(code / ROW) - HALF) * 0.002,
  ];
}
