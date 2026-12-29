// What all shrubs share: how years without care change their boughs, and what
// gathers at their feet.

import { type Vec3, along, lerp, oneOf, smooth, sub } from "@gaia/numbers";
import { type Draw, UP, about, calm, gapOf, wobble } from "../beds/chance.ts";
import type { Post, Weight } from "../form.ts";
import { R, SUNUP } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { TINT } from "../paint/paint.ts";
import { after, between, normalized } from "../paint/turns.ts";
import { bunch } from "./blossom.ts";
import { type Bough, footOf, rimOf, topOf } from "./boughs.ts";
import type { Care } from "./care.ts";
import { type Foot, type Reach, foot } from "./foot.ts";
import { heap } from "./heap.ts";
import { cane, hay, mat, straps } from "./low.ts";
import {
  type Planter,
  type Stroke,
  lit,
  plan,
  run,
  sheet,
  yawed,
} from "./sow.ts";
import { ROUND, arch, placeOn, runOn, stalk } from "./strokes.ts";

/** The temper of the flowers. */
export type Temper = "warm" | "cool" | "pale";

/** Two ramps of flowers that belong together: most of them, and some. */
export type Hue = readonly [row: number, near: number];
export type Hues = Readonly<Record<Temper, readonly Hue[]>>;

/** Close neighbors of one color family for every temper. */
export const HUES: Hues = {
  warm: [
    [R.rose, R.coral],
    [R.coral, R.gold],
    [R.rose, R.rose],
    [R.gold, R.sun],
  ],
  cool: [
    [R.sky, R.violet],
    [R.violet, R.sky],
    [R.sky, R.sky],
  ],
  pale: [
    [R.daisy, R.sun],
    [R.daisy, R.daisy],
    [R.daisy, R.rose],
  ],
};

/** Leaves and flowers grow a little with the shrub, so a giant is not made of crumbs and a seedling carries no cabbage. */
const GROWN = [0.58, 0.8, 1, 1.16, 1.42] as const;

/** A plant about to be painted round the origin. */
export interface Growing {
  readonly planter: Planter;
  readonly draw: Draw;
  readonly care: Care;
  readonly weight: Weight;
  readonly temper: Temper;
  /** Half its width, and the strokes it may spend. */
  readonly w: number;
  readonly n: number;
  /** Where it adds what a person cannot walk through. */
  readonly solids: Post[];
}

/** The ground it covers, and its height, in meters. */
export interface Grown {
  readonly radius: number;
  readonly height: number;
}

export const grownBy = ({ weight }: Pick<Growing, "weight">): number =>
  GROWN[weight];

/** A place at an angle and a distance from the origin. */
export const polar = (a: number, o: number, y = 0): Vec3 => [
  Math.cos(a) * o,
  y,
  Math.sin(a) * o,
];

/** Uncut grass gathers in two or three uneven tufts behind a plant and beside it. It never stands in a row before it. */
export function sheaves(
  { planter, draw, care, w }: Pick<Growing, "planter" | "draw" | "care" | "w">,
  reach: Reach,
  many: number,
  high: (i: number) => number,
): void {
  const back = Math.atan2(-SUNUP[2], -SUNUP[0]);
  const count = 2 + (w > 1 ? 1 : 0) + Math.trunc(draw() * 2);
  const tufts = Array.from(
    { length: count },
    (_, i) => back + (i % 2 === 0 ? -1 : 1) * lerp(0.15, 1.7, draw()),
  );
  for (let i = 0; i < Math.round(many); i++) {
    const tuft = tufts[Math.floor(draw() ** 1.5 * count)] as number;
    const a = tuft + wobble(draw, 0.55);
    const o = reach(a) * lerp(0.72, 1.06, draw());
    const [x, , z] = polar(a, o);
    hay(planter, draw, {
      x,
      z,
      high: high(i),
      n: 6,
      dry: 0.3 + 0.4 * care.dry,
    });
  }
}

export interface Neglect {
  /** How much bramble and tall grass there is, against the usual. */
  readonly canes?: number;
  readonly hays?: number;
}

/** What moves in when nobody comes: canes through the middle, tall grass at the foot. */
function neglect(
  g: Growing,
  reach: Reach,
  { canes = 1, hays = 1 }: Neglect,
): void {
  const { planter, draw, care, w } = g;
  if (care.wild > 0.5) {
    const most = canes * care.wild ** 3 * (1.2 + 4 * w);
    // How many come is drawn anew after each of them.
    for (let i = 0; i < Math.round(most * (0.6 + 0.8 * draw())); i++) {
      const a = draw() * ROUND;
      const o = reach(a) * lerp(0.35, 0.95, draw());
      cane(planter, draw, {
        p: polar(a, o),
        dir: [Math.cos(a) * 0.6, 1.5, Math.sin(a) * 0.6],
        long: lerp(0.6, 1.1, draw()) * Math.min(0.25 + 0.6 * w, 1.05 * w),
        leaves: 0.9,
        flowers: 0.35,
        size: 0.62 + 0.24 * w,
      });
    }
  }
  if (care.wild <= 0.3) return;
  const many = hays * care.wild * care.wild * (0.2 + 6 * w);
  sheaves(g, reach, many, () => lerp(0.34, 0.62, draw()) * (0.45 + 0.35 * w));
}

const TWIGS = run(0, 48);
/** A bare twig a meter long that grows up from the origin and forks twice. */
function twigPlan(draw: Draw): readonly Stroke[] {
  const { leaves } = sheet();
  const line = arch([0, 0, 0], UP, 1, draw, {
    sag: 0.05,
    steps: 5,
    crook: 0.55,
    floor: -9,
  });
  const wood = { row: TINT, n: SUNUP };
  stalk(leaves, line, { ...wood, wide: 0.016, tone: 0, flex: 0.006 });
  for (let j = 0; j < 2; j++) {
    const side = arch(
      placeOn(line, lerp(0.4, 0.8, draw())),
      about(runOn(line, 0.6), 1.5, draw),
      lerp(0.3, 0.5, draw()),
      draw,
      { steps: 3, sag: 0, crook: 0.6, floor: -9 },
    );
    stalk(leaves, side, { ...wood, wide: 0.009, tone: 0.02, flex: 0.008 });
  }
  return leaves.all;
}

/** The branch inside a bough, gray and forked, as it shows when the leaves have gone. It runs from the root to every side of the bough. */
export function bareLimb(
  { planter, draw, weight }: Growing,
  { c, r }: Bough,
  twigs: number,
  thick = 1,
): void {
  const { leaves } = planter.paint.bags;
  const root: Vec3 = [
    c[0] * 0.16 + wobble(draw, 0.08),
    -0.04,
    c[2] * 0.16 + wobble(draw, 0.08),
  ];
  const end: Vec3 = [c[0], Math.max(0.1, c[1] - r[1] * 0.1), c[2]];
  const d = sub(end, root);
  const long = gapOf(end, root);
  const wide = (0.008 + 0.0035 * weight) * thick;
  const line = arch(
    root,
    [d[0] * 0.8, d[1] + long * 0.25, d[2] * 0.8],
    long * 1.04,
    draw,
    { sag: 0.14, steps: 6, crook: 0.24 },
  );
  const wood = { flex: 0.003, taper: 0.55 };
  stalk(leaves, line, { ...wood, wide, row: R.bark, tone: -0.28 });
  // The sun lies along one side of it.
  stalk(
    leaves,
    line.map((p) => along(p, SUNUP, wide * 0.8)),
    { ...wood, wide: wide * 0.4, row: R.bone, tone: -0.24 },
  );
  const count = Math.max(2, twigs - 1);
  for (let i = 0; i < count; i++) {
    const t = lerp(0.42, 1, (i + draw()) / count);
    const from = placeOn(line, t);
    const a = i * 2.4 + draw();
    const y = lerp(-0.1, 1, draw());
    const q = Math.sqrt(1 - y * y);
    const to: Vec3 = [
      c[0] + Math.cos(a) * q * r[0],
      c[1] + y * r[1],
      c[2] + Math.sin(a) * q * r[2],
    ];
    const variant = planter.unlike("twig", from, TWIGS, draw, 0.5);
    const up = between(UP, normalized(sub(to, from)));
    planter.sow("twig", variant, plan("twig", variant, twigPlan), {
      bag: "leaves",
      p: from,
      turn: after(up, yawed(draw() * ROUND)),
      size: gapOf(to, from) * lerp(0.6, 0.95, draw()),
      row: draw() < 0.9 ? R.bark : R.bone,
      tone: -0.29 + 0.1 * y,
      ...lit(0.5),
    });
  }
}

export interface Aging {
  /** How far its boughs sink to the ground. */
  readonly sink?: number;
}

/** What the years have done to the boughs. A tired bush has one that is dying. A failing one has lost a third, and light falls through them. In a ruined one half are bare wood, the heart has gone, and what still lives has sunk outward to the ground. Gives back the boughs that still bear leaves. */
export function aged<T extends Bough>(
  g: Growing,
  boughs: readonly T[],
  { sink = 1 }: Aging = {},
): readonly T[] {
  const { draw, care, weight } = g;
  if (care.dry < 0.15) return boughs;
  // Dying starts at the top and in the heart. What stands on the ground lasts longest, so nothing is left hanging.
  const high = Math.max(...boughs.map(topOf));
  const order = boughs
    .map((bough, i) => {
      const heart = i === 0 ? -0.6 * care.lean : 0;
      return { i, bough, by: draw() + heart - 1.2 * (topOf(bough) / high) };
    })
    .toSorted((a, b) => a.by - b.by);
  const dying = Math.max(
    1,
    Math.round(boughs.length * lerp(0.04, 0.92, care.dry)),
  );
  const bare = Math.round(dying * smooth(0.3, 0.8, care.dry) * 0.75);
  const now = order.map(({ i, bough }, rank) => {
    const low = care.lean > 0.5 ? 1 - 0.3 * care.lean * sink * draw() : 1;
    if (rank >= dying) return { i, rank, bough: sunk(bough, low, sink, care) };
    const dead = { ...bough, dead: lerp(0.7, 1, draw()) };
    bareLimb(g, dead, 4 + weight);
    return { i, rank, bough: dead };
  });
  const all = now.toSorted((a, b) => a.i - b.i);
  const left = all.filter(({ rank }) => rank >= bare);
  return (left.length > 1 ? left : all).map(({ bough }) => bough);
}

/** A bough that has sunk outward, where a plant has fallen open. Anchored boughs with `sink: 0` stay seated on their woody arms. */
function sunk<T extends Bough>(
  bough: T,
  low: number,
  sink: number,
  { lean }: Care,
): T {
  if (lean <= 0.5 || sink <= 0) return bough;
  const { c, r } = bough;
  const out = 1 + 0.12 * lean * sink;
  return {
    ...bough,
    c: [c[0] * out, c[1] * low, c[2] * out],
    r: [r[0], r[1] * low, r[2]],
  };
}

/** How many flowers of a species open, of those that open at its best at each weight. */
export const flowersOf = (
  { weight, care }: Growing,
  best: readonly [number, number, number, number, number],
): number => Math.round(best[weight] * (care.bloom + 0.3 * care.seed));

/** Whether the next of those has gone over and stands on as a seed head. */
export const isOver = ({ draw, care }: Growing): boolean =>
  draw() < (0.3 * care.seed) / (care.bloom + 0.3 * care.seed);

const COMPANY = [0, 0.5, 2, 4, 6] as const;

/** The small things that gather at the feet of an established shrub: creeping flowers, a fan of leaves, a low mound. Older shrubs keep more company. */
function company(g: Growing, reach: Reach, share = 1): void {
  const { planter, draw, weight, care, temper } = g;
  const count = Math.round(share * COMPANY[weight] * lerp(0.7, 1.2, draw()));
  const side = draw() * ROUND;
  const guests = HUES[oneOf<Temper>(["cool", "pale", temper], draw)];
  const [row, near] = oneOf(guests, draw);
  for (let i = 0; i < count; i++) {
    const a = side + i * 0.95 + wobble(draw, 0.7);
    const o = reach(a);
    const kind = draw();
    if (kind < 0.55) {
      const [x, , z] = polar(a, o + 0.12);
      mat(planter, draw, {
        x,
        z,
        w: lerp(0.24, 0.42, draw()),
        row,
        near,
        flowers: care.bloom,
        n: 80,
        eye: row === R.daisy ? R.sun : undefined,
      });
    } else if (kind < 0.8) {
      const [x, , z] = polar(a, o + 0.05);
      straps(planter, draw, {
        x,
        z,
        long: lerp(0.28, 0.46, draw()),
        n: 13,
        wide: 0.017,
        dry: care.dry,
      });
    } else mound(g, a, o, [row, near]);
  }
}

/** A low mound of leaves with a few small flowers. */
function mound(
  { planter, draw, care }: Growing,
  a: number,
  o: number,
  [row, near]: Hue,
): void {
  const s = lerp(0.16, 0.26, draw());
  const boughs = [
    { c: polar(a, o, s * 0.3), r: [s * 1.2, s * 0.75, s] },
    { c: polar(a + 0.25, o, s * 0.2), r: [s, s * 0.6, s] },
  ] as const;
  heap(planter, draw, boughs, {
    n: 130,
    rows: { mid: R.blue, lit: R.leaf },
    blooms: Math.round(6 * care.bloom),
    bloom: (p, d, light) =>
      bunch(planter, draw, {
        p,
        d,
        row,
        near,
        many: 3,
        size: 0.022,
        wide: 0.05,
        light,
      }),
  });
}

/** Stems that leave one root and carry the lowest boughs, with deep shade among them. */
export function stems(
  { planter, draw, weight }: Growing,
  boughs: readonly Bough[],
  h: number,
): void {
  const { leaves } = planter.paint.bags;
  for (const bough of boughs) {
    if (footOf(bough) >= 0.35 * h || bough.dead !== undefined) continue;
    const [x, , z] = bough.c;
    const a = Math.atan2(z, x) + wobble(draw, 0.5);
    const o = Math.hypot(x, z);
    for (let i = 0; i < (weight > 2 ? 1 : 2); i++) {
      const from = polar(
        a + wobble(draw, 0.7),
        o * lerp(0.35, 0.65, draw()),
        -0.05,
      );
      const way: Vec3 = [
        Math.cos(a + wobble(draw, 2)) * 0.5,
        1,
        Math.sin(a + wobble(draw, 2)) * 0.5,
      ];
      const line = arch(from, way, 0.26 * h + 0.06, draw, {
        sag: 0.1,
        steps: 2,
        crook: 0.3,
      });
      stalk(leaves, line, {
        wide: 0.004 + 0.001 * weight,
        row: R.bark,
        tone: -0.2,
        flex: 0.002,
        taper: 0.6,
        n: [0, -1, 0],
      });
    }
    const e = 0.15 * h + 0.03;
    for (const u of [0.45, 0.8]) {
      leaves.add({
        p: [x * u + wobble(draw, e), e * 0.9, z * u + wobble(draw, e)],
        n: calm(UP, 0.3),
        dir: [1, 0.1, 0.1],
        w: e * 1.9,
        h: e,
        mark: MARK.ragged,
        row: R.deep,
        tone: -0.19,
        face: 0.9,
        flex: 0,
        seed: 0.5,
      });
    }
  }
}

export interface Finish extends Neglect {
  /** How much company it keeps, against the usual. */
  readonly guests?: number;
  readonly foot?: Pick<Foot, "creep" | "tall">;
}

/** What stands and creeps round the boughs of a shrub `h` meters high, and how large the whole is. */
export function finished(
  g: Growing,
  boughs: readonly Bough[],
  h: number,
  { guests, foot: at = {}, ...wild }: Finish = {},
): Grown {
  const { planter, draw, w, care } = g;
  const reach = rimOf(boughs, { least: 0.08 });
  company(g, reach, guests);
  neglect(g, reach, wild);
  foot(planter, draw, {
    reach,
    n: 40 + 60 * w,
    wild: care.wild,
    high: h,
    ...at,
  });
  return { radius: w * 1.1, height: h + 0.1 };
}
