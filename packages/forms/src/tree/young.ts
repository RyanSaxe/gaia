// A young tree. It is not a small copy of a grown one: a thin whip with short
// rising twigs from low on the stem to the tip, each in a loose spray, that
// overlap into one airy plume with sky showing through it.

import { TAU, type Vec3, add, lerp, mix, smooth } from "@gaia/numbers";
import type { Draw } from "../beds/chance.ts";
import { limbOf } from "../limb.ts";
import { type Line, curve, fork, pointOn } from "../lines.ts";
import { R } from "../paint/light.ts";
import { BARK, type Bark } from "./bark.ts";
import { type Ask, type Trunk, bole } from "./bole.ts";
import { foliage } from "./crown.ts";
import { crook, dead, kneesOf } from "./dead.ts";
import type { Thick } from "./grow.ts";
import { reachOf, timber } from "./growth.ts";
import type { Leafing, Lobe, Turning } from "./leafing.ts";
import type { Species, Stance } from "./natures.ts";
import { strand } from "./twigs.ts";
import type { Fate } from "./wither.ts";

interface Habit {
  /** Half its width against its height, where its leaves begin, and how steeply its twigs rise. */
  readonly wide: number;
  readonly low: number;
  readonly rise: number;
  /** Half its width at a share of the crown, 0 to 1. */
  readonly outline: (f: number) => number;
  /** How many twigs it has, against the usual. */
  readonly many?: number;
  /** How high a spray is against its width. */
  readonly deep?: number;
}

const oval = (f: number): number =>
  Math.sin(Math.PI * (0.16 + 0.74 * f)) ** 0.8;
const flame = (f: number): number =>
  (0.55 + 0.45 * smooth(0, 0.25, f)) * (1 - f) ** 0.62 + 0.1;
const cone = (f: number): number => (1 - f) ** 0.85 + 0.07;
const round = (f: number): number =>
  Math.sqrt(Math.max(0.05, 1 - (1.75 * (f - 0.45)) ** 2));

const HABITS: Readonly<Record<Species, Habit>> = {
  oak: { wide: 0.3, low: 0.34, rise: 0.7, outline: round },
  lime: { wide: 0.2, low: 0.28, rise: 1.2, outline: oval },
  beech: { wide: 0.23, low: 0.2, rise: 0.8, outline: oval },
  maple: { wide: 0.25, low: 0.34, rise: 1.1, outline: round },
  blossom: { wide: 0.32, low: 0.36, rise: 0.9, outline: round },
  birch: { wide: 0.15, low: 0.24, rise: 1.5, outline: flame },
  poplar: {
    wide: 0.095,
    low: 0.12,
    rise: 2.6,
    outline: flame,
    many: 1.3,
    deep: 1.5,
  },
  cedar: {
    wide: 0.26,
    low: 0.1,
    rise: 0.15,
    outline: cone,
    many: 1.35,
    deep: 0.5,
  },
  pine: {
    wide: 0.23,
    low: 0.16,
    rise: 0.75,
    outline: cone,
    many: 1.2,
    deep: 0.75,
  },
  willow: { wide: 0.27, low: 0.3, rise: 1, outline: oval, deep: 1.7 },
  thorn: { wide: 0.32, low: 0.32, rise: 0.4, outline: round, deep: 0.7 },
  elder: { wide: 0.3, low: 0.34, rise: 0.7, outline: round },
  fir: { wide: 0.2, low: 0.1, rise: 0, outline: cone },
};

/** Species that keep one straight stem at the second weight. The others have begun to spread by then. */
export const SLIM: ReadonlySet<Species> = new Set<Species>([
  "poplar",
  "lime",
  "cedar",
  "pine",
  "beech",
  "birch",
]);

interface Sapling {
  readonly species: Species;
  readonly stance: Stance;
  readonly leaf: Leafing;
  readonly bark: Bark;
  readonly fate: Fate;
}

/** How one young tree stands, once its draws have settled it. */
interface Whip {
  readonly draw: Draw;
  readonly tall: number;
  /** Half its width, and where its leaves begin. */
  readonly wide: number;
  readonly low: number;
  readonly stems: readonly Line[];
}

function whipOf(ask: Ask, { species, stance }: Sapling, draw: Draw): Whip {
  const isGrown = ask.weight > 0;
  const habit = HABITS[species];
  const tall = ask.H * (isGrown ? 1 : 1.02);
  const bent = bentBy(draw, species, stance === "leaning", tall);
  const isDrawn = stance === "reaching";
  const wide =
    habit.wide *
    tall *
    (0.85 + 0.3 * draw()) *
    (isGrown ? 0.92 : 1) *
    (isDrawn ? 0.75 : 1);
  const low =
    habit.low * (isGrown ? 0.5 + 0.5 * draw() : 1) + (isDrawn ? 0.07 : 0);
  const stems = (stance === "parted" ? [0, 1, 2] : [0]).map((i) =>
    stemOf(draw, bent, tall, i),
  );
  return { draw, tall, wide, low, stems };
}

/** How the wind has bent a young tree: how far and which way it leans, and how far it bows. */
interface Bent {
  readonly wind: number;
  readonly blow: number;
  readonly bow: number;
}

function bentBy(
  draw: Draw,
  species: Species,
  isBlown: boolean,
  tall: number,
): Bent {
  // The wind has a thorn from one side only.
  const isThorn = species === "thorn";
  const wind = isBlown || isThorn ? 0.2 : 0.03 + 0.08 * draw();
  const blow = isBlown || !isThorn ? draw() * TAU : 0;
  const bow = (draw() < 0.5 ? -1 : 1) * (0.02 + 0.045 * draw()) * tall;
  return { wind, blow, bow };
}

/** The line of stem `i`. The others leave the first at its foot and are shorter. */
function stemOf(
  draw: Draw,
  { wind, blow, bow }: Bent,
  tall: number,
  i: number,
): Line {
  const isFirst = i === 0;
  const a = blow + i * 2.2;
  const off = isFirst ? 0 : 0.05 * tall;
  const lean = (wind + (isFirst ? 0 : 0.16)) * tall;
  const up = isFirst ? 1 : 0.72 + 0.16 * draw();
  const points = [0, 0.3, 0.62, 1].map((t): Vec3 => {
    const o = off + lean * t ** 1.5;
    return [
      Math.cos(a) * o + bow * Math.sin(Math.PI * t),
      tall * up * t,
      Math.sin(a) * o - bow * 0.6 * Math.sin(Math.PI * t),
    ];
  });
  return curve(points, 24);
}

/** The leaves of a young tree while its twigs are drawn. */
interface Sprays {
  readonly lobes: Lobe[];
  readonly tips: (readonly [at: Vec3, lobe: Lobe])[];
  readonly nodes: Vec3[];
  /** How far out its twigs have come. */
  radius: number;
}

/** One stem of a young tree, as its twigs need it. */
interface Stem {
  readonly line: Line;
  readonly isFirst: boolean;
  /** How thick the first stem is along it. */
  readonly thick: Thick;
  /** The way the bad side of the tree looks. */
  readonly ill: number;
}

/** A twig that leaves a stem at `t`, a share `f` of the way up the crown, at the angle `a`. */
interface Twig {
  readonly line: Line;
  readonly t: number;
  readonly f: number;
  readonly a: number;
  readonly isLong: boolean;
}

/** The color that has come into a spray before its time. */
function turningOf(
  { leaf, fate }: Sapling,
  { a, f }: Twig,
  ill: number,
): Turning | undefined {
  const drift = Math.cos(a - ill) + 0.8 * (f - 0.5);
  const share = fate.turning * smooth(-0.4, 0.9, drift);
  if (leaf.row === R.blossom) {
    return { to: { row: R.wild, under: R.moss, tone: 0.03 }, share: 0.16 };
  }
  if (share <= 0.03) return undefined;
  const tone = leaf.needle ? -0.1 : -0.03;
  return { to: { row: R.moss, under: R.moss, tone }, share };
}

/** Two or three small sprays to a twig, flatter on some species and hanging on others. */
function sprayed(
  ask: Ask,
  { draw, tall }: Whip,
  asked: Sapling,
  { line: stem, ill }: Stem,
  twig: Twig,
  into: Sprays,
): void {
  const { species, fate } = asked;
  const { wide, deep = 0.85 } = HABITS[species];
  const usual = species === "cedar" ? 1.35 : 1;
  const k =
    tall *
    (ask.weight > 0 ? 0.052 : 0.066) *
    (0.75 + 0.5 * draw()) *
    lerp(1.1, 0.72, twig.f) *
    (wide < 0.12 ? 0.8 : usual);
  const turn = turningOf(asked, twig, ill);
  const places = [
    [1, 1],
    [0.6, 0.86],
    [0.3, 0.7],
  ] as const;
  for (const [u, z] of twig.isLong ? places : places.slice(0, 2)) {
    const c = add(pointOn(twig.line, u), [
      (draw() - 0.5) * 0.45 * k,
      (draw() - 0.5) * 0.35 * k - (deep > 1.6 ? 0.25 * k : 0),
      (draw() - 0.5) * 0.45 * k,
    ]);
    const lobe = {
      c,
      r: [k * z, k * z * deep, k * z] as const,
      m: mix(pointOn(stem, twig.t), c, 0.4),
      full: fate.full * (0.8 + 0.3 * draw()),
      ...(turn === undefined ? {} : { turn }),
    };
    into.lobes.push(lobe);
    into.tips.push([c, lobe]);
  }
}

/** Every twig of one stem, from its lowest to its tip. */
function twigsOf(
  ask: Ask,
  whip: Whip,
  asked: Sapling,
  stem: Stem,
  into: Sprays,
): void {
  const { draw, tall, wide, low } = whip;
  const { species, fate, bark } = asked;
  const { line, isFirst, thick, ill } = stem;
  const { outline, rise, many = 1 } = HABITS[species];
  const { row, tone } = BARK[bark];
  const count = Math.round(
    (ask.weight > 0 ? 24 : 13) * many * (isFirst ? 1 : 0.6),
  );
  const first = draw() * TAU;
  for (let i = 0; i < count; i++) {
    const f = (i + 0.4 * draw()) / count;
    const t = lerp(low, 0.97, f);
    const a = first + i * 2.39996 + (draw() - 0.5) * 0.6;
    const reach =
      wide * outline(f) * (0.62 + 0.55 * draw()) * (isFirst ? 1 : 0.75);
    const high = Math.min(rise * reach, 0.3 * tall * (1.05 - f)) + 0.01 * tall;
    const end = add(pointOn(line, t), [
      Math.cos(a) * reach,
      high,
      Math.sin(a) * reach,
    ]);
    const bad = 0.9 + 0.7 * Math.cos(a - ill) + 0.7 * (f - 0.4);
    const isGone = draw() < fate.lost * bad;
    const how = { lift: 0.1, sway: 0.08, steps: 9 };
    const twig = fork(draw, line, t, end, how);
    const w = Math.max(0.0035, thick(t) * 0.5);
    const joins = { line, at: t, radius: thick(t) };
    into.radius = Math.max(into.radius, reachOf(end) + 0.05 * tall);
    if (isGone) {
      const isStub = i % 2 === 0;
      dead(ask, draw, {
        line: crook(twig, kneesOf(draw, twig), 14),
        thick: (u) => w * (1 - 0.5 * u),
        row,
        tone: tone - 0.08,
        H: tall,
        marks: 0,
        seed: i,
        joins,
        cut: isStub ? 0.35 : 0.75,
        arms: isStub ? 0 : 2,
      });
      continue;
    }
    const limb = limbOf(
      twig,
      (u) => Math.max(0.005, w * (0.32 + 0.68 * (1 - u))),
      {
        sides: 5,
        free: true,
        joins,
      },
    );
    timber(ask, limb, row, tone - 0.06);
    into.nodes.push(...twig.slice(1));
    const isLong = reach > 0.13 * tall;
    sprayed(ask, whip, asked, stem, { line: twig, t, f, a, isLong }, into);
  }
}

interface Risen {
  readonly trunks: readonly Trunk[];
  readonly radius: number;
  readonly height: number;
}

export function young(ask: Ask, asked: Sapling): Risen {
  const { species, leaf, bark, fate } = asked;
  const isGrown = ask.weight > 0;
  const draw = ask.draw("young");
  const whip = whipOf(ask, asked, draw);
  const { tall, stems } = whip;
  const isStout = species === "cedar" || species === "oak";
  const foot = tall * (isGrown ? 0.0125 : 0.0088) * (isStout ? 1.2 : 1);
  const thick = (t: number): number => foot * (0.1 + 0.9 * (1 - t) ** 0.85);
  const ill = draw() * TAU;
  const sprays: Sprays = { lobes: [], tips: [], nodes: [], radius: whip.wide };
  const trunks = stems.map((line, s) => {
    const isFirst = s === 0;
    const trunk = bole(ask, ask.draw(`stem ${s}`), {
      line,
      thick: (t) => thick(t) * (isFirst ? 1 : 0.75),
      roots: isGrown ? 0.7 : 0.3,
      kind: bark,
      marks: ask.marks / stems.length,
    });
    for (let j = 0; j <= 10; j++) {
      sprays.nodes.push(pointOn(line, lerp(whip.low, 0.99, j / 10)));
    }
    twigsOf(ask, whip, asked, { line, isFirst, thick, ill }, sprays);
    if (fate.lost >= 0.5) return trunk;
    const c = pointOn(line, 0.985);
    const k = tall * 0.045;
    const lobe: Lobe = {
      c,
      r: [k * 0.8, k * 1.5, k * 0.8],
      m: pointOn(line, 0.9),
      full: fate.full,
    };
    sprays.lobes.push(lobe);
    sprays.tips.push([c, lobe]);
    return trunk;
  });
  const { lobes, tips, nodes, radius } = sprays;
  const { row, tone } = BARK[bark];
  const size = Math.sqrt(ask.H / 9);
  foliage(ask, {
    lobes,
    n: ask.leaves * 0.92,
    seed: Math.trunc(ask.draw("leaves")() * 1e6),
    leaf: {
      ...leaf,
      spray: leaf.spray * 0.62,
      size: leaf.size * (isGrown ? 0.92 : 0.84),
      per: 22,
      air: 0.12,
      loose: 0.08,
      low: -0.9,
      form: leaf.form * 0.8,
    },
    size: ask.H / 9,
    tips,
    twigs: {
      nodes,
      draw: (line) =>
        strand(ask, "canopy", line, {
          half: (t) => size * lerp(0.008, 0.003, t),
          row,
          tone: tone - 0.12,
          stem: 0,
        }),
    },
  });
  return { trunks, radius, height: tall * 1.04 };
}
