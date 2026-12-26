export const TAU = Math.PI * 2;

export const clamp = (x: number, a = 0, b = 1): number =>
  Math.min(b, Math.max(a, x));

export const lerp = (a: number, b: number, t: number): number =>
  a + (b - a) * t;

/** Eases from 0 at `a` to 1 at `b`. `a` may be the larger, which eases the other way. */
export function smooth(a: number, b: number, x: number): number {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

export const totalOf = (of: readonly number[]): number =>
  of.reduce((sum, x) => sum + x, 0);
