// Numbers in fewer bits, as the graphics chip reads them.

import { type Vec3, clamp } from "@gaia/numbers";

const float = new Float32Array(1);
const word = new Uint32Array(float.buffer);

/** A number in 16 bits, rounded to the nearest. What is too large becomes the largest there is. */
export function toHalf(value: number): number {
  float[0] = value;
  const x = word[0] as number;
  const sign = (x >>> 16) & 0x8000;
  const exponent = ((x >>> 23) & 0xff) - 112;
  const rest = x & 0x7fffff;
  if (exponent <= 0) {
    if (exponent < -10) return sign;
    return sign | ((((rest | 0x800000) >>> (1 - exponent)) + 0x1000) >>> 13);
  }
  if (exponent >= 31) return sign | 0x7bff;
  return sign | (exponent << 10) | ((rest + 0x1000) >>> 13);
}

/** The same for a number above 0, cut off instead of rounded. */
export function toHalfDown(value: number): number {
  float[0] = value;
  const x = word[0] as number;
  const exponent = ((x >>> 23) & 0xff) - 112;
  return exponent <= 0 ? 0 : (exponent << 10) | ((x & 0x7fffff) >>> 13);
}

/** The number that 16 bits stand for. */
export function fromHalf(half: number): number {
  const sign = (half & 0x8000) === 0 ? 1 : -1;
  const exponent = (half >> 10) & 31;
  const rest = half & 1023;
  return exponent === 0
    ? sign * 2 ** -14 * (rest / 1024)
    : sign * 2 ** (exponent - 15) * (1 + rest / 1024);
}

/** A share from 0 to 1 in whole steps. */
export const stepsOf = (share: number, most: number): number =>
  Math.round(clamp(share) * most);

/** A number from -1 to 1 in a signed byte. */
export const toSigned = (value: number): number =>
  clamp(Math.round(value * 127), -127, 127);

export const toByte = (value: number): number =>
  clamp(Math.round(value), 0, 255);

const sign = (v: number): number => (v >= 0 ? 1 : -1);

/** Folds the lower half of an octahedron up beside its upper half. `x` and `y` are two of the shares of a direction, and `up` its third. */
export function folded(
  x: number,
  y: number,
  up: number,
): readonly [x: number, y: number] {
  if (up >= 0) return [x, y];
  return [(1 - Math.abs(y)) * sign(x), (1 - Math.abs(x)) * sign(y)];
}

/** A direction in 16 bits: a place on an unfolded octahedron, a byte each way. */
export function wayCode([x, y, z]: Vec3): number {
  const l = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
  const [a, b] = folded(x / l, z / l, y);
  return toByte((a * 0.5 + 0.5) * 255) | (toByte((b * 0.5 + 0.5) * 255) << 8);
}

/** The way that two signed bytes say, at unit length: a place on an octahedron whose lower half is folded up. */
export function wayFrom(a: number, b: number): Vec3 {
  let x = Math.max(-1, a / 127);
  let z = Math.max(-1, b / 127);
  const y = 1 - Math.abs(x) - Math.abs(z);
  if (y < 0) {
    x += x >= 0 ? y : -y;
    z += z >= 0 ? y : -y;
  }
  const long = Math.hypot(x, y, z) || 1;
  return [x / long, y / long, z / long];
}

/** A size in a byte, 24 steps to a doubling, from two millimeters. */
export const sizeCode = (size: number): number =>
  size <= 0 ? 0 : clamp(Math.round(24 * Math.log2(size / 0.002)), 1, 255);
/** The largest size that can be said so. */
export const LARGEST = 0.002 * 2 ** (255 / 24);

/** Which of some steps lies nearest to a number. */
export const nearestIn = (steps: readonly number[], v: number): number =>
  steps.reduce(
    (best, step, i) =>
      Math.abs(step - v) < Math.abs((steps[best] as number) - v) ? i : best,
    0,
  );
