// Moss on wood as one soft mantle. It rises from the roots up the side the sun
// never reaches and ends in one ragged edge, with nothing sprinkled beyond it.

import { type Vec3, dot, fbm, noise, smooth } from "@gaia/numbers";
import type { Limb } from "../limb.ts";
import { scatter } from "../scatter.ts";
import { areaOf } from "./bark.ts";
import { type Growth } from "./growth.ts";
import { PUFFS, TUFTS, mossPatch } from "./patches.ts";
import { SUN_SIDE } from "../beds/chance.ts";

interface Mossy {
  /** About how many marks to spend. */
  readonly n: number;
  readonly seed: number;
  readonly size: number;
  /** 0 a trace, 1 a green sleeve. */
  readonly deep: number;
  /** Whether it lies along the back of a log instead. */
  readonly isLying?: boolean;
  /** Half the thickness of the wood. */
  readonly girth: number;
  /** Where it may grow at all. */
  readonly within?: (p: Vec3) => boolean;
}

/** How far inside the mantle a place lies: 0 at its edge. */
function insideOf({
  seed,
  size,
  deep,
  isLying = false,
  girth,
}: Mossy): (p: Vec3, n: Vec3) => number {
  const wide = Math.max(0.4, girth);
  return ([x, y, z], n) => {
    const wave =
      fbm(
        ((x * 0.9) / wide) * 0.5 + seed,
        ((z * 0.9) / wide) * 0.5 + y * 0.35,
        2,
      ) - 0.5;
    const ragged = 0.07 * (noise(x * 7 + seed, y * 3 + z * 7) - 0.5);
    if (isLying) return smooth(-0.15, 0.85, n[1]) - 0.5 + 0.9 * wave + ragged;
    const shade = smooth(-0.45, 0.75, -dot(n, SUN_SIDE));
    const high =
      size * (0.16 + (0.35 + 2.1 * deep) * shade ** 1.5 * (1 + 1.6 * wave));
    return (high - y) / Math.max(0.3, 0.5 * high) + ragged - 0.1;
  };
}

const lightAt = ([x, y, z]: Vec3, n: Vec3): number =>
  0.08 * smooth(-0.3, 0.9, n[1]) +
  0.12 * (fbm(x * 1.6 + 5, z * 1.6 + y * 1.2, 2) - 0.5);

export function mossy(of: Growth, { surface }: Limb, asked: Mossy): void {
  const { n: many, seed, size, girth, within } = asked;
  const inside = insideOf(asked);
  const depthAt = (p: Vec3, n: Vec3): number =>
    within === undefined || within(p) ? inside(p, n) : -1;
  // The strokes go to the mantle alone, so it is first measured.
  const area = areaOf(surface);
  let seen = 0;
  let held = 0;
  scatter(surface, 500 / Math.max(0.05, area), seed + 1, (p, n) => {
    seen++;
    if (depthAt(p, n) > 0) held++;
  });
  if (held === 0) return;
  const cover = (area * held) / seen;
  const wide = Math.min(0.2, 0.2 * size, girth * 0.34);
  const per = Math.min(many / cover, 1100);
  const thick = Math.min(0.55, 9 / (wide * wide * 2.4) / per);
  scatter(surface, (per * thick) / PUFFS, seed, (p, n, draw) => {
    const d = depthAt(p, n);
    if (d <= 0) return;
    const soft = 0.55 + 0.45 * smooth(0, 0.5, d);
    mossPatch(of, draw, "puffs", {
      p,
      out: n,
      wide: 0.6 * wide * soft,
      mark: wide * soft,
      tone: -0.115 + lightAt(p, n),
      full: 1,
    });
  });
  // Fine tufts only where the stain is deep, and close to it in value. A patch is never so wide that its edge stands off the round of the wood.
  const fine = per * (1 - thick) * 0.85;
  const reach = Math.min(
    1.15 * Math.sqrt(TUFTS / (Math.PI * fine)),
    0.4 * girth,
  );
  const holds = Math.min(TUFTS, (fine * Math.PI * reach ** 2) / 1.3);
  if (holds < 1) return;
  scatter(surface, fine / holds, seed + 2, (p, n, draw) => {
    const full = smooth(0.35, 0.9, depthAt(p, n));
    if (full * holds < 1) return;
    mossPatch(of, draw, "tufts", {
      p,
      out: n,
      wide: reach,
      mark: 1,
      tone: -0.125 + lightAt(p, n),
      full: (full * holds) / TUFTS,
    });
  });
}
