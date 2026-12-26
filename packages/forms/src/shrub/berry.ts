import { type Vec3, lerp } from "@gaia/numbers";
import { wobble } from "../beds/chance.ts";
import { R, SUNUP } from "../paint/light.ts";
import { berries } from "./blossom.ts";
import { type Bough, boughAt, footOf } from "./boughs.ts";
import {
  type Grown,
  type Growing,
  type Temper,
  aged,
  finished,
  flowersOf,
  grownBy,
} from "./growing.ts";
import { heap } from "./heap.ts";
import { bench } from "./made.ts";
import { ROUND, stalk } from "./strokes.ts";

const TIERS = [5, 7, 9, 11, 14] as const;
const FRUIT: Readonly<Record<Temper, number>> = {
  warm: R.lily,
  cool: R.violet,
  pale: R.daisy,
};

/** Some fork low and carry a second, shorter leader. */
function twinned(
  { draw, w }: Growing,
  boughs: readonly Bough[],
  h: number,
): readonly Bough[] {
  const a = draw() * ROUND;
  return boughs.map((bough, i): Bough => {
    const { c, r } = bough;
    if (i % 2 === 0 || c[1] <= h * 0.3) return bough;
    return {
      ...bough,
      c: [
        c[0] + Math.cos(a) * w * 0.5,
        c[1] * 0.74,
        c[2] + Math.sin(a) * w * 0.5,
      ],
      r: [r[0], r[1] * 0.85, r[2]],
    };
  });
}

/** The greatest has grown into a niche with a bench in it, which looks toward `front`. */
function niche(
  g: Growing,
  boughs: readonly Bough[],
  h: number,
  front: number,
): readonly Bough[] {
  const { draw, w } = g;
  const [c, s] = [Math.cos(front), Math.sin(front)];
  bench(g, {
    x: c * w * 0.5,
    z: s * w * 0.5,
    a: front - Math.PI / 2,
    long: 1.15,
  });
  // The boughs before the bench are cut away, and two stand forward as its arms.
  const cut = boughs.map((bough): Bough => {
    const [x, y, z] = bough.c;
    const u = c * x + s * z;
    const v = -s * x + c * z;
    if (u <= -0.1 * w || footOf(bough) >= 1.2) return bough;
    const back = u + 0.25 * w;
    const side = Math.sign(v) * 0.3;
    return {
      ...bough,
      c: [x - c * back - s * side, y, z - s * back + c * side],
    };
  });
  const arms = [-1, 1].map((e) =>
    boughAt(
      draw,
      c * w * 0.36 - s * e * w * 0.56,
      s * w * 0.36 + c * e * w * 0.56,
      w * 0.27,
      h * lerp(0.42, 0.6, draw()),
      1.25,
    ),
  );
  return [...cut, ...arms];
}

/** Berries: upright and glossy with one leader, in fruit whatever the season. */
export function berry(g: Growing): Grown {
  const { planter, draw, w, n, weight, care, temper } = g;
  const h = w * lerp(1.45, 1.75, draw()) * (weight === 4 ? 0.85 : 1) + 0.25;
  const tiers = TIERS[weight];
  const first = draw() * ROUND;
  const lean: Vec3 = [wobble(draw, 0.24), 0, wobble(draw, 0.24)];
  // From broad at the foot to broad at the shoulder.
  const full = 0.75 * draw();
  const front = Math.atan2(SUNUP[2], SUNUP[0]) + wobble(draw, 0.6);
  const leader = Array.from({ length: tiers }, (_, i) => {
    const t = i / (tiers - 1);
    const isTop = i === tiers - 1;
    const a = first + i * 2.4 + wobble(draw, 0.5);
    const o =
      0.4 *
      Math.sin(Math.PI * (0.24 + 0.72 * t)) *
      lerp(0.75, 1.15, draw()) *
      w *
      (isTop ? 0.1 : 1);
    const top =
      h * lerp(0.34, 1, t ** 0.85) * (isTop ? 1 : lerp(0.9, 1.04, draw()));
    const half =
      w *
      lerp(0.3, 0.44, full) *
      lerp(1, 0.62, t ** 2) *
      lerp(0.9, 1.12, draw()) *
      (1 + 0.24 * (1 - full) * Math.sin(Math.PI * t));
    return boughAt(
      draw,
      Math.cos(a) * o + lean[0] * top,
      Math.sin(a) * o + lean[2] * top,
      half,
      top,
      t < 0.3 ? 1.3 : lerp(0.9, 0.5, t),
    );
  });
  const isTwin = weight < 4 && draw() < 0.45;
  const grown = isTwin ? twinned(g, leader, h) : leader;
  const boughs = aged(g, weight === 4 ? niche(g, grown, h, front) : grown, {
    sink: 0.5,
  });
  if (care.dry > 0.15) {
    const up = (t: number): Vec3 => [lean[0] * h * t, h * t, lean[2] * h * t];
    stalk(planter.paint.bags.leaves, [[0, -0.05, 0], up(0.3), up(0.7)], {
      wide: 0.012 + 0.006 * weight,
      row: R.bark,
      tone: -0.2,
      flex: 0,
    });
  }
  const row = FRUIT[temper];
  heap(planter, draw, boughs, {
    n: n * 0.7,
    care,
    rows: { deep: R.ivy, mid: R.ivy, lit: R.leaf },
    slim: 0.56,
    up: 0.3,
    contrast: 0.88,
    mottle: 0.16,
    under: 0.16,
    fine: 0.9,
    blooms: flowersOf(g, [14, 30, 58, 88, 130]),
    // Fruit hangs in close clusters that read as one red touch from across a lawn.
    bloom: (p, _, light) =>
      berries(planter, draw, {
        p,
        size: 0.05 * grownBy(g),
        row,
        near: R.coral,
        share: row === R.lily ? 0.2 : 0,
        n: 5 + Math.trunc(draw() * 4),
        hasShade: true,
        tone: lerp(-0.19, 0, light),
        dab: 0.28,
      }),
  });
  return finished(g, boughs, h);
}
