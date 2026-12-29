import {
  type Vec3,
  along,
  cross,
  dot,
  lerp,
  oneOf,
  smooth,
  sub,
} from "@gaia/numbers";
import { about, gapOf, squareTo, wobble } from "../beds/chance.ts";
import { type Line, longOf } from "../lines.ts";
import { R, SUNUP } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { normalized } from "../paint/turns.ts";
import { tubeOf } from "../tube.ts";
import { berries } from "./blossom.ts";
import { type Bough, boughAt } from "./boughs.ts";
import {
  type Grown,
  type Growing,
  aged,
  finished,
  flowersOf,
} from "./growing.ts";
import { heap } from "./heap.ts";
import { ROUND, arch, placeOn, runOn, stalk } from "./strokes.ts";

/** Young ones creep, stand like a flame or lean. The old ones hold up plates of green on a bare trunk that the wind has twisted for a hundred years. */
const FORMS = {
  low: { high: (w: number) => w * 0.5 + 0.18, up: 0.35 },
  flame: { high: (w: number) => w * 1.7 + 0.3, up: 0.9 },
  leaning: { high: (w: number) => w * 1.15 + 0.3, up: 0.35 },
  old: { high: (w: number) => w * 0.95 + 0.75, up: 0.35 },
} as const satisfies Readonly<
  Record<string, { high: (w: number) => number; up: number }>
>;
type Form = keyof typeof FORMS;

/** A plate of green held up on a bare limb, or a bough that stands on the ground. */
interface Plume extends Bough {
  readonly isHigh?: boolean;
}

const PLUMES = [5, 7, 10, 14, 17] as const;

function formOf({ draw, weight }: Growing): Form {
  if (weight === 4 || (weight === 3 && draw() < 0.5)) return "old";
  if (draw() < 0.45) return "low";
  return draw() < 0.5 ? "flame" : "leaning";
}

/** Bark lies along the wood in long torn strips, pale toward the sun and cool behind, and the grain turns with the trunk. */
function barked(
  { planter, draw }: Growing,
  line: Line,
  radius: (t: number) => number,
  seed: number,
): void {
  const { wood, bags } = planter.paint;
  const look = { sides: 9, uneven: 0.34, seed };
  wood.add(tubeOf(line, radius, look), R.bark, -0.12);
  const strips = 10 + 150 * longOf(line) * radius(0.4) * 4;
  for (let i = 0; i < strips; i++) {
    const t = draw() * 0.97;
    const a = draw() * ROUND;
    const o = normalized([Math.cos(a), wobble(draw, 0.8), Math.sin(a)]);
    const way = runOn(line, t);
    const side = normalized(squareTo(o, way));
    const sun = dot(side, SUNUP);
    const wide = radius(t);
    const isLit = sun > 0.1;
    bags.leaves.add({
      p: along(placeOn(line, t), side, wide * 1.03),
      n: side,
      dir: along(way, cross(way, side), 0.35),
      w: lerp(0.05, 0.13, draw()),
      h: Math.min(0.02, wide * 0.5) * lerp(0.6, 1.2, draw()),
      mark: oneOf([MARK.streak, MARK.flat, MARK.dab], draw),
      row: stripRow(isLit, draw),
      tone:
        lerp(-0.26, 0, smooth(-0.8, 0.9, sun)) +
        wobble(draw, 0.09) -
        (isLit ? 0.06 : 0),
      face: 0,
      lift: 0.01,
      flex: 0,
      seed: 0.5,
    });
  }
}

function stripRow(isLit: boolean, draw: () => number): number {
  if (isLit && draw() < 0.5) return R.bone;
  return draw() < 0.7 ? R.bark : R.timber;
}

/** A bare branch that forks into three twigs. */
function forked(
  g: Growing,
  from: Vec3,
  way: Vec3,
  long: number,
  wide: number,
  isTwig = false,
): void {
  const { planter, draw } = g;
  const line = arch(from, way, long, draw, {
    sag: 0.05,
    steps: 4,
    crook: 0.5,
  });
  stalk(planter.paint.bags.leaves, line, {
    wide,
    row: draw() < 0.7 ? R.bark : R.bone,
    tone: -0.2,
    flex: 0.002,
    taper: 0.45,
  });
  if (isTwig) return;
  for (let j = 0; j < 3; j++) {
    const at = placeOn(line, lerp(0.35, 0.95, (j + draw()) / 3));
    const out = about(runOn(line, 0.8), 1.5, draw);
    const less = long * lerp(0.45, 0.65, draw());
    forked(g, at, out, less, wide * 0.55, true);
  }
}

/** The trunk and limbs of an old one, and the plates of green at their ends. */
function old(g: Growing, h: number, wind: number): Plume[] {
  const { draw, w, weight, care, solids } = g;
  const [wx, wz] = [Math.cos(wind), Math.sin(wind)];
  const plumes = PLUMES[weight];
  const trunk = Array.from({ length: 9 }, (_, i): Vec3 => {
    const t = i / 8;
    const a = wind + 2.6 + t * 3.6;
    const out = Math.sin(t * 3);
    return [
      wx * h * 0.42 * t * t + Math.cos(a) * 0.13 * h * out,
      h * 0.8 * t - 0.12,
      wz * h * 0.42 * t * t + Math.sin(a) * 0.13 * h * out,
    ];
  });
  const thick = 0.05 + 0.03 * weight;
  const [x, , z] = trunk[2] as Vec3;
  solids.push({ at: [x, 0, z], radius: thick * 1.6, height: h * 0.7 });
  const flared = (t: number): number =>
    thick * lerp(1, 0.4, t) * (1 + 1.1 * (1 - t) ** 6);
  barked(g, trunk, flared, 3);
  const limbs = Array.from({ length: Math.round(plumes * 0.6) }, (_, i) => {
    const t = lerp(0.42, 1, i / (plumes * 0.6 - 1));
    const a = wind + i * 2.4 + wobble(draw, 0.6);
    const from = placeOn(trunk, t);
    const o = w * lerp(0.7, 0.3, t) * lerp(0.75, 1.1, draw());
    const end: Vec3 = [
      from[0] + Math.cos(a) * o + wx * 0.2 * w,
      from[1] + lerp(-0.12, 0.24, draw()) * h,
      from[2] + Math.sin(a) * o + wz * 0.2 * w,
    ];
    const k = w * lerp(0.3, 0.42, draw());
    const way = sub(end, from);
    const arm = arch(
      from,
      [way[0], way[1] + 0.2, way[2]],
      gapOf(from, end),
      draw,
      { sag: 0.1, steps: 5, crook: 0.3 },
    );
    barked(g, arm, (u) => lerp(thick * 0.4, thick * 0.06, u), i + 5);
    for (let j = 0; j < 2 + 3 * care.dry; j++) {
      const at = placeOn(arm, lerp(0.45, 0.98, draw()));
      const out = about(runOn(arm, 0.7), 1.3, draw);
      const long = k * lerp(0.7, 1.2, draw());
      forked(g, at, out, long, 0.006 + 0.0012 * weight);
    }
    const tip = arm.at(-1) as Vec3;
    return {
      c: [tip[0], tip[1] + 0.04, tip[2]],
      r: [k, k * lerp(0.36, 0.5, draw()), k * 0.9],
      tone: wobble(draw, 0.08),
      isHigh: true,
    } satisfies Plume;
  });
  const low = Array.from({ length: Math.ceil(plumes * 0.35) }, (_, i) => {
    const a = i * 2.4 + draw();
    return boughAt(
      draw,
      Math.cos(a) * w * 0.5,
      Math.sin(a) * w * 0.5,
      w * lerp(0.2, 0.3, draw()),
      h * lerp(0.12, 0.24, draw()),
      1.3,
    );
  });
  return [...limbs, ...low];
}

/** The plumes of a young one, which all lean one way. */
function young(
  { draw, w, weight }: Growing,
  form: Exclude<Form, "old">,
  h: number,
  wind: number,
): Plume[] {
  const plumes = PLUMES[weight];
  const tilt = { leaning: 0.45, low: 0.3, flame: 0.08 }[form];
  return Array.from({ length: plumes }, (_, i) => {
    const u = i / plumes;
    const a = i * 2.4 + wobble(draw, 0.7);
    const [out, top, half, tall] =
      form === "low"
        ? [
            w * 0.74 * Math.sqrt(u),
            h * lerp(1, 0.55, u) * lerp(0.75, 1.15, draw()),
            w * lerp(0.26, 0.36, draw()),
            1.3,
          ]
        : [
            w *
              (form === "flame" ? 0.34 : 0.5) *
              Math.sqrt(1 - u) *
              lerp(0.7, 1.1, draw()),
            h * lerp(0.36, 1, u ** 0.9),
            w * lerp(form === "flame" ? 0.34 : 0.4, 0.17, u),
            u < 0.35 ? 1.3 : 0.6,
          ];
    return boughAt(
      draw,
      Math.cos(a) * out + Math.cos(wind) * top * tilt,
      Math.sin(a) * out + Math.sin(wind) * top * tilt,
      half,
      top,
      tall,
    );
  });
}

/** Juniper: blue-green plumes that lean from the wind. */
export function juniper(g: Growing): Grown {
  const { planter, draw, w, n, care } = g;
  const form = formOf(g);
  const wind = draw() * ROUND;
  const { high, up } = FORMS[form];
  const h = high(w);
  const plumes = form === "old" ? old(g, h, wind) : young(g, form, h, wind);
  // Needles drop, and leave gray wood.
  const boughs = aged(g, plumes, { sink: form === "old" ? 0 : 1 }).filter(
    ({ dead }) => dead === undefined || draw() < 0.35,
  );
  heap(planter, draw, boughs, {
    n: n * 0.82,
    care,
    rows: { deep: R.deep, mid: R.blue, lit: R.blue },
    contrast: 0.98,
    under: 0.15,
    tone: -0.01,
    marks: [MARK.ragged, MARK.leaves],
    slim: 0.34,
    twig: 8,
    up,
    fine: 1.05,
    blooms: flowersOf(g, [4, 12, 22, 34, 50]),
    bloom: (p) =>
      berries(planter, draw, {
        p,
        size: 0.09,
        row: R.sky,
        n: 5,
        tone: -0.12,
        dab: 0.17,
      }),
  });
  const ground = boughs.filter(({ isHigh }) => isHigh !== true);
  const { radius } = finished(g, ground, h, {
    canes: 0.4,
    foot: { creep: R.moss },
  });
  return { radius, height: h + 0.2 };
}
