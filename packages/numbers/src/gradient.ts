// Smooth noise about zero, from slopes that a seed draws. The same seed and point always
// give the same value, on every thread and machine.

function hash(seed: number, x: number, z: number): number {
  let h = (seed ^ Math.imul(x, 0x27d4eb2d) ^ Math.imul(z, 0x165667b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

const GX = [1, -1, 1, -1, Math.SQRT2, -Math.SQRT2, 0, 0];
const GZ = [1, 1, -1, -1, 0, 0, Math.SQRT2, -Math.SQRT2];

/** Gradient noise, about -1..1. */
export function gradientNoise(seed: number, x: number, z: number): number {
  const x0 = Math.floor(x);
  const z0 = Math.floor(z);
  const fx = x - x0;
  const fz = z - z0;
  const fx1 = fx - 1;
  const fz1 = fz - 1;
  const h00 = hash(seed, x0, z0) & 7;
  const h10 = hash(seed, x0 + 1, z0) & 7;
  const h01 = hash(seed, x0, z0 + 1) & 7;
  const h11 = hash(seed, x0 + 1, z0 + 1) & 7;
  const c00 = (GX[h00] as number) * fx + (GZ[h00] as number) * fz;
  const c10 = (GX[h10] as number) * fx1 + (GZ[h10] as number) * fz;
  const c01 = (GX[h01] as number) * fx + (GZ[h01] as number) * fz1;
  const c11 = (GX[h11] as number) * fx1 + (GZ[h11] as number) * fz1;
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const uz = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const a = c00 + (c10 - c00) * ux;
  const b = c01 + (c11 - c01) * ux;
  return (a + (b - a) * uz) * 1.25;
}

/** Fractal sum of gradient noise, normalized to about -1..1. */
export function seededFbm(
  seed: number,
  x: number,
  z: number,
  octaves: number,
  gain: number,
): number {
  let sum = 0;
  let amp = 1;
  let norm = 0;
  let f = 1;
  for (let i = 0; i < octaves; i++) {
    sum +=
      amp * gradientNoise(seed + i * 1013, x * f + i * 17.3, z * f - i * 9.1);
    norm += amp;
    amp *= gain;
    f *= 2.03;
  }
  return sum / norm;
}
