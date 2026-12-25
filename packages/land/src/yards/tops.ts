// How high painted things stand over the ground, read from their wood, stone and
// surfaces on squares of 0.3 m.

import type { Paint } from "@gaia/forms";

const SIDE = 0.3;
const idOf = (i: number, j: number): number => (i + 32768) * 65536 + j + 32768;

export function topsOf(
  { wood, built, washes }: Paint,
  height: (x: number, z: number) => number,
): (x: number, z: number) => number {
  const tops = new Map<number, number>();
  const mark = (x: number, y: number, z: number): void => {
    const id = idOf(Math.floor(x / SIDE), Math.floor(z / SIDE));
    const h = y - height(x, z);
    if (h > (tops.get(id) ?? 0)) tops.set(id, h);
  };
  /** Marks a side of a triangle in steps no longer than a square. Whoever reads the tops looks at the squares around as well. */
  const side = (of: ArrayLike<number>, a: number, b: number): void => {
    const at = (k: number): number => of[k] as number;
    const long = Math.hypot(at(a) - at(b), at(a + 2) - at(b + 2));
    const n = Math.max(1, Math.ceil(long / SIDE));
    for (let k = 0; k < n; k++) {
      const on = (o: number): number =>
        at(a + o) + ((at(b + o) - at(a + o)) * k) / n;
      mark(on(0), on(1), on(2));
    }
  };
  for (const { positions } of [wood, built]) {
    for (let i = 0; i + 8 < positions.length; i += 9) {
      side(positions, i, i + 3);
      side(positions, i + 3, i + 6);
      side(positions, i + 6, i);
    }
  }
  for (const { mesh } of washes) {
    for (let i = 0; i < mesh.positions.length; i += 3) {
      const at = (o: number): number =>
        Math.fround(mesh.positions[i + o] as number);
      mark(at(0), at(1), at(2));
    }
  }
  return (x, z) => {
    const i = Math.floor(x / SIDE);
    const j = Math.floor(z / SIDE);
    let top = 0;
    for (let b = -1; b <= 1; b++) {
      for (let a = -1; a <= 1; a++) {
        top = Math.max(top, tops.get(idOf(i + a, j + b)) ?? 0);
      }
    }
    return top;
  };
}
