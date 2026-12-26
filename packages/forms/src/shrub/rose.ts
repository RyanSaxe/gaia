import { type Vec3, add, along, lerp, oneOf, scale } from "@gaia/numbers";
import { UP, about, calm, strayed, wobble } from "../beds/chance.ts";
import type { Weight } from "../form.ts";
import { R, SUNUP } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { layRoundwood } from "../roundwood.ts";
import { roseHead } from "./blossom.ts";
import { type Bough, boughsOf } from "./boughs.ts";
import {
  type Grown,
  type Growing,
  type Hues,
  aged,
  finished,
  flowersOf,
  grownBy,
  isOver,
  stems,
} from "./growing.ts";
import { heap } from "./heap.ts";
import {
  type Stroke,
  lit,
  nearest,
  placedAt,
  plan,
  run,
  sheet,
  yawed,
} from "./sow.ts";
import { TRUE, arch, leaf, placeOn, stalk } from "./strokes.ts";
import type { Line } from "../lines.ts";

const ROSES: Hues = {
  warm: [
    [R.rose, R.lily],
    [R.coral, R.rose],
    [R.rose, R.rose],
  ],
  cool: [
    [R.violet, R.rose],
    [R.violet, R.violet],
  ],
  pale: [
    [R.daisy, R.rose],
    [R.sun, R.daisy],
  ],
};

/** How long a cane is against its leaves. */
const LENGTHS = [0.2, 0.36, 0.55, 0.8] as const;
const ALIKE = 24;

/** A cane that leaves its bush, bows low and carries leaves in handfuls. */
function canePlan(
  draw: () => number,
  variant: number,
): { readonly leaves: readonly Stroke[]; readonly line: Line } {
  const long = LENGTHS[Math.floor(variant / ALIKE)] as number;
  const { leaves } = sheet();
  const line = arch([0, 0, 0], [0.8, 1.25, 0], long, draw, {
    sag: 3.1,
    steps: 7,
    floor: -9,
  });
  const count = Math.round(11 * long) + 2;
  stalk(leaves, line, {
    wide: 0.0065,
    row: draw() < 0.7 ? R.moss : R.deep,
    tone: -0.16,
    flex: 0.0115,
    n: SUNUP,
  });
  for (let j = 0; j < count; j++) {
    const t = lerp(0.25, 1, (j + draw()) / count);
    const p = placeOn(line, t);
    for (let e = 0; e < 3; e++) {
      leaf(leaves, {
        p,
        dir: add(strayed(draw, 2, 1, 2), [0, 0.3, 0]),
        long: 0.066,
        wide: 0.034,
        row: t > 0.6 ? R.leaf : R.deep,
        tone: lerp(-0.1, 0.07, t) + wobble(draw, 0.05),
        mark: MARK.dab,
        keep: TRUE,
      });
    }
  }
  return { leaves: leaves.all, line };
}

/** An arch a stride deep that somebody gave a great rose to climb. */
interface Bower {
  /** A place on its middle, from one foot at 0 to the other at 1. */
  readonly on: (t: number) => Vec3;
  readonly rise: number;
  readonly across: Vec3;
  readonly deep: number;
}

const BOUGHS = [3, 5, 7, 8, 10] as const;
const CANES = [4, 7, 11, 16, 24] as const;

/** The boughs that have climbed over a bower. */
function vault({ draw, weight, care }: Growing, bower: Bower): Bough[] {
  const { on, across, deep } = bower;
  return Array.from({ length: 26 }, (_, i): Bough => {
    const t = (Math.floor(i / 2) + wobble(draw, 0.5) + 0.5) / 13;
    const side = (i % 2 === 0 ? -1 : 1) * deep * lerp(0.5, 1, draw());
    const k = lerp(0.2, 0.33, draw()) * (0.7 + 0.1 * weight);
    return {
      c: along(on(t), across, side),
      r: [k, k * 0.92, k],
      tone: wobble(draw, 0.1),
    };
  }).filter(() => draw() > 0.5 * (1 - care.leaf));
}

/** The laths of a bower, and what keeps a walker out of its feet. */
function lattice(
  { planter, draw, care, solids }: Growing,
  { on, across, deep }: Bower,
): void {
  const { wood } = planter.paint;
  for (const e of [0, 1]) solids.push({ at: on(e), radius: deep, height: 1 });
  for (const side of [-deep, 0, deep]) {
    const hoop = Array.from({ length: 15 }, (_, i): Vec3 => {
      const foot = i === 0 || i === 14 ? -0.1 : 0;
      return add(along(on(i / 14), across, side), [0, foot, 0]);
    });
    const how = { row: R.timber, tone: -0.1, sides: 5, uneven: 0.12, seed: 3 };
    layRoundwood(wood, { line: hoop, radius: () => 0.024, ...how });
  }
  for (let i = 1; i < 10; i++) {
    const from = along(on(i / 10), across, -deep);
    const loose = wobble(draw, 0.05 * care.dry);
    const to = along(on(i / 10 + loose), across, deep);
    const how = { row: R.timber, tone: -0.14, sides: 4, uneven: 0.1, seed: i };
    layRoundwood(wood, { line: [from, to], radius: () => 0.014, ...how });
  }
}

/** Under a bower there is a bush round each foot. */
const bushes = ({ draw, w }: Growing, { on, rise }: Bower): Bough[] =>
  [0, 1].flatMap((e) => {
    const [x, , z] = on(e);
    return boughsOf(draw, {
      x,
      z,
      w: w * lerp(0.34, 0.46, draw()),
      h: rise * lerp(0.32, 0.48, draw()),
      n: 4,
      squash: 1,
    });
  });

const bushOf = ({ draw, w, weight }: Growing, high: number): Bough[] =>
  boughsOf(draw, {
    w: w * 0.8,
    h: high * 0.85,
    n: BOUGHS[weight],
    squash: lerp(0.62, 0.9, draw()),
    low: 0.34,
    spread: 0.72,
    wide: 0.4,
  });

/** Whether this rose has been given an arch to climb. */
const hasBower = (weight: Weight, draw: () => number): boolean =>
  weight === 4 || (weight === 3 && draw() < 0.5);

/** An old garden rose: arching canes, open leaf, and heavy blooms that weigh the tips down. */
export function rose(g: Growing): Grown {
  const { planter, draw, w, n, weight, care, temper } = g;
  const high = w * lerp(0.8, 1, draw()) + 0.3;
  const isBower = hasBower(weight, draw);
  const span = w * 0.62;
  const rise = lerp(2.1, 2.4, draw()) * (weight === 4 ? 1 : 0.85);
  const turn = wobble(draw, 1.7);
  const bower: Bower = {
    rise,
    deep: weight === 4 ? 0.42 : 0.3,
    across: [-Math.sin(turn), 0, Math.cos(turn)],
    on: (t) => {
      const a = t * Math.PI;
      const u = -Math.cos(a) * span * (1 - 0.08 * Math.sin(a));
      return [
        u * Math.cos(turn),
        Math.sin(a) ** 0.55 * rise,
        u * Math.sin(turn),
      ];
    },
  };
  const over = isBower ? vault(g, bower) : [];
  const feet = isBower ? bushes(g, bower) : aged(g, bushOf(g, high));
  const boughs = [...over, ...feet];
  const [row, near] = oneOf(ROSES[temper], draw);
  const head = (p: Vec3, d: Vec3, light: number, s: number): void => {
    if (isOver(g)) {
      planter.paint.bags.bloom.add({
        p,
        n: calm(SUNUP),
        dir: UP,
        w: 0.024,
        h: 0.02,
        mark: MARK.dab,
        row: draw() < 0.7 ? R.lily : R.clay,
        tone: 0,
        face: 0.8,
        lift: 0.02,
        seed: 0.5,
        flex: 0.01,
      });
      return;
    }
    roseHead(planter, draw, {
      p: along(p, d, s * 0.8),
      d,
      size: s * grownBy(g) * lerp(0.7, 1.2, draw()),
      row: draw() < 0.2 ? near : row,
      light,
    });
  };
  heap(planter, draw, boughs, {
    n: n * 0.52,
    care,
    marks: [MARK.birch, MARK.leaves],
    slim: 0.58,
    skirt: 0.1 * high,
    shoots: 2 + weight,
    blooms: flowersOf(g, [15, 32, 62, 96, 150]),
    bloom: (p, d, light) => head(p, d, light, 0.056),
  });
  if (isBower) lattice(g, bower);
  canes(g, boughs, isBower ? undefined : high, head);
  const h = isBower ? rise + 0.35 : high;
  stems(g, feet, isBower ? rise * 0.4 : high);
  return finished(g, feet, h);
}

/** Canes leave at every height, bow low under their own flowers and nod toward the ground. Those of a rose without a bower are longer the higher it is. */
function canes(
  g: Growing,
  boughs: readonly Bough[],
  high: number | undefined,
  head: (p: Vec3, d: Vec3, light: number, size: number) => void,
): void {
  const { draw, weight, care } = g;
  for (let i = 0; i < CANES[weight]; i++) {
    const usual = (): number =>
      high === undefined
        ? 0.55
        : high * lerp(0.34, 0.62, draw()) * (0.78 + 0.055 * weight);
    const line = cane(g, i, oneOf(boughs, draw), usual);
    const isClear = (line[7] as Vec3)[1] > 0.22;
    if (!isClear || draw() >= care.bloom + 0.3 * care.seed) continue;
    for (let j = 0; j < 4; j++) {
      const off = scale(strayed(draw, 0.07, 0.05, 0.07), grownBy(g));
      const p = add(placeOn(line, 1 - 0.07 * j), off);
      head(p, about(UP, 1.2, draw), 0.7, 0.046);
    }
  }
}

/** Lays one cane that leaves a bough, and gives back the line it runs along. */
function cane(
  g: Growing,
  i: number,
  { c, r }: Bough,
  usual: () => number,
): Line {
  const { planter, draw, care } = g;
  const grown = grownBy(g);
  const a = i * 2.4 + draw();
  const y = lerp(-0.1, 0.8, draw());
  const long =
    (1 - 0.55 * Math.max(0, y)) *
    usual() *
    (1 + 0.3 * care.shaggy) *
    lerp(0.5, 1.1, draw());
  const out = lerp(0.5, 1.1, draw());
  const from: Vec3 = [
    c[0] + Math.cos(a) * r[0] * 0.6,
    c[1] + r[1] * y,
    c[2] + Math.sin(a) * r[2] * 0.6,
  ];
  const length = nearest(LENGTHS, long / grown);
  const size = grown * lerp(1, long / grown / (LENGTHS[length] as number), 0.8);
  const few = run(length * ALIKE, ALIKE);
  const variant = planter.unlike("rose-cane", from, few, draw, long);
  const { leaves, line } = plan("rose-cane", variant, canePlan);
  const at = {
    p: from,
    turn: yawed(a, 0.25 * (out - 0.8) + 0.15 * care.lean),
    size,
  };
  planter.sow("rose-cane", variant, leaves, {
    ...at,
    bag: "leaves",
    ...lit(0.35),
    full: Math.min(1, (7 + (leaves.length - 7) * care.leaf) / leaves.length),
  });
  return line.map((p) => placedAt(p, at));
}
