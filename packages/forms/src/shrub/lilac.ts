import {
  type Vec3,
  dot,
  lerp,
  mix,
  oneOf,
  scale,
  smooth,
  sub,
  add,
} from "@gaia/numbers";
import { type Draw, UP, gapOf, wobble } from "../beds/chance.ts";
import { R, SUNUP } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { TINT } from "../paint/paint.ts";
import { between, normalized } from "../paint/turns.ts";
import { tubeOf } from "../tube.ts";
import { type Bough, boughAt, boughsOf } from "./boughs.ts";
import {
  type Grown,
  type Growing,
  type Hues,
  aged,
  finished,
  flowersOf,
  grownBy,
  isOver,
  polar,
} from "./growing.ts";
import { heap } from "./heap.ts";
import { type Stroke, facing, lit, plan } from "./sow.ts";
import { ROUND, anyWay, arch } from "./strokes.ts";

const LILACS: Hues = {
  warm: [
    [R.rose, R.violet],
    [R.rose, R.rose],
  ],
  cool: [
    [R.violet, R.sky],
    [R.violet, R.rose],
  ],
  pale: [
    [R.daisy, R.sun],
    [R.daisy, R.daisy],
  ],
};

/** The ways a cone of flowers can stand. */
const CONES = Array.from({ length: 48 }, (_, i) =>
  normalized(polar(i * 2.4, 0.5 * Math.sqrt((i + 0.5) / 48), 0.9)),
);

/** A cone of small florets: loose dark ones inside, then open ones that lighten toward the sun and close into buds at the tip. */
function conePlan(draw: Draw, up: Vec3, isDry: boolean): readonly Stroke[] {
  const long = lerp(0.15, 0.24, draw());
  const floret = { n: UP, row: TINT, face: 0.75, seed: 0.5, flex: 0.012 };
  return Array.from({ length: 19 }, (_, j): Stroke => {
    const a = j * 2.4;
    if (j < 4) {
      const t = 0.1 + 0.2 * j;
      const o = 0.05 * (1 - t) ** 0.7 * 0.2;
      const w = 0.05 * (1 - 0.6 * t);
      return {
        ...floret,
        p: add(scale(up, long * t), polar(a, o)),
        dir: anyWay(draw),
        w,
        h: w * 0.86,
        mark: MARK.dots,
        tone: -0.24,
        lift: 0,
      };
    }
    const t = (j - 3.5) / 15.5;
    const o = 0.05 * (1 - t) ** 0.7;
    const w = lerp(0.026, 0.013, t);
    const to = dot(normalized([Math.cos(a), 0.4, Math.sin(a)]), SUNUP);
    return {
      ...floret,
      p: add(scale(up, long * t), polar(a, o)),
      dir: anyWay(draw),
      w,
      h: w * 0.86,
      mark: isDry ? MARK.dots : MARK.petal,
      tone:
        lerp(-0.2, 0.05, smooth(-0.5, 0.9, to)) + 0.08 * t + wobble(draw, 0.04),
      lift: 0.008,
    };
  });
}

const HEADS = [4, 6, 9, 11, 14] as const;
const HEAD = [1.25, 1.1, 0.95, 0.88, 0.8] as const;

/** A vase of old stems, a crown held above them in separate boughs, and cones of close flowers at every tip. */
export function lilac(g: Growing): Grown {
  const { planter, draw, w, n, weight, care, temper } = g;
  const h = w * lerp(1.3, 1.6, draw()) + 0.4;
  const first = draw() * ROUND;
  /** How high a bough stands. Now and then one hangs low. */
  const heightOf = (i: number): number => {
    if (i === 0) return 1;
    return i % 4 === 3 ? lerp(0.38, 0.56, draw()) : lerp(0.6, 0.98, draw());
  };
  const crown = Array.from({ length: HEADS[weight] }, (_, i) => {
    const a = first + i * 2.4 + wobble(draw, 0.5);
    const o = i > 0 ? lerp(0.4, 0.72, draw()) : 0.12;
    const k = lerp(0.26, 0.4, draw()) * HEAD[weight];
    const top = h * heightOf(i);
    const tall = lerp(0.42, 0.62, draw());
    const [x, z] = [Math.cos(a) * o * w, Math.sin(a) * o * w * 0.85];
    return boughAt(draw, x, z, w * k, top, tall);
  });
  const [row, near] = oneOf(LILACS[temper], draw);
  const boughs = aged(g, crown, { sink: 0.3 });
  for (const bough of boughs) stem(g, bough);
  heap(planter, draw, boughs, {
    n: n * 0.56,
    care,
    marks: [MARK.leaves, MARK.birch],
    slim: 0.8,
    low: 0.1,
    blooms: flowersOf(g, [12, 26, 50, 74, 106]),
    bloom: (p, d, light) => {
      const up = normalized([d[0] * 0.5, 0.9, d[2] * 0.5]);
      const isDry = isOver(g);
      const key = isDry ? "lilac-dry" : "lilac";
      const variant = planter.unlike(key, p, facing(CONES, up, 6), draw, 0.7);
      const cone = CONES[variant] as Vec3;
      const strokes = plan(key, variant, (own) => conePlan(own, cone, isDry));
      planter.sow(key, variant, strokes, {
        bag: "bloom",
        p,
        turn: between(cone, up),
        size: grownBy(g),
        row: isDry ? R.bark : row,
        into: near,
        share: isDry || near === row ? 0 : 0.25,
        tone: (light - 0.6) * 0.2,
        ...lit(0.4),
      });
    },
  });
  // Suckers and low growth round the stems, so the crown never floats over bare lawn.
  const under = boughsOf(draw, { w: w * 0.62, h: h * 0.3, n: 5, squash: 0.9 });
  heap(planter, draw, under, {
    n: n * 0.13,
    care: { ...care, leaf: 1 },
    tone: -0.05,
  });
  const { radius } = finished(g, under, h);
  return { radius: Math.max(radius, w), height: h + 0.1 };
}

/** The stem of a bough, whole from the ground to the leaves. */
function stem({ planter, draw, weight }: Growing, { c }: Bough): void {
  const root = polar(
    Math.atan2(c[2], c[0]) + wobble(draw, 0.7),
    0.05 + 0.06 * weight * draw(),
    -0.12,
  );
  const d = sub(c, root);
  const how = { sag: -0.02, crook: 0.16, steps: 6 };
  const way: Vec3 = [d[0] * 0.55, d[1], d[2] * 0.55];
  const free = arch(root, way, gapOf(c, root) * 1.02, draw, how);
  const line = free.map((p, i) => mix(p, c, (i / (free.length - 1)) ** 3));
  const thick = 0.011 + 0.006 * weight;
  const seed = Math.trunc(draw() * 90);
  planter.paint.wood.add(
    tubeOf(line, (t) => lerp(thick, 0.005, t), {
      sides: 6,
      uneven: 0.2,
      seed,
    }),
    R.bark,
    -0.17,
  );
}
