// Crowns seen from far off: whole and rounded first.

import {
  TAU,
  type Vec3,
  add,
  along,
  dot,
  drawsFrom,
  lerp,
  noise,
  oneOf,
  scale,
  smooth,
  sub,
} from "@gaia/numbers";
import { strayed } from "../beds/chance.ts";
import { SUNUP } from "../paint/light.ts";
import { MARK, type Marks } from "../paint/marks.ts";
import { normalized } from "../paint/turns.ts";
import { type Lobe, depthIn, over, times } from "./lobes.ts";

interface Bank {
  readonly size: number;
  readonly row: number;
  readonly tone?: number;
  /** How strongly it is modeled by tone. */
  readonly form: number;
  /** How far down a lobe it goes, from -1. */
  readonly low: number;
  /** The share of broad dabs that close its body, and how wide they are against the others. */
  readonly share?: number;
  readonly wide?: number;
  /** How uneven its edge is. */
  readonly ragged?: number;
}

const BANK = { tone: 0, share: 0.3, wide: 2.2, ragged: 0.2 } as const;

const BODY = [MARK.birch, MARK.birch, MARK.leaves] as const;
const EDGE = [MARK.birch, MARK.birch, MARK.ragged, MARK.leaves] as const;

/** How far the lobes reach from the heart of their crown along each axis. */
const spanOf = (lobes: readonly Lobe[], heart: Vec3): Vec3 => {
  const reach = (k: 0 | 1 | 2): number =>
    Math.max(0.1, ...lobes.map(({ c, r }) => Math.abs(c[k] - heart[k]) + r[k]));
  return [reach(0), reach(1), reach(2)];
};

/** About `n` marks for a crown. Broad dabs close its body and small ones soften its edge from every side. Light turns over the crown as a whole, so no clump stands out against its neighbor. */
export function bank(
  bag: Marks,
  lobes: readonly Lobe[],
  heart: Vec3,
  n: number,
  seed: number,
  asked: Bank,
): void {
  const { size, row, tone, form, low, share, wide, ragged } = {
    ...BANK,
    ...asked,
  };
  const draw = drawsFrom(seed);
  const span = spanOf(lobes, heart);
  const area = lobes.reduce((sum, { r }) => sum + r[0] * r[1], 0);
  for (const lobe of lobes) {
    const { c, r } = lobe;
    const count = Math.max(6, Math.round((n * r[0] * r[1]) / area));
    const first = draw() * TAU;
    for (let i = 0; i < count; i++) {
      const isBody = draw() < share;
      // This and two draws below went to crowns in mist or without any gap, which no wood has. Every mark after them depends on their count.
      if (isBody && c[1] > heart[1]) draw();
      const y = lerp(1, low, (i + draw()) / count);
      const a = first + i * 2.39996;
      const e = Math.sqrt(Math.max(0, 1 - y * y));
      const d: Vec3 = [Math.cos(a) * e, y, Math.sin(a) * e];
      const lump = noise(
        d[0] * 2.1 + seed * 1.7 + c[0],
        d[2] * 2.1 + d[1] * 2.3 + c[2],
      );
      const rim = draw() ** 2;
      const out = isBody ? 0.65 + 0.13 * draw() : 0.84 + 0.05 * rim;
      const p = add(scale(times(d, r), out + ragged * (lump - 0.5)), c);
      if (depthIn(lobes, lobe, p) < 0.6) continue;
      const sun = smooth(
        -0.3,
        0.62,
        0.62 * dot(over(sub(p, heart), span), SUNUP) +
          0.3 * dot(d, SUNUP) +
          (lump - 0.5) * 0.34,
      );
      const half = isBody
        ? Math.min(size * wide, r[0] * 0.34)
        : size * lerp(1.05, 0.6, rim);
      const s = half * (0.8 + 0.4 * draw());
      const dir = strayed(draw, 1, 1, 1);
      const mark = oneOf<number>(isBody ? BODY : EDGE, draw);
      draw();
      draw();
      bag.add({
        p,
        n: normalized(along(scale(SUNUP, 0.8), d, 0.35)),
        dir,
        w: s,
        h: s * 0.85,
        mark,
        row,
        tone:
          tone +
          form * lerp(-0.09, 0.07, sun) -
          (isBody ? 0.03 : 0) +
          (draw() - 0.5) * 0.012,
        ao: 1,
        face: 0.7,
        seed: draw(),
        flex: 0.012,
      });
    }
  }
}

/** A flat bough: the way it leaves the stem, its height, how long it is. */
interface Bough {
  readonly a: number;
  readonly y: number;
  readonly long: number;
}

function boughsOf(draw: () => number, h: number): Bough[] {
  const tiers = Math.max(10, Math.round(h * 1.35));
  return Array.from({ length: tiers }, (_, i) => {
    const f = i / (tiers - 1);
    const arm = h * (0.205 * (1 - f) ** 0.86 + 0.022);
    const count = f > 0.9 ? 4 : 6;
    return Array.from({ length: count }, (__, j): Bough => ({
      a: i * 1.1 + (j * TAU) / count + (draw() - 0.5) * 0.5,
      y: h * lerp(0.14, 0.985, 1 - (1 - f) ** 1.2) + (draw() - 0.5) * 0.02 * h,
      long: arm * (0.72 + 0.42 * draw()),
    }));
  }).flat();
}

interface Fir {
  readonly h: number;
  /** About how many marks it has. */
  readonly n: number;
  readonly tone: number;
  readonly row: number;
}

const NEEDLES = [MARK.ragged, MARK.streak, MARK.ragged, MARK.leaves] as const;

/** The boughs of a fir that stands at the origin: flat tiers that droop from the stem and lift at the tip, light on top and dark beneath. */
export function fir(bag: Marks, seed: number, { h, n, tone, row }: Fir): void {
  const draw = drawsFrom(seed);
  const size = (1.05 * h) / Math.sqrt(n);
  const boughs = boughsOf(draw, h);
  const all = boughs.reduce((sum, { long }) => sum + long ** 1.4 + 0.12, 0);
  for (const { a, y, long } of boughs) {
    const count = Math.max(5, Math.round((n * (long ** 1.4 + 0.12)) / all));
    const out: Vec3 = [Math.cos(a), 0, Math.sin(a)];
    const side: Vec3 = [-out[2], 0, out[0]];
    const to = dot(normalized([out[0] * 0.75, 0.65, out[2] * 0.75]), SUNUP);
    const lit = smooth(-0.7, 0.9, to);
    for (let i = 0; i < count; i++) {
      const t = ((i + draw()) / count) ** 0.6;
      const w = (draw() - 0.5) * 2;
      const wide =
        long * 0.42 * Math.sin(Math.PI * Math.min(1, 0.14 + 0.8 * t));
      const hang = draw() ** 2 * 0.2 * long;
      const high =
        y -
        0.42 * long * t +
        0.2 * long * t ** 3 -
        hang -
        Math.abs(w) * wide * 0.3;
      bag.add({
        p: along(along([0, high, 0], out, long * t), side, w * wide),
        n: normalized([
          out[0] * 0.55 + side[0] * w * 0.2,
          0.75,
          out[2] * 0.55 + side[2] * w * 0.2,
        ]),
        dir: [out[0] + side[0] * w * 0.8, -0.35, out[2] + side[2] * w * 0.8],
        w: size * (0.8 + 0.6 * draw()),
        h: size * 0.62,
        mark: oneOf(NEEDLES, draw),
        row,
        tone:
          tone +
          lerp(-0.17, 0.09, lit) +
          0.13 * (t - 0.6) -
          0.5 * (hang / long) +
          (draw() - 0.5) * 0.025,
        ao: 0.65 + 0.35 * t,
        face: 0.8,
        seed: draw(),
        flex: 0.012,
      });
    }
  }
}
