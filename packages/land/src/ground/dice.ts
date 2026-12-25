// Random numbers that belong to a place in the world and not to a square, so a square
// can be cut anywhere, and the squares themselves.

import { drawsFrom, smooth } from "@gaia/numbers";
import type { Draw, Near } from "../relief/stones.ts";

/** Scrambles the bits of a whole number. */
function mixed(start: number): number {
  let h = start;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return h ^ (h >>> 15);
}

/** The dice of the plot (i, j), others for every `salt`. */
export const dice = (seed: number, i: number, j: number, salt: number): Draw =>
  drawsFrom(
    mixed(
      (Math.imul(i, 374761393) +
        Math.imul(j, 668265263) +
        Math.imul(salt + 1, 0x5bd1e995) +
        Math.imul(seed, 1597334677)) |
        0,
    ),
  );

/** A square of the world, by its middle. */
export interface Square {
  readonly x: number;
  readonly z: number;
  readonly size: number;
  readonly detail: Near;
}

export const isIn = (q: Square, x: number, z: number): boolean =>
  x >= q.x - q.size / 2 &&
  x < q.x + q.size / 2 &&
  z >= q.z - q.size / 2 &&
  z < q.z + q.size / 2;

/** Visits every plot of `gap` meters that touches a square with `reach` meters about it. */
export function eachPlot(
  q: Square,
  reach: number,
  gap: number,
  visit: (i: number, j: number) => void,
): void {
  const h = q.size / 2 + reach;
  for (let j = Math.floor((q.z - h) / gap); j * gap < q.z + h; j++) {
    for (let i = Math.floor((q.x - h) / gap); i * gap < q.x + h; i++) {
      visit(i, j);
    }
  }
}

type Visit = (x: number, z: number, draw: Draw) => void;

/** One loose point in every plot of `gap` meters that falls in the square. */
export function scattered(
  q: Square,
  seed: number,
  gap: number,
  salt: number,
  visit: Visit,
): void {
  eachPlot(q, 0, gap, (i, j) => {
    const draw = dice(seed, i, j, salt);
    const x = (i + draw()) * gap;
    const z = (j + draw()) * gap;
    if (isIn(q, x, z)) visit(x, z, draw);
  });
}

/** The middles of companies of plants. A company may reach into the squares round it, so all of its plants are thrown and each square keeps its own. */
export function gathered(
  q: Square,
  seed: number,
  gap: number,
  reach: number,
  salt: number,
  visit: Visit,
): void {
  eachPlot(q, reach, gap, (i, j) => {
    const draw = dice(seed, i, j, salt);
    visit((i + draw()) * gap, (j + draw()) * gap, draw);
  });
}

/** Which tussock a point belongs to. Tussocks fill the ground like cobbles. */
export interface Clump {
  /** 0 where it meets its neighbors to 1 in its middle. */
  readonly heart: number;
  /** From its middle to the point, in its own size. */
  readonly dx: number;
  readonly dz: number;
  /** Its own roll, 0 to 1. */
  readonly key: number;
}

/** The tussock at a point, of those about `size` meters across. */
export function clumpAt(
  x: number,
  z: number,
  size: number,
  seed: number,
): Clump {
  const u = x / size;
  const v = z / size;
  const i0 = Math.floor(u);
  const j0 = Math.floor(v);
  let one = 9;
  let two = 9;
  let [dx, dz, key] = [0, 0, 0];
  for (let j = j0 - 1; j <= j0 + 1; j++) {
    for (let i = i0 - 1; i <= i0 + 1; i++) {
      const h = mixed(
        (Math.imul(i, 374761393) +
          Math.imul(j, 668265263) +
          Math.imul(seed, 1597334677)) |
          0,
      );
      const a = u - i - 0.1 - 0.8 * ((h & 1023) / 1023);
      const b = v - j - 0.1 - 0.8 * (((h >>> 10) & 1023) / 1023);
      const d = Math.hypot(a, b);
      if (d < one) {
        two = one;
        one = d;
        dx = a;
        dz = b;
        key = ((h >>> 20) & 1023) / 1023;
      } else if (d < two) two = d;
    }
  }
  return { heart: smooth(0, 0.62, two - one), dx, dz, key };
}
