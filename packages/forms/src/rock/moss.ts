// How moss lies over a stone: one mantle that comes down from the top and the
// shaded side, and a skirt that climbs from the damp earth in some places and
// hardly shows in others, so no stone wears a belt.

import { type Vec3, clamp, dot, fbm3, smooth, sub } from "@gaia/numbers";
import type { Known } from "./worn.ts";

export interface Mantle {
  /** How far it has come, about -0.5 to 0.9. */
  readonly reach: number;
  /** How far its skirt climbs, as a share of the stone's height. */
  readonly foot: number;
  /** The top it hangs from at a place, and how far down that is from there. */
  readonly crest: (p: Vec3, k: Known) => readonly [top: number, tall: number];
  /** Meters from one of its tongues to the next. */
  readonly size: number;
  readonly seed: number;
  /** Meters it swells over the stone. */
  readonly plump: number;
}

/** The value of moss in the sun and in shade, before its own form is counted in. */
export const MOSS = { sun: 0.62, shade: 0.35 } as const;

/** The way from the sun, where a stone stays damp. */
const SHADE: Vec3 = [0.74, 0, -0.67];

/** Above zero there is moss, and the number grows toward the heart of the mantle. Only its border is left to chance. The dry side of any stone of size stays bare, or a ruin turns to green clay. */
export function mantled(
  { reach, foot, crest, size, seed: o }: Mantle,
  k: Known,
  p: Vec3,
  n: Vec3,
  joint: number,
): number {
  const f = 1.5 / size;
  const [top, tall] = crest(p, k);
  const drop = clamp((top - p[1]) / tall, 0, 1.2);
  const side = (0.5 * dot(sub(p, k.at), SHADE)) / k.r + 0.5 * dot(n, SHADE);
  const up = smooth(0.32, 0.82, n[1]);
  // Tongues run straight down, because the noise that shapes them does not know how high it is.
  const tongue = fbm3(p[0] * f + o, p[1] * f * 0.25, p[2] * f, 2) - 0.5;
  const torn = fbm3(p[0] * f * 5 + o, p[1] * f * 4, p[2] * f * 5, 2) - 0.5;
  const dry =
    k.r > 0.35 ? 0.35 * smooth(0.25, 0.75, -dot(n, SHADE) + 0.35 * tongue) : 0;
  const over =
    reach +
    0.36 * side +
    0.62 * up -
    0.85 * drop +
    0.82 * tongue +
    0.18 * torn +
    0.4 * joint * up -
    dry;
  const rise = smooth(
    0.45,
    0.72,
    fbm3(p[0] * f * 0.8 + o + 31, p[1] * f * 0.15, p[2] * f * 0.8, 2) +
      0.12 * side,
  );
  const skirt =
    foot * (0.12 + 2.4 * rise + 1.2 * torn) - p[1] / Math.max(0.12, tall);
  return Math.max(over, skirt * 1.4);
}
