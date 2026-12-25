import { type Vec3, clamp, drawsFrom, lerp } from "@gaia/numbers";
import type { Draw } from "../beds/chance.ts";
import { R } from "../paint/light.ts";
import { boughsOf } from "../shrub/boughs.ts";
import { careAt } from "../shrub/care.ts";
import { heap } from "../shrub/heap.ts";
import { type Site, type Yard, standIn, turf, wildAt } from "./yard.ts";

export interface Bush {
  readonly x: number;
  readonly z: number;
  /** About half its width, and its height. */
  readonly w: number;
  readonly h: number;
  readonly seed: number;
  /** The ramp of its leaves. */
  readonly row?: number;
  /** How many places on it flower, and what is painted at each: at a place, with the way it looks. */
  readonly blooms: number;
  readonly bloom: (site: Site, draw: Draw, p: Vec3, d: Vec3) => void;
}

/** By the distance of the eye: the share of its strokes, and how it is painted. */
const DETAILS = [
  { share: 1, twig: 7, shoots: 3 },
  { share: 0.38, twig: 5, shoots: 0 },
  { share: 0.22, twig: 3, shoots: 0 },
] as const;

/** A bush of a few boughs that lean on each other. The boughs are drawn first, so it keeps one outline from near and far. */
export function bush(
  yard: Yard,
  { x, z, w, h, seed, row = R.leaf, blooms, bloom }: Bush,
): void {
  const { age, detail } = yard;
  const { share, twig, shoots } = DETAILS[detail];
  const draw = drawsFrom(seed + 6);
  const ground = drawsFrom(seed + 7);
  standIn(yard, { x, z, turn: 0 }, (site) => {
    const body = { w, h, n: h > 0.6 ? 5 : 4, squash: lerp(0.78, 1, draw()) };
    const how = { low: 0.45, spread: 0.6, wide: 0.5 };
    heap(site, draw, boughsOf(draw, { ...body, ...how }), {
      n: clamp(1900 * w * h, 300, 950) * share,
      care: careAt(age),
      rows: { mid: row, lit: R.leaf },
      twig,
      slim: 0.52,
      under: 0.16,
      skirt: 0.06 * h,
      shoots,
      blooms,
      bloom: (p, d) => bloom(site, draw, p, d),
    });
  });
  for (let i = 0; i < 9; i++) {
    const a = i * 0.7 + ground();
    const o = w * lerp(0.7, 0.95, ground());
    const at = { x: x + Math.cos(a) * o, z: z + Math.sin(a) * o };
    turf(yard, { ...at, n: 1, wide: 0.1, tall: 0.17, wild: wildAt(age) });
  }
}
