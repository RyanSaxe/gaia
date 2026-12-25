// Rounded garden bushes: hydrangeas, and the loose cottage bush covered in small
// flowers.

import {
  type Vec3,
  add,
  along,
  lerp,
  noise,
  oneOf,
  scale,
} from "@gaia/numbers";
import { wobble } from "../beds/chance.ts";
import { R } from "../paint/light.ts";
import { bunch, mophead, seedHead } from "./blossom.ts";
import { type Bough, boughAt, boughsOf } from "./boughs.ts";
import {
  type Grown,
  type Growing,
  HUES,
  type Hues,
  aged,
  finished,
  flowersOf,
  grownBy,
  isOver,
  stems,
} from "./growing.ts";
import { heap } from "./heap.ts";
import { wall } from "./made.ts";
import { ROUND, anyWay } from "./strokes.ts";

const ROSY: Hues = {
  ...HUES,
  warm: [
    [R.rose, R.coral],
    [R.rose, R.violet],
    [R.rose, R.rose],
  ],
};

/** The domes of a hydrangea at each weight, how wide they are, and the florets in one of its heads. */
const DOMES = [3, 4, 5, 6, 8] as const;
const DOME = [1.1, 1, 0.94, 0.88, 0.8] as const;
const FLORETS = [20, 25, 31, 38, 46] as const;

/** Broad domes that each stand on the ground, one leaning on the next, under round heads. */
export function hydrangea(g: Growing): Grown {
  const { planter, draw, w, n, weight, care, temper } = g;
  const h = w * lerp(0.78, 1.02, draw()) + 0.18;
  const turn = draw() * ROUND;
  const domes = Array.from({ length: DOMES[weight] }, (_, i) => {
    const a = turn + i * 2.4 + wobble(draw, 0.5);
    const o = i > 0 ? lerp(0.5, 0.68, draw()) : 0.12;
    const k = lerp(0.36, 0.52, draw()) * DOME[weight];
    const top = h * (i > 0 ? lerp(0.5, 0.95, draw()) : 1);
    const [x, z] = [Math.cos(a) * o * w, Math.sin(a) * o * w * 0.85];
    return boughAt(draw, x, z, w * k, top, 1.3);
  });
  const boughs = aged(g, domes);
  const [row, near] = oneOf(ROSY[temper], draw);
  const s = lerp(0.085, 0.105, draw()) * grownBy(g);
  // The soil turns one side of a hydrangea another color.
  const soil = draw() * 50;
  heap(planter, draw, boughs, {
    n: n * 0.5,
    care,
    slim: 0.62,
    fine: 1.15,
    twig: 6,
    skirt: 0.1 * h,
    shoots: weight,
    blooms: flowersOf(g, [11, 23, 44, 64, 94]),
    gap: s * 1.9,
    bloom: (at, d, light) => {
      const size = s * lerp(0.75, 1.25, draw());
      // Clear of the leaves, so a head is seen whole.
      const p = along(at, d, size * 0.45);
      if (isOver(g)) {
        // Papery, and kept all winter.
        mophead(planter, draw, {
          p,
          d,
          size: size * 0.85,
          row: R.bark,
          near: R.straw,
          light,
          tone: -0.02,
          n: 15,
        });
        return;
      }
      const turned = noise(p[0] * 0.9 + soil, p[2] * 0.9) + wobble(draw, 0.2);
      mophead(planter, draw, {
        p,
        d,
        size,
        row: turned > 0.52 ? near : row,
        near: row,
        light,
        n: FLORETS[weight],
      });
    },
  });
  stems(g, boughs, h);
  return finished(g, boughs, h);
}

const COTTAGE = [4, 6, 8, 9, 12] as const;

/** The greatest cottage bush has climbed over a garden wall that stands before it. Two of its boughs lie over the top, and the wall shows between them. */
function overWall(g: Growing, boughs: readonly Bough[]): readonly Bough[] {
  const { draw, w } = g;
  const a = 1.75 + wobble(draw, 0.9);
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const o = w * 0.7;
  wall(g, {
    x: c * o,
    z: s * o,
    a: a + Math.PI / 2,
    long: w * 1.75,
    high: 0.62,
  });
  const over = [-0.5 * w, 0.3 * w].map((e) =>
    boughAt(
      draw,
      c * o * 0.86 - s * e,
      s * o * 0.86 + c * e,
      w * lerp(0.2, 0.26, draw()),
      lerp(0.85, 1.15, draw()),
      0.95,
    ),
  );
  const behind = boughs.map((bough, i): Bough => {
    const [x, y, z] = bough.c;
    if (i === 0 || c * x + s * z <= o * 0.4) return bough;
    return { ...bough, c: [x - c * o * 0.48, y, z - s * o * 0.48] };
  });
  return [...behind, ...over];
}

/** The heart of a small flower of each ramp. */
function eyeOf(row: number): number {
  return row === R.gold ? R.coral : R.sun;
}

/** A loose bush covered in small open flowers. */
export function cottage(g: Growing): Grown {
  const { planter, draw, w, n, weight, care, temper } = g;
  const h = w * lerp(0.72, 0.95, draw()) + 0.16;
  const turn = draw() * ROUND;
  const own = boughsOf(draw, {
    w: w * 0.95,
    h,
    n: COTTAGE[weight],
    squash: lerp(0.62, 0.85, draw()),
    turn,
    low: 0.36,
    spread: 0.68 + 0.02 * weight,
    wide: 0.42 - 0.02 * weight,
  });
  const [row, near] = oneOf(HUES[temper], draw);
  const boughs = aged(g, weight === 4 ? overWall(g, own) : own);
  const size = grownBy(g);
  heap(planter, draw, boughs, {
    n: n * 0.58,
    care,
    slim: 0.58,
    skirt: 0.1 * h,
    shoots: 3 + 2 * weight,
    blooms: flowersOf(g, [30, 66, 128, 185, 260]),
    bloom: (p, d, light) => {
      if (isOver(g)) {
        for (let i = 0; i < 3; i++) {
          const at: Vec3 = add(p, scale(anyWay(draw), 0.12));
          seedHead(planter.paint.bags.bloom, draw, at, 0.03);
        }
        return;
      }
      bunch(planter, draw, {
        p,
        d,
        row,
        near,
        eye: eyeOf(row),
        light,
        many: 5 + Math.trunc(draw() * 3),
        size: 0.03 * size,
        wide: 0.088 * size,
      });
    },
  });
  stems(g, boughs, h);
  return finished(g, boughs, h);
}
