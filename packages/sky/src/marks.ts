// The marks a brush leaves. `u` runs along the pull of the brush and `v`
// across it. Each mark keeps smaller copies, so tiny dabs stay clean.

import {
  type Draw,
  clamp,
  drawsOf,
  fbm,
  lerp,
  noise,
  smooth,
} from "./numbers.ts";

/** One size of a mark: `size` pixels square, cover from 0 to 1. */
interface Print {
  readonly size: number;
  readonly cover: Float32Array;
}

/** A mark at every size it is laid in, the largest first. */
export type Mark = readonly Print[];

const LARGEST = 128;
const SMALLEST = 4;

function halved({ size, cover }: Print): Print {
  const n = size / 2;
  const half = new Float32Array(n * n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const o = 2 * y * size + 2 * x;
      half[y * n + x] =
        ((cover[o] as number) +
          (cover[o + 1] as number) +
          (cover[o + size] as number) +
          (cover[o + size + 1] as number)) /
        4;
    }
  }
  return { size: n, cover: half };
}

function markOf(coverAt: (u: number, v: number) => number): Mark {
  const cover = new Float32Array(LARGEST * LARGEST);
  for (let y = 0; y < LARGEST; y++) {
    for (let x = 0; x < LARGEST; x++) {
      cover[y * LARGEST + x] = clamp(
        coverAt((x + 0.5) / LARGEST, (y + 0.5) / LARGEST),
      );
    }
  }
  let print: Print = { size: LARGEST, cover };
  const prints = [print];
  while (print.size > SMALLEST) {
    print = halved(print);
    prints.push(print);
  }
  return prints;
}

/** Passes from one bristle's number to the next one's. */
const amongBristles = (
  of: readonly number[],
  i: number,
  passed: number,
): number => lerp(of[i] as number, of[i + 1] as number, passed);

/** A flat brush pressed and lifted: solid where it lands, splayed bristles where it leaves. */
function bristles(seed: number, dry: number): Mark {
  const draw = drawsOf(seed);
  const k = 7 + Math.floor(draw() * 5);
  const eachOf = (numberOf: (draw: Draw) => number): number[] =>
    Array.from({ length: k + 2 }, () => numberOf(draw));
  const ends = eachOf((d) => 0.72 + 0.26 * d());
  const starts = eachOf((d) => 0.04 + 0.16 * d());
  const loads = eachOf((d) => 1 - dry * d());
  return markOf((u, v) => {
    const wide =
      0.5 *
      Math.pow(Math.sin(Math.PI * clamp(0.12 + u * 0.8)), 0.55) *
      (0.93 + 0.14 * noise(u * 4, 3, seed));
    const middle = 0.5 + 0.05 * Math.sin(u * 3 + seed);
    const d = Math.abs(v - middle) / wide;
    if (d > 1) return 0;
    const b = clamp(((v - middle) / wide) * 0.5 + 0.5) * k;
    const i = Math.floor(b);
    const passed = smooth(0.25, 0.75, b - i);
    const end = amongBristles(ends, i, passed) * (1 - 0.13 * d * d);
    const start = amongBristles(starts, i, passed) + 0.1 * d * d;
    const load = amongBristles(loads, i, passed);
    const hair = noise(v * 46, u * 2.2, seed + 9);
    return (
      smooth(1, 0.8, d) *
      smooth(start - 0.04, start + 0.1, u) *
      smooth(end, end - 0.26 - 0.16 * hair, u) *
      lerp(
        1,
        load * (0.45 + 0.9 * hair),
        smooth(0.15, 0.9, u) * (0.35 + 0.65 * dry),
      )
    );
  });
}

/** A pool of wet paint: soft, its edge wandering. */
function pool(seed: number, soft: number): Mark {
  return markOf((u, v) => {
    const x = u * 2 - 1;
    const y = v * 2 - 1;
    const d = Math.hypot(x, y) + 0.62 * (fbm(u * 2.6, v * 2.6, seed, 3) - 0.5);
    const edge = 0.66;
    return (
      smooth(edge + soft * 0.35, edge - soft * 0.65, d) *
      smooth(1, 0.8, Math.hypot(x, y)) *
      (0.86 + 0.28 * noise(u * 5, v * 5, seed + 8))
    );
  });
}

const several = (count: number, one: (i: number) => Mark): readonly Mark[] =>
  Array.from({ length: count }, (_, i) => one(i));

export interface Brushes {
  readonly wet: readonly Mark[];
  readonly dry: readonly Mark[];
  readonly pool: readonly Mark[];
}

export const brushes = (): Brushes => ({
  wet: several(10, (i) => bristles(100 + i, 0.12)),
  dry: several(12, (i) => bristles(200 + i, 0.85)),
  pool: several(10, (i) => pool(300 + i, 0.85)),
});
