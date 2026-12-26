// Lichen: a few flat rosettes that have grown into each other, close to the
// stone's own value, on the high side where the weather comes from.

import {
  type Stream,
  TAU,
  type Vec3,
  clamp,
  distance,
  dot,
  lerp,
  oneOf,
} from "@gaia/numbers";
import { SUN } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { TINT } from "../paint/paint.ts";
import { anyWay, levelAt, roll, wobble } from "./chances.ts";
import { planeAt } from "./body.ts";
import { type Skin, onSkin } from "./skin.ts";
import { type Stone, depth } from "./stone.ts";
import {
  type Canvas,
  type Dab,
  type Look,
  companies,
  dab,
  layFlat,
  spread,
} from "../paint/touches.ts";
import { within } from "./within.ts";
import { beyond, looksOf, valued } from "./worn.ts";

const CRUSTS = [MARK.clump, MARK.dots, MARK.ragged] as const;

const ROSETTE: Look = {
  key: "rock/lichen",
  count: 20,
  variants: 16,
  bag: "solids",
  paintIt: (marks, draw, ao) => {
    for (const [x, z] of spread(20, draw)) {
      const isRim = Math.hypot(x, z) > 0.86;
      const w = lerp(0.6, 1.3, draw()) * (isRim ? 0.5 : 1);
      marks.add({
        p: [x, 0, z],
        n: [0, 1, 0],
        dir: levelAt(draw() * TAU),
        w,
        h: w * lerp(0.7, 1, draw()),
        mark: oneOf(CRUSTS, draw),
        row: TINT,
        tone: roll(draw, 0.03),
        ao,
        face: 0,
        lift: 0.01,
        seed: 0.5,
      });
    }
  },
};

/** A place where lichen may grow. */
interface Spot {
  readonly p: Vec3;
  /** The plane it lies on. */
  readonly i: number;
  readonly less: number;
  /** How well it would do there. */
  readonly good: number;
}

interface Growing {
  readonly rand: Stream;
  readonly most: number;
  readonly row: number;
}

function spotsOn(sk: Skin, k: number, rand: Stream): Spot[] {
  const { s } = sk.of;
  const pool: Spot[] = [];
  onSkin(
    sk,
    Math.min(4000, 260 / k ** 2),
    () => rand.next(),
    ({ p, n, moss, open, less }) => {
      const isOpen = moss < -0.1 && open > 0.6 && p[1] > 0.06;
      if (!isOpen || depth(s, p) >= 0.02 * k) return;
      const good = p[1] / k + 0.5 * dot(n, SUN) + rand.next() * 0.9;
      pool.push({ p, i: planeAt(s, p), less, good });
    },
  );
  return pool.toSorted((a, b) => b.good - a.good);
}

/** One rosette about its heart, a patch `wide` meters across. `most` touches are left. */
function rosetteAt(
  { of: { s } }: Skin,
  pool: readonly Spot[],
  heart: Spot,
  wide: number,
  { rand, most, row }: Growing,
): Dab[] {
  const looks = looksOf(s);
  const { n } = s.planes[heart.i] as Stone["planes"][number];
  const { sun, shade } = looks[heart.i] as (typeof looks)[number];
  const value = rand.range(0.012, 0.035);
  const laid: Dab[] = [];
  for (const { p, i, less } of pool) {
    const d = distance(p, heart.p) / wide;
    if (i !== heart.i || d > 1.4 || laid.length >= most) continue;
    const isRim = d > 0.9;
    if (isRim && rand.next() < 0.55) continue;
    const w = wide * rand.range(0.2, 0.36) * (isRim ? 0.35 : 1);
    const by = less + value + wobble(rand, 0.012);
    laid.push({
      p,
      n,
      dir: anyWay(rand),
      w,
      h: w * rand.range(0.7, 1),
      mark: rand.pick(CRUSTS),
      row,
      ...valued(n, sun + by, shade + by),
      face: 0,
      lift: 0.01,
      seed: 0.5,
    });
  }
  return laid;
}

export function lichen(canvas: Canvas, sk: Skin, how: Growing): void {
  const { rand, most } = how;
  const k = clamp(sk.of.r, 0.12, 1.2);
  const pool = spotsOn(sk, k, rand);
  if (pool.length < 12) return;
  const fits = within(beyond(sk.of), 0.004);
  let left = most;
  for (let i = 0; i < 6 && left > 0; i++) {
    const chance = rand.next() ** 1.6;
    const heart = pool[Math.floor(chance * pool.length * 0.6)] as Spot;
    const wide = Math.min(0.2, k * rand.range(0.06, 0.13)) * (i > 0 ? 0.75 : 1);
    const laid = rosetteAt(sk, pool, heart, wide, { ...how, most: left });
    left -= laid.length;
    const single = layFlat(canvas, companies(laid, wide * 3), ROSETTE, {
      rand,
      least: 3,
      fits,
    });
    for (const d of single) dab(canvas.paint.bags.solids, d);
  }
}
