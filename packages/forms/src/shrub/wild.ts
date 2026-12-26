// What grows by itself in shade and rough ground: ferns and brambles.

import { type Vec3, add, dot, lerp, oneOf, smooth } from "@gaia/numbers";
import { about, strayed, wobble } from "../beds/chance.ts";
import { R, SUNUP } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { berries, blossom } from "./blossom.ts";
import { type Bough, boughAt } from "./boughs.ts";
import { fern as crown } from "./frond.ts";
import {
  type Grown,
  type Growing,
  type Hue,
  type Temper,
  aged,
  finished,
  flowersOf,
  grownBy,
  polar,
} from "./growing.ts";
import { heap } from "./heap.ts";
import { cane } from "./low.ts";
import { gate } from "./made.ts";
import { ROUND } from "./strokes.ts";
import { lathed, weathered } from "./worn.ts";

/** Crowns, fronds in a crown and the length of a frond at each weight. */
const CROWNS = [2, 3, 5, 8, 12] as const;
const FRONDS = [9, 10, 11, 11, 12] as const;
const FROND = [0.74, 0.96, 1.16, 1.28, 1.4] as const;

/** Old ferns have a mossy stump for company. */
function stump({ planter, draw, w }: Growing): void {
  const { paint } = planter;
  const { leaves } = paint.bags;
  const t = w * 0.15;
  const y = w * lerp(0.2, 0.28, draw());
  lathed(paint, draw, {
    outline: [
      [0.001, -0.15],
      [t * 1.75, -0.15],
      [t * 1.45, 0.04],
      [t * 1.1, y * 0.35],
      [t, y * 0.85],
      [t * 0.97, y],
      [t * 0.5, y * 0.96],
      [0.001, y * 0.9],
    ],
    row: R.bark,
    rough: 0.14,
    ribs: 0.09,
    tone: -0.16,
    sides: 40,
  });
  for (let i = 0; i < 90; i++) {
    const a = draw() * ROUND;
    const q = y * draw() * 0.92;
    const out = polar(a, 1);
    const o = lerp(1.42, 1.04, q / y);
    leaves.add({
      p: [out[0] * t * o, q, out[2] * t * o],
      n: out,
      dir: [wobble(draw, 0.3), 1, wobble(draw, 0.3)],
      w: 0.07,
      h: 0.022,
      mark: MARK.streak,
      row: oneOf([R.bark, R.timber, R.moss], draw),
      tone:
        lerp(-0.2, 0.02, smooth(-0.8, 0.9, dot(out, SUNUP))) +
        wobble(draw, 0.06),
      face: 0,
      lift: 0.01,
      flex: 0,
      seed: 0.5,
    });
  }
  weathered(leaves, draw, (q) => t * lerp(1.45, 1.05, q / y), y, 340);
  const cushion: Bough = { c: [0, y, 0], r: [t * 0.95, 0.05, t * 0.9] };
  heap(planter, draw, [cushion], {
    n: 120,
    rows: { mid: R.moss, lit: R.moss },
    low: y - 0.05,
  });
}

/** A drift of ferns that overlap, tall in the middle and small at the rim, each a ring of arching fronds round a dark heart. */
export function fern(g: Growing): Grown {
  const { planter, draw, w, n, weight, care } = g;
  const crowns = CROWNS[weight];
  const fronds = Math.round(FRONDS[weight] * lerp(0.7, 1, care.leaf));
  const turn = draw() * ROUND;
  const share = (n * 0.86) / crowns;
  if (weight >= 3) stump(g);
  /** How far out a crown stands. */
  const outOf = (c: number, u: number): number => {
    if (weight >= 3) return lerp(0.32, 0.74, u ** 0.7);
    return c > 0 ? lerp(0.34, 0.58, u) : 0.08;
  };
  const sizes: number[] = [];
  const ground = Array.from({ length: crowns }, (_, c): Bough => {
    const u = c / (crowns - 1);
    const a = turn + c * 2.4 + wobble(draw, 0.5);
    const o = outOf(c, u);
    const p: Vec3 = [Math.cos(a) * o * w, 0, Math.sin(a) * o * w * 0.8];
    const size =
      lerp(1, 0.62, u) *
      lerp(0.88, 1.1, draw()) *
      FROND[weight] *
      (1 - 0.15 * care.lean);
    sizes.push(size);
    crown(planter, draw, {
      p,
      size,
      n: share * lerp(1.12, 0.88, u),
      fronds,
      dry: care.dry * 0.85,
      lean: care.lean,
      light: wobble(draw, 0.06),
    });
    return {
      c: [p[0], 0.05, p[2]],
      r: [size * 0.44, size * 0.3, size * 0.44],
    };
  });
  const high = Math.max(...sizes) * 0.62;
  const { radius } = finished(g, ground, high, {
    canes: 0.35,
    hays: 0.4,
    guests: 0.3,
    foot: { creep: R.moss, tall: 0.07 },
  });
  return { radius: Math.max(radius, w), height: high };
}

const BUMPS = [4, 6, 9, 12, 16] as const;
const CANES = [4, 8, 13, 18, 26] as const;
const FLOWERS: Readonly<Record<Temper, Hue>> = {
  warm: [R.rose, R.daisy],
  cool: [R.violet, R.daisy],
  pale: [R.daisy, R.rose],
};

/** The greatest bramble has swallowed a field gate, which its boughs draw back from. */
function overGate(
  g: Growing,
  boughs: readonly Bough[],
  turn: number,
): readonly Bough[] {
  const { w } = g;
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  gate(g, { x: -s * w * 0.42, z: c * w * 0.42, a: turn });
  return boughs.map((bough): Bough => {
    const [x, y, z] = bough.c;
    const isBefore = Math.abs(x * c + z * s) < 0.8 && -x * s + z * c > 0.1;
    if (!isBefore) return bough;
    return { ...bough, c: [x + s * w * 0.32, y, z - c * w * 0.32] };
  });
}

/** One long low wave of arched canes, flower and fruit together. */
export function bramble(g: Growing): Grown {
  const { planter, draw, w, n, weight, care, temper } = g;
  const h = w * lerp(0.5, 0.66, draw()) + 0.18;
  const turn = wobble(draw, 1.6);
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const bumps = BUMPS[weight];
  const bow = wobble(draw, 0.7);
  const crest = draw() * ROUND;
  const wave = Array.from({ length: bumps }, (_, i) => {
    const u = lerp(-1, 1, (i + 0.5) / bumps) + wobble(draw, 0.12);
    const v =
      (i % 2 === 0 ? -0.24 : 0.24) * lerp(0.4, 1.2, draw()) +
      bow * (u * u - 0.4) * 0.5;
    const top =
      h *
      lerp(0.42, 1.05, 0.5 + 0.5 * Math.sin(u * 3.4 + crest)) *
      (1 - 0.35 * u * u) *
      lerp(0.85, 1.15, draw());
    return boughAt(
      draw,
      (u * c - v * s) * w * 0.98,
      (u * s + v * c) * w * 0.98,
      w * lerp(0.2, 0.31, draw()) * Math.min(1.35, Math.sqrt(9 / bumps)),
      Math.max(0.2, top),
      1.35,
    );
  });
  const [row, near] = FLOWERS[temper];
  const boughs = aged(g, weight === 4 ? overGate(g, wave, turn) : wave);
  const grown = grownBy(g);
  heap(planter, draw, boughs, {
    n: n * 0.5,
    care,
    marks: [MARK.leaves, MARK.birch],
    slim: 0.8,
    blooms: flowersOf(g, [14, 30, 56, 86, 130]),
    bloom: (p, d, light) => {
      if (draw() >= 0.62) {
        berries(planter, draw, {
          p,
          size: 0.045 * grown,
          row: R.violet,
          near: R.lily,
          share: 0.35,
          tone: -0.24,
        });
        return;
      }
      for (let j = 0; j < 3; j++) {
        blossom(planter, draw, {
          p: add(p, strayed(draw, 0.15, 0.08, 0.15)),
          n: about(d, 0.6, draw),
          size: 0.03 * grown,
          row: draw() < 0.3 ? near : row,
          tone: lerp(-0.12, 0.03, light),
          eye: R.sun,
        });
      }
    },
  });
  for (let i = 0; i < CANES[weight]; i++) {
    const { c: at, r } = oneOf(boughs, draw);
    const a = draw() * ROUND;
    cane(planter, draw, {
      p: [at[0], at[1] + r[1] * 0.55, at[2]],
      dir: [Math.cos(a) * 0.95, 1.35, Math.sin(a) * 0.95],
      long: (0.3 + 0.36 * w) * lerp(0.7, 1.2, draw()),
      leaves: 1.1 * care.leaf,
      flowers: 0.6 * care.bloom,
      isBowed: true,
      tone: 0.02,
      size: 0.75 + 0.14 * weight,
    });
  }
  return finished(g, boughs, h, { canes: 0, hays: 0.8 });
}
