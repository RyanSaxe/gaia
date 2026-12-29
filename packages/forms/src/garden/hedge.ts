// Hedges. A hedge is a mass first: a leaf never strays far in value from the
// clump it lies in, and a clump is dark in its heart and light on the side it
// turns to the sun.

import {
  type Vec3,
  add,
  along,
  clamp,
  dot,
  drawsFrom,
  fbm,
  lerp,
  noise,
  oneOf,
  scale,
  smooth,
} from "@gaia/numbers";
import { about, calm, wobble } from "../beds/chance.ts";
import type { Age } from "../form.ts";
import { R, SUNUP } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import type { Dab } from "../paint/touches.ts";
import { normalized } from "../paint/turns.ts";
import { scatter } from "../scatter.ts";
import { blossom } from "../shrub/blossom.ts";
import { anyWay, leaf } from "../shrub/strokes.ts";
import { Surface } from "../surface.ts";
import { flipped } from "./surfaces.ts";
import { type HedgeLeaf, leafage } from "./parts.ts";
import { wilds } from "./wilds.ts";
import {
  type Site,
  type Spot,
  type Yard,
  spaced,
  tangent,
  turf,
  wildAt,
} from "./yard.ts";

export interface Hedge {
  readonly points: readonly Spot[];
  /** Whether it stands between the house and the way. */
  readonly front: boolean;
  readonly seed: number;
  /** How many marks its leaves should have. It is never sparser or denser than its detail allows, however long it is. */
  readonly share: number;
}

const chanceAt = (i: number, j: number, k: number, seed: number): number => {
  const v =
    Math.sin(i * 127.1 + j * 311.7 + k * 74.7 + seed * 53.3) * 43758.5453;
  return v - Math.floor(v);
};

/** How far a place lies from the middle of the clump it belongs to, 0 to about 1, and which way. Clumps are scattered through space, `size` apart. */
function clumpAt(
  p: Vec3,
  size: number,
  seed: number,
): { readonly far: number; readonly out: Vec3 } {
  const at = scaledDown(p, size);
  const [i0, j0, k0] = at.map(Math.floor) as [number, number, number];
  let best = 9;
  let out: Vec3 = [0, 0, 0];
  for (let i = i0 - 1; i < i0 + 2; i++) {
    for (let j = j0 - 1; j < j0 + 2; j++) {
      for (let k = k0 - 1; k < k0 + 2; k++) {
        const h = chanceAt(i, j, k, seed);
        const by: Vec3 = [
          at[0] - i - h,
          at[1] - j - ((h * 91.7) % 1),
          at[2] - k - ((h * 517.3) % 1),
        ];
        const d = dot(by, by);
        if (d >= best) continue;
        best = d;
        out = by;
      }
    }
  }
  return { far: Math.sqrt(best), out };
}
const scaledDown = ([x, y, z]: Vec3, by: number): Vec3 => [
  x / by,
  y / by,
  z / by,
];

/** The value of a leafy mass at a place that faces `d`. */
type Value = (p: Vec3, d: Vec3) => number;

/** Light on top, shaded at the side and in the gaps between clumps. Neighboring clumps stay close in value, or the mass breaks into camouflage. */
const litBy =
  (size: number, k: number): Value =>
  (p, d) => {
    const { far, out } = clumpAt(p, size, k);
    const drift = fbm(p[0] * 0.5 + k, p[2] * 0.5 + p[1] * 0.3, 2) - 0.5;
    const light =
      0.36 +
      0.3 * dot(d, SUNUP) +
      0.22 * d[1] +
      0.28 * dot(out, SUNUP) -
      0.3 * smooth(0.55, 0.9, far) +
      0.34 * drift;
    return lerp(-0.145, 0.055, clamp(light));
  };

/** Woody interior stems and twigs rooted into the ground along the hedge spine, giving authentic structural depth without any solid inner loaf. */
function woodyCore(
  { paint }: Site,
  { yard, spots, high, k }: Row,
  seed: number,
): void {
  const { height, detail, age } = yard;
  const draw = drawsFrom(seed + 19);
  let stride = 2;
  if (detail > 1) stride = 4;
  else if (detail === 1) stride = 3;
  const wild = wildAt(age);
  for (let i = 0; i < spots.length; i += stride) {
    const [x, z] = spots[i] as Spot;
    const [tx, tz] = tangent(spots, i);
    const h = high[i] as number;
    const baseY = height(x, z) - 0.08;
    const leanX = wobble(draw, 0.14);
    const leanZ = wobble(draw, 0.14);
    const topY = baseY + 0.08 + h * lerp(0.68, 0.84, draw());
    const thick = lerp(0.014, 0.024, draw());
    paint.wood.bar(
      [x, baseY, z],
      [x + leanX, topY, z + leanZ],
      [thick, thick],
      R.bark,
      -0.18 + wobble(draw, 0.06),
    );
    if (detail > 1) continue;
    // Two angled side-branches reaching toward the hedge shoulders so gaps reveal dark wood.
    for (const side of [-1, 1]) {
      const startFrac = lerp(0.32, 0.62, draw());
      const sx = x + leanX * startFrac;
      const sy = lerp(baseY + 0.08, topY, startFrac);
      const sz = z + leanZ * startFrac;
      const reach = WIDE * lerp(0.45, 0.78, draw());
      const alongStep = wobble(draw, 0.24);
      const ex = sx - tz * side * reach + tx * alongStep;
      const ey = sy + h * lerp(0.16, 0.34, draw());
      const ez = sz + tx * side * reach + tz * alongStep;
      paint.wood.bar(
        [sx, sy, sz],
        [ex, ey, ez],
        [thick * 0.62, thick * 0.62],
        R.bark,
        -0.2 + 0.04 * wild + wobble(draw, 0.04),
      );
      // Fine twig strokes inside the crown for close-up density.
      if (detail === 0 && (i + k) % 2 === 0) {
        leaf(paint.bags.leaves, {
          p: [ex, ey, ez],
          dir: normalized([-tz * side, 0.5 + draw() * 0.4, tx * side]),
          long: lerp(0.1, 0.16, draw()),
          wide: 0.008,
          row: R.bark,
          tone: -0.22,
          n: normalized([-tz * side, 0.4, tx * side]),
          flex: 0.004,
        });
      }
    }
  }
}

/** Turns a hedge envelope into pure overlapping foliage: shaded interior leaves plus sunlit outer sprays, `per` to the square meter and `half` their size. Zero solid wash body. */
function foliate(
  { canvas }: Site,
  body: Surface,
  value: Value,
  { per, half, seed }: Record<"per" | "half" | "seed", number>,
): void {
  const laid: HedgeLeaf[] = [];
  scatter(body, per * 1.35, seed, (p, d, draw) => {
    const v = value(p, d);
    const layer = draw();
    const s = half * lerp(0.84, 1.24, draw());
    const own = {
      n: calm(about(d, 0.3, draw), 0.45),
      dir: anyWay(draw),
      row: R.leaf,
      face: 0.7,
      seed: 0.5,
    };
    laid.push({ dab: leafOf({ p, d, v, s, layer, draw }, own), out: d });
  });
  leafage(canvas, laid, half, seed);
}

interface Leaf {
  readonly p: Vec3;
  readonly d: Vec3;
  readonly v: number;
  readonly s: number;
  readonly layer: number;
  readonly draw: () => number;
}

/** Deep interior leaves lie behind, a quiet mid-shade over them, then sunlit outer leaves. No solid inner mass and no flat shape as large as a hand. */
function leafOf(
  { p, d, v, s, layer, draw }: Leaf,
  own: Pick<Dab, "n" | "row"> & Partial<Dab>,
): Dab {
  if (layer < 0.24) {
    return {
      ...own,
      p: along(p, d, -0.025 - 0.055 * draw()),
      w: s * 1.45,
      h: s * 1.25,
      mark: MARK.ragged,
      row: R.deep,
      tone: v - 0.11,
      flex: 0.004,
    };
  }
  if (layer < 0.48) {
    return {
      ...own,
      p: along(p, d, -0.01 + 0.015 * draw()),
      w: s * 1.3,
      h: s * 1.15,
      mark: MARK.birch,
      tone: v - 0.045,
      flex: 0.006,
    };
  }
  return {
    ...own,
    p: along(p, d, 0.008 + 0.03 * draw()),
    w: s,
    h: s * 0.86,
    mark: layer < 0.84 ? MARK.leaves : MARK.birch,
    tone: v + (layer < 0.66 ? -0.005 : 0.03) + wobble(draw, 0.025),
    lift: 0.004,
    flex: 0.01,
  };
}

/** Young twigs that stand out past the leaves, so no mass ends in a clean curve. */
function shooting(
  { paint: { bags } }: Site,
  body: Surface,
  value: Value,
  { per, seed, long }: Record<"per" | "seed" | "long", number>,
): void {
  scatter(body, per, seed, (p, d, draw) => {
    if (d[1] < 0.1) return;
    const way = normalized([
      d[0] + wobble(draw, 0.7),
      d[1] * 0.6 + 0.55,
      d[2] + wobble(draw, 0.7),
    ]);
    const l = lerp(0.08, 0.17, draw()) * long;
    const v = value(p, d);
    leaf(bags.leaves, {
      p,
      dir: way,
      long: l * 1.25,
      wide: 0.007,
      row: R.leaf,
      tone: v - 0.04,
      n: d,
      flex: 0.01,
    });
    for (let i = 0; i < 6; i++) {
      leaf(bags.leaves, {
        p: along(p, way, (l * (i + 0.5)) / 5),
        dir: add(way, scale(anyWay(draw), 1.5)),
        long: 0.062,
        wide: 0.03,
        row: R.leaf,
        tone: v + 0.035 + 0.012 * i,
        n: d,
        lift: 0.008,
        flex: 0.012,
      });
    }
  });
}

/** By the distance of the eye: meters from ring to ring, places round a ring, the fewest and most marks a square meter gets, and half the size of one. Near the eye a mark holds a spray of leaves of some 4 cm. */
const DETAILS = [
  { step: 0.17, round: 16, least: 110, most: 270, half: 0.074 },
  { step: 0.3, round: 11, least: 17, most: 27, half: 0.185 },
  { step: 0.5, round: 7, least: 7, most: 10, half: 0.28 },
] as const;
const WIDE = 0.32;

/** How a hedge is kept: clipped smooth, or grown out. */
const KEPT = {
  clipped: { clump: 0.3, bulge: 0.055, round: 0.42 },
  shaggy: { clump: 0.38, bulge: 0.11, round: 0.6 },
} as const;
const isClipped = (age: Age): boolean => age < 2;

/** The line of a hedge, how high it is at each place, and its own place in the noise. */
interface Row {
  readonly yard: Yard;
  readonly spots: readonly Spot[];
  readonly high: readonly number[];
  readonly k: number;
}

function heightsOf(
  { age, detail }: Yard,
  spots: readonly Spot[],
  k: number,
): readonly number[] {
  const { step } = DETAILS[detail];
  const wild = wildAt(age);
  const tall = lerp(0.56, 0.84, noise(k, 7));
  const uneven = isClipped(age) ? 0.12 : 0.6 + 0.5 * wild;
  return spots.map((_, i) => {
    const end = Math.min(i, spots.length - 1 - i) * step;
    const s = i * step;
    const gap = age > 2 ? smooth(0.6, 0.72, fbm(s * 0.38 + k, 5, 2)) : 0;
    const high =
      tall *
      (1 + uneven * (fbm(s * 0.64 + k, 1, 2) - 0.5) * 2 + 0.25 * wild) *
      lerp(0.72, 1, smooth(0, 0.7, end)) *
      (1 - 0.34 * smooth(0.5, 0.6, fbm(s * 0.3 + k, 9, 2))) *
      (1 - 0.8 * gap);
    return Math.max(0.12, high);
  });
}

/** Place `j` of ring `i` of a hedge. The rings before the first and after the last close its ends. */
function placeOn({ yard, spots, high, k }: Row, i: number, j: number): Vec3 {
  const { height, detail, age } = yard;
  const { step, round } = DETAILS[detail];
  const {
    clump,
    bulge,
    round: brow,
  } = KEPT[isClipped(age) ? "clipped" : "shaggy"];
  const last = spots.length - 1;
  const q = Math.min(last, Math.max(0, i));
  const [x, z] = spots[q] as Spot;
  const [tx, tz] = tangent(spots, q);
  const isEnd = i !== q;
  const a = Math.PI * (j / round);
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const b = 1 + 0.5 * (fbm(q * step + k, j * (5.5 / round), 2) - 0.5);
  const w =
    (isEnd ? 0.02 : WIDE) *
    b *
    Math.sign(c) *
    Math.abs(c) ** 0.55 *
    (1 - 0.1 * s);
  const h =
    (high[q] as number) * (isEnd ? 0.86 : 1) * s ** brow * (1 + 0.25 * (b - 1));
  const out = isEnd ? 0.14 * Math.sign(i) : 0;
  const px = x - tz * w + tx * out;
  const pz = z + tx * w + tz * out;
  // Its foot lies on the ground on either side, whichever way the land falls.
  const y = lerp(height(px, pz), height(x, z), smooth(0, 0.8, s)) - 0.06 + h;
  if (isEnd || detail > 1) return [px, y, pz];
  // It is pushed out wherever a clump of twigs has grown.
  const { far } = clumpAt([px, y, pz], clump, k);
  const o = bulge * (1 - 1.5 * far ** 2) * smooth(0, 0.3, s + 0.1);
  const f = Math.hypot(w / WIDE, s) || 1;
  return [
    px - (tz * w * o) / (WIDE * f),
    y + (s * o) / f,
    pz + (tx * w * o) / (WIDE * f),
  ];
}

/** A soft heavy oblong: broad at the foot, rounded over the top, closed at its ends. */
function bodyOf(row: Row): Surface {
  const { yard, spots } = row;
  const { round } = DETAILS[yard.detail];
  const points: Vec3[] = [];
  const index: number[] = [];
  for (let i = -1; i <= spots.length; i++) {
    for (let j = 0; j <= round; j++) {
      points.push(placeOn(row, i, j));
      if (i === spots.length || j === round) continue;
      const v = (i + 1) * (round + 1) + j;
      index.push(v, v + 1, v + round + 1);
      index.push(v + 1, v + round + 2, v + round + 1);
    }
  }
  const body = Surface.of(points, index);
  const top = Math.trunc(round / 2) + (round + 1) * 2;
  if (body.normal(top)[1] >= 0) return body;
  return Surface.of(points, flipped(index));
}

/** Flowers in snug handfuls over the parts of a hedge where they open. */
function inFlower(
  { firm }: Yard,
  body: Surface,
  { front, seed }: Hedge,
  k: number,
  row: number,
): void {
  scatter(body, front ? 3.4 : 2.2, seed + 2, (p, d, draw) => {
    if (d[1] < -0.1 || fbm(p[0] * 0.9 + k, p[2] * 0.9 + p[1], 2) < 0.5) return;
    const u = normalized(Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [d[2], 0, -d[0]]);
    const v = normalized([
      d[1] * u[2] - d[2] * u[1],
      d[2] * u[0] - d[0] * u[2],
      d[0] * u[1] - d[1] * u[0],
    ]);
    for (let i = 0; i < 5; i++) {
      const tangentOff = add(
        scale(u, wobble(draw, 0.1)),
        scale(v, wobble(draw, 0.08)),
      );
      blossom(firm, draw, {
        p: add(along(p, d, 0.016 + 0.02 * draw()), tangentOff),
        n: d,
        size: lerp(0.024, 0.036, draw()),
        row,
        tone: wobble(draw, 0.06) - 0.03,
        eye: i > 0 ? undefined : R.sun,
      });
    }
  });
}

/** Turf on both sides, and here and there a weed. */
function footed(yard: Yard, spots: readonly Spot[], asked: Hedge): void {
  const { draw, age, detail } = yard;
  const wild = wildAt(age);
  const { step } = DETAILS[detail];
  for (const [i, [x, z]] of spaced(asked.points, 0.42).entries()) {
    const at = Math.min(spots.length - 1, Math.round((i * 0.42) / step));
    const [tx, tz] = tangent(spots, at);
    for (const e of [-1, 1]) {
      turf(yard, {
        x: x - tz * e * WIDE * 1.32,
        z: z + tx * e * WIDE * 1.32,
        n: 3,
        wide: 0.19,
        tall: 0.24,
        wild,
      });
    }
    if (wild > 0.6 && draw() < 0.18) {
      wilds(yard, x + wobble(draw, 0.8), z + wobble(draw, 0.8), 0.9);
    }
  }
}

export function hedge(yard: Yard, asked: Hedge): void {
  const { firm, age, detail } = yard;
  const { points, seed, share } = asked;
  const { step, least, most, half } = DETAILS[detail];
  const wild = wildAt(age);
  const spots = spaced(points, step);
  const k = seed % 97;
  const high = heightsOf(yard, spots, k);
  const row = { yard, spots, high, k };
  const body = bodyOf(row);
  const value = litBy(KEPT[isClipped(age) ? "clipped" : "shaggy"].clump, k);
  const area = high
    .slice(1)
    .reduce((sum, h) => sum + step * (2 * h + 2 * WIDE), 0);
  const per =
    clamp(share / Math.max(1, area), least, most) * lerp(1, 0.8, wild);
  woodyCore(firm, row, seed);
  foliate(firm, body, value, { per, half, seed });
  if (detail > 1) return;
  const young = { per: lerp(5, 9, wild), seed: seed + 1, long: 0.9 + wild };
  shooting(firm, body, value, young);
  if (noise(k, 11) > 0.45 && age < 4) {
    const rows = [R.rose, R.daisy, R.daisy, R.coral];
    inFlower(yard, body, asked, k, oneOf(rows, drawsFrom(seed)));
  }
  footed(yard, spots, asked);
}
