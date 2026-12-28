// Firs: spires of drooping boughs, light on top and dark beneath, that lift at
// their tips. Each bough is one flat fan of needles.

import {
  TAU,
  type Vec3,
  add,
  along,
  clamp,
  dot,
  lerp,
  oneOf,
  scale,
  smooth,
  sub,
} from "@gaia/numbers";
import type { Draw } from "../beds/chance.ts";
import { limbOf } from "../limb.ts";
import { type Line, curve, pointOn } from "../lines.ts";
import { R, SUNUP } from "../paint/light.ts";
import { PER_MARK } from "../paint/marks.ts";
import type { Paint } from "../paint/paint.ts";
import { normalized } from "../paint/turns.ts";
import { type Ask, type Trunk, bole } from "./bole.ts";
import { crook, dead, kneesOf } from "./dead.ts";
import { raised, timber } from "./growth.ts";
import type { Thick } from "./grow.ts";
import type { Stance } from "./natures.ts";
import { firShade, firTwig, frond } from "./needles.ts";
import { strand } from "./twigs.ts";
import { weathered } from "./weather.ts";
import type { Fate } from "./wither.ts";

/** How a fir stands. Every seed is one of these. */
interface Form {
  /** Half its width, how far its boughs droop and how fast they shorten toward the top. */
  readonly wide: number;
  readonly droop: number;
  readonly power: number;
  /** How uneven its tiers are, and the share that are short on one side. */
  readonly ragged: number;
  readonly gap: number;
  /** Whether it lost its top once and grew two. */
  readonly isTwin?: boolean;
}
const FORMS: readonly Form[] = [
  // A narrow column that has shed snow all its life.
  { wide: 0.82, droop: 1.35, power: 0.72, ragged: 0.3, gap: 0 },
  // Broad, with a skirt on the grass.
  { wide: 1.22, droop: 0.8, power: 1, ragged: 0.3, gap: 0 },
  // Gap-toothed: whole tiers short on one side.
  { wide: 1.08, droop: 1, power: 0.8, ragged: 0.75, gap: 0.34 },
  { wide: 1.05, droop: 1, power: 0.86, ragged: 0.4, gap: 0.08, isTwin: true },
  { wide: 0.98, droop: 1.1, power: 0.86, ragged: 0.42, gap: 0.12 },
];

interface Spire {
  readonly at: Vec3;
  readonly high: number;
  /** About how many marks it may have. */
  readonly n: number;
  readonly fate: Fate;
  readonly stance: Stance;
  readonly isDead?: boolean;
}

/** One bough: where it leaves which line, the angle, and how long it is. */
interface Bough {
  readonly on: Line;
  readonly t: number;
  readonly a: number;
  readonly long: number;
  /** How far up the crown it is, 0 to 1. */
  readonly f: number;
  readonly isBare: boolean;
}

/** One fir while it is painted. */
interface Fir extends Spire {
  readonly ask: Ask;
  readonly draw: Draw;
  readonly form: Form;
  readonly isDead: boolean;
  /** How far up its lowest boughs are, and half its width. */
  readonly low: number;
  readonly wide: number;
  readonly line: Line;
  readonly thick: Thick;
  /** The angle of its bad side, and that of its short one. */
  readonly sick: number;
  readonly short: number;
  /** How far up a second leader leaves it. */
  readonly split: number;
}

function firOf(ask: Ask, draw: Draw, asked: Spire): Fir {
  const { at, high: h, stance, isDead = false } = asked;
  const form = oneOf(FORMS, draw);
  const isDrawn = stance === "reaching";
  const wind = stance === "leaning" ? 0.12 * h : 0;
  const blow = draw() * TAU;
  const sick = draw() * TAU;
  const short = draw() * TAU;
  const split = 0.56 + 0.12 * draw();
  const lean = ([x, y, z]: Vec3): Vec3 => {
    const up = (y / h) ** 1.5;
    const off: Vec3 = [
      x + Math.cos(blow) * wind * up,
      y,
      z + Math.sin(blow) * wind * up,
    ];
    return add(off, at);
  };
  const stem: readonly Vec3[] = [
    [0, 0, 0],
    [0.004 * h, h * 0.4, 0],
    [-0.004 * h, h * 0.75, 0.004 * h],
    [0, h * 0.99, 0],
  ];
  const foot = 0.0165 * h;
  return {
    ...asked,
    ask,
    draw,
    form,
    isDead,
    low: isDrawn ? 0.23 : 0.05 + 0.02 * ask.weight,
    wide: (isDrawn ? 0.17 : 0.225) * form.wide,
    line: curve(stem.map(lean), 30),
    thick: (t) => foot * (0.03 + 0.97 * (1 - t) ** 0.9),
    sick,
    short,
    split,
  };
}

/** Darkens what was painted since a paint held so many limbs and marks: a stem stands in the shade of its own boughs. */
function shaded(
  { wood: { sweeps }, bags: { solids } }: Paint,
  limbs: number,
  marks: number,
  deep: (y: number) => number,
): void {
  for (const [i, sweep] of sweeps.entries()) {
    if (i < limbs) continue;
    const tone = sweep.tone.map(
      (value, v) => value - deep(sweep.positions[v * 3 + 1] as number),
    );
    sweeps[i] = { ...sweep, tone };
  }
  const { numbers } = solids;
  for (let i = marks * PER_MARK; i < numbers.length; i += PER_MARK) {
    const y = numbers[i + 1] as number;
    numbers[i + 14] = (numbers[i + 14] as number) - deep(y);
  }
}

function trunkOf({ ask, draw, high: h, n, isDead, low, ...rest }: Fir): Trunk {
  const { line, thick } = rest;
  const { paint } = ask.planter;
  const limbs = paint.wood.sweeps.length;
  const marks = paint.bags.solids.count;
  const trunk = bole({ ...ask, H: h }, draw, {
    line,
    thick,
    roots: 0.9,
    kind: isDead ? "silver" : "furrowed",
    marks: n * (isDead ? 0.12 : 0.05),
  });
  if (isDead) {
    weathered(paint, trunk.limb, {
      line,
      n: n * 0.3,
      seed: 7,
      row: R.bone,
      tone: -0.135,
      size: Math.sqrt(h / 9) * 0.9,
      rags: 0.5,
    });
    return trunk;
  }
  shaded(paint, limbs, marks, (y) => 0.15 * smooth(0.4, 2.5, y - low * h));
  return trunk;
}

/** A second leader leaves where the first was broken, and climbs beside it. */
function secondOf(one: Fir): Line | undefined {
  const { ask, draw, form, high: h, isDead, line, thick, split } = one;
  const a = draw() * TAU;
  const top = 0.9 + 0.05 * draw();
  if (form.isTwin !== true || ask.weight <= 1) return undefined;
  const beside = (t: number, out: number, up: number): Vec3 =>
    add(pointOn(line, t), [
      Math.cos(a) * out * h,
      up * h,
      Math.sin(a) * out * h,
    ]);
  const second = curve(
    [
      pointOn(line, split - 0.03),
      beside(split, 0.035, 0.03),
      beside(split, 0.068, 0.13),
      beside(top, 0.082, 0),
    ],
    18,
  );
  const wide = thick(split);
  const limb = limbOf(second, (t) => wide * 0.8 * (1 - 0.96 * t), {
    sides: 9,
    joins: { line, at: split, radius: wide },
  });
  timber(ask, limb, isDead ? R.bone : R.bark, -0.1);
  return second;
}

/** The tiers of a leader: how many, from how far up the crown, and how high up the leader they go. */
interface Tiers {
  readonly line: Line;
  readonly many: number;
  readonly from: number;
  readonly low: number;
  readonly top: number;
  readonly spread: number;
}

function tier(one: Fir, tiers: Tiers, i: number): readonly Bough[] {
  const { draw, high: h, form, wide, fate, isDead, sick, short } = one;
  if (isDead && draw() < 0.5) return [];
  const { line: on, many, from, low, top, spread } = tiers;
  const f0 = i / (many - 1);
  const f = lerp(from, 1, f0);
  const { power, ragged, gap } = form;
  const arm =
    h *
    (wide * spread * (1 - f) ** power + 0.014) *
    (1 - 0.4 * ragged + 0.8 * ragged * draw());
  const bite = draw() < gap ? short + draw() * 1.4 : undefined;
  const count = boughsAt(f);
  return Array.from({ length: count }, (_, j) => {
    const a = i * 1.1 + (j * TAU) / count + (draw() - 0.5) * 0.55;
    const cut =
      bite === undefined ? 1 : 1 - 0.62 * smooth(-0.1, 0.7, Math.cos(a - bite));
    const up = lerp(low, top, 1 - (1 - f0) ** 1.18);
    const t = up + (draw() - 0.5) * 0.1 * (1 - 0.8 * f);
    const long = arm * cut * (0.66 + 0.6 * draw());
    const bad =
      1.05 + 0.9 * Math.cos(a - sick) + (fate.lost > 0.4 && f > 0.7 ? 0.8 : 0);
    const isBare = isDead || draw() < fate.lost * bad;
    return { on, t, a, long, f, isBare };
  });
}

function boughsAt(f: number): number {
  if (f > 0.88) return 4;
  return f > 0.6 ? 6 : 9;
}

/** What one bough is painted from: where it leaves the stem, the way it goes, its line, and how thick the stem is there. */
interface Arm extends Bough {
  readonly root: Vec3;
  readonly out: Vec3;
  readonly side: Vec3;
  readonly droop: number;
  readonly spine: (t: number) => Vec3;
  readonly girth: number;
}

function armOf({ form, line, thick }: Fir, bough: Bough): Arm {
  const { on, t, a, long, f } = bough;
  const root = pointOn(on, clamp(t));
  const out: Vec3 = [Math.cos(a), 0, Math.sin(a)];
  const droop = (0.44 - 0.2 * f) * form.droop;
  return {
    ...bough,
    root,
    out,
    side: [-out[2], 0, out[0]],
    droop,
    spine: (u) =>
      raised(along(root, out, long * u), long * (-droop * u + 0.24 * u ** 3)),
    girth: thick(on === line ? t : 0.9),
  };
}

/** Few boughs of a dead fir are whole. Each bends its own way, and most have snapped somewhere along. */
function brokenArm(
  { ask, draw, high: h }: Fir,
  { on, t, a, long, spine, girth }: Arm,
): void {
  const line = crook(
    [0, 0.2, 0.4, 0.6, 0.8, 1].map(spine),
    kneesOf(draw, [spine(0), spine(0.5), spine(1)], 1.3),
    16,
  );
  dead(ask, draw, {
    line,
    thick: (u) =>
      Math.max(0.0014 * h, girth * 0.27 * (1 - 0.6 * u)) *
      (1 + 0.6 * Math.exp(-u * 16)),
    row: R.bone,
    tone: -0.12 - 0.05 * draw(),
    H: h,
    marks: long > 0.09 * h ? 46 : 0,
    seed: a * 9,
    joins: { line: on, at: clamp(t), radius: girth },
    cut: draw() < 0.4 ? 0.12 + 0.2 * draw() : 0.45 + 0.5 * draw(),
    arms: long > 0.05 * h ? 1 + Math.trunc(draw() * 2) : 0,
    rags: 0.55,
  });
}

/** A bough of a living fir that has lost its needles: a rod and two twigs. */
function bareArm(
  { ask, high: h }: Fir,
  { long, out, side, spine, girth }: Arm,
): void {
  const rod = limbOf(
    [0, 0.25, 0.5, 0.75, 1].map(spine),
    (t) =>
      Math.max(0.0012 * h, girth * 0.2 * (1 - 0.92 * t)) *
      (1 - 0.7 * smooth(0.75, 1, t)),
    { sides: 5 },
  );
  timber(ask, rod, R.bark, -0.14);
  for (const [k, s] of [-1, 1].entries()) {
    const p = spine(0.45 + 0.25 * k);
    const at = (across: number, on: number, low: number): Vec3 =>
      raised(
        along(along(p, side, s * long * across), out, long * on),
        -low * long,
      );
    const twig = limbOf(
      [p, at(0.13, 0.1, 0.05), at(0.22, 0.22, 0.12)],
      (t) => Math.max(0.005, 0.0013 * h) * (1 - 0.7 * t ** 2),
      { sides: 3 },
    );
    timber(ask, twig, R.bark, -0.15);
  }
}

/** How the needles of one bough are laid. */
interface Needled {
  /** How far a person's eye comes to it, 0 to 1. */
  readonly near: number;
  /** How far its fan spreads at a share of its length. */
  readonly fan: (t: number) => number;
  readonly up: Vec3;
  /** Its value, and about how many marks it may have. */
  readonly base: number;
  readonly count: number;
}

function needled(
  one: Fir,
  arm: Arm,
  near: number,
  /** The needles it asks for, and those that all boughs do. */
  [own, all]: readonly [own: number, all: number],
): void {
  const { ask, draw, n, fate } = one;
  const { long, f, root, out, droop, spine, girth } = arm;
  const thin = 1 - 0.3 * (1 - fate.full);
  const open = normalized([out[0] * 0.75, 0.65, out[2] * 0.75]);
  const lit = smooth(-0.7, 0.9, dot(open, SUNUP));
  const base =
    (draw() - 0.5) * 0.03 - 0.045 - 0.035 * (1 - f) + lerp(-0.07, 0.09, lit);
  const fan = (t: number): number =>
    long * 0.44 * thin * Math.sin(Math.PI * Math.min(1, 0.16 + 0.76 * t)) +
    0.03 * long;
  const up = normalized([out[0] * 0.5, 0.8, out[2] * 0.5]);
  const steps = near > 0 ? 8 : 3;
  const rod = limbOf(
    Array.from({ length: steps + 1 }, (_, i) => spine(i / steps)),
    (t) =>
      Math.max(0.004, Math.min(girth * 0.4, long * 0.011)) * (1 - 0.85 * t),
    { sides: near > 0 ? 8 : 5 },
  );
  timber(ask, rod, R.bark, -0.3);
  // A straight line from the stem to the tip stands in for its curve, which is painted into the part.
  firShade(ask, draw, {
    p: root,
    way: normalized([out[0], -droop, out[2]]),
    long,
    mark: long * (1 - 0.42 * near),
    count: (ask.weight > 1 ? 17 : 8) * thin * (1 + 1.6 * near),
    light: up,
    tone: base - 0.075,
  });
  const count = Math.max(
    8,
    Math.round((n * 0.86 * fate.full ** 0.5 * own) / all),
  );
  const how = { near, fan, up, base, count };
  if (near > 0.3 && ask.weight > 1) fronds(one, arm, how);
  else twigs(one, arm, how);
}

/** A frond that leaves a bough, laid in links. */
interface Frond {
  readonly from: Vec3;
  readonly way: Vec3;
  readonly long: number;
  /** The marks of its bough, and the fronds that share them. */
  readonly count: number;
  readonly of: number;
  readonly row: number;
  readonly tone: number;
}

/** Needles grow with their frond along a continuous lateral wood shoot, so no link detaches from its bough and no needle is ever as long as a hand. */
function links(
  { ask, draw }: Fir,
  bag: "canopy" | "leaves",
  up: Vec3,
  { from, way, long, count, of, row, tone }: Frond,
  many: number,
): void {
  const across: Vec3 = [-way[2], 0, way[0]];
  const shoot = [0, 0.35, 0.7, 1].map((u) =>
    raised(along(from, way, long * u), -0.22 * long * u * u),
  );
  strand(ask, "canopy", shoot, {
    half: (u) => lerp(0.008, 0.003, u),
    row: R.bark,
    tone: -0.18,
    stem: 0,
  });
  for (let k = 0; k < many; k++) {
    const u = k / many;
    const isLast = k === many - 1;
    const turn =
      many > 1
        ? (k % 2 === 0 ? -1 : 1) * (0.25 + 0.3 * draw()) * (isLast ? 0.3 : 1)
        : 0;
    frond(ask, draw, bag, {
      p: raised(along(from, way, long * u), -0.22 * long * u * u),
      way: normalized(raised(along(way, across, turn), -0.3 * u)),
      long: (1.3 * long) / (many + 0.3),
      count: count / (of * many),
      light: up,
      row,
      tone: tone + 0.03 * u,
    });
  }
}

/** Where a walker's eye comes near a bough its twigs are drawn one by one. Those at head height go among the climbers' leaves, which stay whole when a person stands in them, and there the shade of the tree falls on them as well. */
function fronds(
  one: Fir,
  { long: l, root, out, side, droop, spine }: Arm,
  { fan, up, base, count }: Needled,
): void {
  const { draw, at } = one;
  const isMet = root[1] - at[1] - 0.3 * droop * l < 4;
  const pairs = clamp(Math.round(count / 48), 3, Math.round(7 + 5 * l));
  for (let i = 0; i <= 2 * pairs; i++) {
    const isEnd = i === 2 * pairs;
    const t = isEnd ? 0.8 : 0.1 + (0.84 * (i + 0.6 * draw())) / (2 * pairs);
    const s = i % 2 === 0 ? -1 : 1;
    const long = isEnd ? 0.32 * l : fan(t) * (1.1 + 0.35 * draw());
    const sideways = (): Vec3 =>
      raised(
        along(scale(out, 0.75 + 0.3 * draw()), side, 0.8 * s),
        -0.25 * droop,
      );
    const way = isEnd ? sub(spine(1), spine(0.8)) : sideways();
    const isBlue = draw() < 0.2;
    const many = Math.max(1, Math.round(long / 0.6));
    const tone =
      (isMet ? 0.6 * base - 0.075 : base) +
      (draw() - 0.5) * 0.04 -
      (isBlue ? 0.05 : 0) +
      0.05 * (t - 0.5);
    links(
      one,
      isMet ? "leaves" : "canopy",
      up,
      {
        from: spine(t),
        way: normalized(way),
        long,
        count,
        of: 2 * pairs + 1,
        row: isBlue ? R.blue : R.deep,
        tone,
      },
      many,
    );
  }
}

/** Twigs leave the bough by turns on both sides and hang a little, and the needles stand along them. */
function twigs(
  { ask, draw }: Fir,
  { long: l, out, side, spine }: Arm,
  { near, fan, up, base, count }: Needled,
): void {
  const many = Math.round(
    lerp(7, 13, near) * (0.6 + 0.4 * Math.min(1, l / 1.5)),
  );
  const each = Math.max(2, Math.round(count / (2 * many + 1)));
  const mark = Math.sqrt((0.55 * l * l * 1.15) / (4 * count));
  for (let i = 0; i <= 2 * many; i++) {
    const isEnd = i === 2 * many;
    const t = isEnd ? 0.72 : lerp(0.1, 0.96, (i + draw() * 0.8) / (2 * many));
    const s = i % 2 === 0 ? -1 : 1;
    const long = isEnd ? l * 0.3 : fan(t) * (0.8 + 0.4 * draw()) * 1.12;
    const from = spine(t);
    const sideways = (): Vec3 =>
      along(scale(out, 0.7 + 0.25 * draw()), side, s * 0.8);
    const way = normalized(
      isEnd ? sub(spine(Math.min(1, t + 0.3)), from) : sideways(),
    );
    if (long > 0.16) {
      const shoot = [0, 0.35, 0.7, 1].map((u) =>
        raised(
          along(from, way, long * u),
          -0.34 * long * u * (0.45 + 0.55 * u),
        ),
      );
      strand(ask, "canopy", shoot, {
        half: (u) => lerp(0.007, 0.0025, u),
        row: R.bark,
        tone: -0.18,
        stem: 0,
      });
    }
    // How far it sags is painted into its part, and the draw goes by.
    draw();
    const mood = (draw() - 0.5) * 0.03;
    const isBlue = draw() < 0.2;
    firTwig(ask, draw, {
      p: from,
      way,
      long,
      mark,
      count: each,
      light: up,
      row: isBlue ? R.blue : R.deep,
      tone: base + mood - (isBlue ? 0.05 : 0) + 0.04 * (t - 0.5),
    });
  }
}

/** One fir, at a place of its own. */
export function fir(ask: Ask, draw: Draw, asked: Spire): Trunk {
  const one = firOf(ask, draw, asked);
  const { at, high: h, low, line } = one;
  const many = Math.max(8, Math.round(7 + h * 1.5));
  const trunk = trunkOf(one);
  const second = secondOf(one);
  const boughs: Bough[] = [];
  const main = { line, many, from: 0, low, top: 0.985, spread: 1 };
  for (let i = 0; i < many; i++) boughs.push(...tier(one, main, i));
  if (second !== undefined) {
    const few = Math.max(5, Math.round(many * 0.36));
    const rest = { many: few, from: 0.62, low: 0.25, top: 0.99, spread: 0.95 };
    for (let i = 0; i < few; i++) {
      boughs.push(...tier(one, { ...rest, line: second }, i));
    }
  }
  // Boughs a person can stand beside hold most of the needles, and finer ones. High up a broader hand is enough.
  const close = ({ t, on }: Bough): number =>
    smooth(9, 4, pointOn(on, clamp(t))[1] - at[1]);
  const weight = (bough: Bough): number =>
    (bough.long ** 1.5 + 0.001 * h ** 1.5) * (1 + 1.3 * close(bough));
  const all = boughs.reduce(
    (sum, bough) => sum + (bough.isBare ? 0 : weight(bough)),
    0,
  );
  for (const bough of boughs) {
    const arm = armOf(one, bough);
    if (!bough.isBare) needled(one, arm, close(bough), [weight(bough), all]);
    else if (one.isDead) brokenArm(one, arm);
    else bareArm(one, arm);
  }
  return trunk;
}

/** A fir among its children, and how far they reach. */
interface Stand {
  readonly trunks: readonly Trunk[];
  readonly radius: number;
}

/** A fir that died on its feet: a silver mast with the stubs of its tiers, and its children coming up in the light it left. */
export function mast(ask: Ask): Stand {
  const { H, weight, leaves } = ask;
  const draw = ask.draw("mast");
  const main = fir(ask, ask.draw("fir"), {
    at: [0, 0, 0],
    high: H * 0.86,
    n: leaves * 0.6,
    fate: { lost: 1, full: 0, torn: 0, turning: 0 },
    stance: draw() < 0.5 ? "leaning" : "spreading",
    isDead: true,
  });
  const first = draw() * TAU;
  const kids = 1 + Math.trunc(weight * 0.8) + Math.trunc(draw() * 2);
  const small = { ...ask, weight: weight > 0 ? 1 : 0 } as const;
  let radius = H * 0.14;
  for (let i = 0; i < kids; i++) {
    const a = first + i * 2.2 + draw();
    const high = H * (0.13 + 0.16 * draw());
    const d = main.girth * 2 + H * (0.05 + 0.1 * draw());
    radius = Math.max(radius, d + 0.25 * high);
    fir(small, ask.draw(`child ${i}`), {
      at: [Math.cos(a) * d, 0, Math.sin(a) * d],
      high,
      n: (leaves * 0.5) / kids,
      fate: { lost: 0, full: 1, torn: 0, turning: 0 },
      stance: "spreading",
    });
  }
  return { trunks: [main], radius };
}

function childrenOf(draw: Draw, weight: number, isParted: boolean): number {
  if (weight >= 3) return weight - 2 + (isParted ? 2 : 0);
  return isParted ? 1 + (draw() < 0.5 ? 1 : 0) : 0;
}

/** The greatest firs have their children about them. */
export function firs(ask: Ask, stance: Stance, fate: Fate): Stand {
  const { weight, H } = ask;
  const draw = ask.draw("firs");
  const kids = childrenOf(draw, weight, stance === "parted");
  const n = ask.leaves * 1.05;
  const trunks = [
    fir(ask, ask.draw("fir"), {
      at: [0, 0, 0],
      high: H,
      n: n * (1 - 0.13 * kids),
      fate,
      stance,
    }),
  ];
  const first = draw() * TAU;
  const reach = H * 0.25;
  for (let i = 0; i < kids; i++) {
    const a = first + i * 2.3 + 0.4 * draw();
    const d = reach * (0.75 + 0.4 * draw());
    const high = H * (0.24 + 0.22 * draw());
    const child = fir({ ...ask, weight: 1 }, ask.draw(`child ${i}`), {
      at: [Math.cos(a) * d, 0, Math.sin(a) * d],
      high,
      n: n * 0.13,
      fate: { ...fate, lost: fate.lost * 0.3 },
      stance: "spreading",
    });
    trunks.push(child);
  }
  return { trunks, radius: kids > 0 ? reach * 1.7 : reach * 1.05 };
}
