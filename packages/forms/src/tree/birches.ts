// Birches, which rise as a family from one root: one stem stout, one thin and
// bent, with airy sprays that hang before them and sky between.

import {
  TAU,
  type Vec3,
  add,
  along,
  lerp,
  oneOf,
  scale,
  smooth,
} from "@gaia/numbers";
import type { Draw } from "../beds/chance.ts";
import { type Skin, limbOf } from "../limb.ts";
import { type Line, curve, fork, pointOn } from "../lines.ts";
import { R, SUN } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { normalized } from "../paint/turns.ts";
import { type Ask, type Trunk, bole } from "./bole.ts";
import { foliage } from "./crown.ts";
import { crook, dead, kneesOf } from "./dead.ts";
import { reachOf, timber } from "./growth.ts";
import type { Thick } from "./grow.ts";
import { BROADLEAF, type Leafing, type Lobe } from "./leafing.ts";
import type { Stance } from "./natures.ts";
import { strand } from "./twigs.ts";
import type { Fate } from "./wither.ts";

const AIRY: Leafing = {
  ...BROADLEAF,
  row: R.birch,
  under: R.deep,
  tone: 0.11,
  size: 0.05,
  spray: 0.26,
  per: 30,
  droop: 0.9,
  loose: 0.08,
  body: 0.26,
};

/** Stems at each weight, and limbs to a stem. */
const STEMS = [1, 1, 2, 3, 5] as const;
const ARMS = [5, 9, 16, 17, 16] as const;

/** What all stems of one family share. */
interface Family {
  readonly ask: Ask;
  readonly draw: Draw;
  readonly stance: Stance;
  readonly fate: Fate;
  readonly count: number;
  /** The way the first leans, and the way the wind goes. */
  readonly first: number;
  readonly blow: number;
  /** How large its twigs are. */
  readonly big: number;
  readonly lobes: Lobe[];
  readonly nodes: Vec3[];
}

/** One stem of the family. */
interface Stem {
  readonly i: number;
  /** The angle it leans to. */
  readonly a: number;
  readonly high: number;
  /** How thick its foot is, and how stout it is against the others. */
  readonly foot: number;
  readonly stout: number;
  readonly isThin: boolean;
  readonly line: Line;
  readonly thick: Thick;
}

function sizesOf(
  { ask, draw, count, first, big }: Family,
  i: number,
): Omit<Stem, "line" | "thick"> & { readonly gap: number } {
  const isThin = count > 1 && i === count - 1;
  const isFirst = i === 0;
  const usual = (): number => (isThin ? 0.56 : 0.76 + 0.3 * draw());
  const stout = isFirst ? 1.3 : usual();
  const a = first + (i * TAU) / count + (draw() - 0.5) * 0.8;
  const gap = (count > 1 ? 0.16 + 0.16 * draw() + 0.07 * count : 0) * big;
  const lower = (): number => (isThin ? 0.7 : 0.78 + 0.18 * draw());
  const high = ask.H * (isFirst ? 1 : lower());
  const foot = 0.135 * Math.sqrt(high / 9) * stout * (0.75 + 0.1 * ask.weight);
  return { i, a, high, foot, stout, isThin, gap };
}

/** How far a stem leans from the upright, in degrees. */
function leanOf({ draw, count }: Family, i: number, isThin: boolean): number {
  if (count === 1) return 3;
  if (i === 0) return 4.5;
  return isThin ? 14 : lerp(7, 12, draw());
}

function stemOf(family: Family, i: number): Stem {
  const { draw, stance, blow } = family;
  // The stoutness, the angle and the height are drawn before the lean.
  const { gap, ...sizes } = sizesOf(family, i);
  const { a, high, foot, isThin } = sizes;
  const angle = leanOf(family, i, isThin) * (Math.PI / 180);
  const lean = Math.tan(angle) * high * (stance === "reaching" ? 0.6 : 1);
  const wind = stance === "leaning" ? 0.2 * high : 0;
  const bow = (isThin ? 0.05 : 0.018) * high * (draw() < 0.5 ? -1 : 1);
  const side: Vec3 = [-Math.sin(a), 0, Math.cos(a)];
  const points = [0, 0.22, 0.48, 0.74, 1].map((t) => {
    const o = gap + lean * t ** (isThin ? 0.8 : 1.15);
    const at: Vec3 = [
      Math.cos(a) * o + Math.cos(blow) * wind * t ** 1.5,
      high * t,
      Math.sin(a) * o + Math.sin(blow) * wind * t ** 1.5,
    ];
    const off =
      bow * Math.sin(Math.PI * t * 1.35) + 0.05 * Math.sin(t * 9 + i * 2) * t;
    return along(at, side, off);
  });
  return {
    ...sizes,
    line: curve(points, 30),
    thick: (t) => foot * (0.08 + 0.92 * (1 - t) ** 0.8),
  };
}

/** A limb of a birch: a share `t` of the way up its stem, toward `end`. */
interface Arm {
  readonly t: number;
  readonly b: number;
  readonly end: Vec3;
  readonly line: Line;
}

/** Many small sprays that hang beside one another, and never one ball on the end of a stick. Gives back how far out they reach. */
function sprayed(
  { ask, draw, fate, big, lobes, nodes }: Family,
  { high }: Stem,
  { b, end: c, line }: Arm,
): number {
  const w = high * (0.056 + 0.05 * draw() ** 1.5);
  const { full } = fate;
  for (let j = 0; j < 4; j++) {
    const u = j * 1.7 + b;
    const end = add(c, [
      Math.cos(u) * w * 0.9,
      w * (0.35 * draw() - 0.5),
      Math.sin(u) * w * 0.9,
    ]);
    const how = { lift: 0.18, steps: 6 };
    const twig = fork(draw, line, 0.5 + 0.12 * j, end, how);
    nodes.push(...twig.slice(1));
    strand(ask, "canopy", twig, {
      half: (v) => lerp(0.01, 0.003, v) * big,
      row: R.bark,
      tone: -0.08,
      seed: draw(),
    });
    const r: Vec3 = [w, w * (0.75 + 0.6 * draw()), w];
    lobes.push({ c: end, r: scale(r, 0.42 + 0.3 * draw()), m: c, full });
  }
  lobes.push({
    c,
    r: scale([w, w * 0.8, w], 0.62 + 0.25 * draw()),
    m: c,
    full,
  });
  return reachOf(c) + w;
}

/** Weeping sprays: a thread of a twig with young leaves strung along it. */
function weeping(
  { ask, draw, fate, count, big, nodes }: Family,
  { b, line: arm }: Arm,
): void {
  const { canopy } = ask.planter.paint.bags;
  const off = (k: number): number => (draw() - 0.5) * k;
  for (let j = 0; j < (ask.weight > 3 ? 2 : 3); j++) {
    if (draw() > fate.full) continue;
    const u = b + (j - 1) * 0.9 + draw() * 0.4;
    const l = (0.4 + 0.6 * draw()) * big;
    const top = pointOn(arm, 0.6 + 0.2 * j);
    const tip = add(top, [Math.cos(u) * 0.55 * l, -l, Math.sin(u) * 0.55 * l]);
    const third: Vec3 = [
      lerp(top[0], tip[0], 0.35) + Math.cos(u) * 0.14,
      lerp(top[1], tip[1], 0.35) + 0.14 * l,
      lerp(top[2], tip[2], 0.35) + Math.sin(u) * 0.14,
    ];
    const line = curve([top, third, tip], 7);
    nodes.push(...line.slice(1));
    strand(ask, "canopy", line, {
      half: (v) => lerp(0.007, 0.002, v) * big,
      row: R.bark,
      tone: 0.02,
    });
    const many = Math.round(
      (ask.leaves * 0.13) / (count * ARMS[ask.weight] * 3),
    );
    for (let m = 0; m < many; m++) {
      const s = 0.042 * big * (0.75 + 0.5 * draw());
      canopy.add({
        p: add(pointOn(line, 0.1 + 0.9 * (m / many) ** 0.7), [
          off(0.11),
          (draw() - 0.55) * 0.08,
          off(0.11),
        ]),
        n: normalized([SUN[0] + off(0.4), 0.8, SUN[2] + off(0.4)]),
        dir: [off(1), -1, off(1)],
        w: s,
        h: s * 0.85,
        mark: oneOf([MARK.birch, MARK.birch, MARK.leaves], draw),
        row: R.birch,
        tone: 0.18 + 0.03 * (draw() - 0.5),
        face: 0.6,
        seed: draw(),
        flex: 0.05,
      });
    }
  }
}

/** A limb that has lost its leaves. Every other one is a stub. */
function bareArm(
  ask: Ask,
  draw: Draw,
  arm: Line,
  slim: number,
  k: number,
  joins: NonNullable<Skin["joins"]>,
): void {
  const isStub = k % 2 === 1;
  dead(ask, draw, {
    line: crook(arm, kneesOf(draw, arm), 14),
    thick: (u) => slim * (1 - 0.6 * u),
    row: R.stone,
    tone: -0.17,
    H: ask.H,
    marks: 0,
    seed: k,
    joins,
    cut: isStub ? 0.25 + 0.2 * draw() : 0.6 + 0.35 * draw(),
    arms: isStub ? 0 : 2,
  });
}

/** The limbs of one stem. Gives back how many are bare, and how far out the others reach. */
function armsOf(
  family: Family,
  stem: Stem,
): { readonly bare: number; readonly radius: number } {
  const { ask, draw, stance, fate, nodes } = family;
  const { i, a, high: h, foot, isThin, line, thick } = stem;
  const many = ARMS[ask.weight];
  const usual = isThin ? 0.42 : 0.3;
  const low = stance === "reaching" ? 0.5 : usual;
  const sick = ask.draw(`fate ${i}`);
  const bad = sick() * TAU;
  const isTopped = fate.lost > 0.4 && i % 2 === 0;
  let bare = 0;
  let radius = 0;
  for (let k = 0; k < many; k++) {
    const t = lerp(low, 0.97, k / (many - 1));
    const o = h * (0.21 * (1.12 - t) ** 0.7 + 0.02) * (0.6 + 0.7 * draw());
    const b = k * 2.4 + a + draw() * 0.6;
    const end = add(pointOn(line, t), [
      Math.cos(b) * o,
      o * 0.5,
      Math.sin(b) * o,
    ]);
    const how = { lift: 0.16, sway: 0.06, steps: 12 };
    const arm = { t, b, end, line: fork(draw, line, t, end, how) };
    const isBare = isTopped
      ? t > 0.55 || sick() < 0.3
      : sick() < fate.lost * (1 + Math.cos(b - bad));
    const slim = foot * (1 - t * 0.72) * 0.42;
    const joins = { line, at: t, radius: thick(t) };
    if (isBare) {
      bare++;
      bareArm(ask, sick, arm.line, slim, k, joins);
      continue;
    }
    const limb = limbOf(
      arm.line,
      (u) => Math.max(0.008, slim * (0.25 + 0.75 * (1 - u))),
      {
        sides: 6,
        free: true,
        joins,
        tone: (u) => -0.1 * smooth(0.3, 0.7, u),
      },
    );
    timber(ask, limb, t > 0.72 ? R.bark : R.white, -0.12);
    nodes.push(...arm.line.slice(3));
    radius = Math.max(radius, sprayed(family, stem, arm));
    weeping(family, arm);
  }
  return { bare, radius };
}

export function birches(
  ask: Ask,
  stance: Stance,
  fate: Fate,
): { readonly trunks: readonly Trunk[]; readonly radius: number } {
  const { H, weight } = ask;
  const draw = ask.draw("stems");
  const more = Number(stance === "parted");
  const count = STEMS[weight] + more + (weight > 1 && draw() < 0.5 ? 1 : 0);
  const first = draw() * TAU;
  const blow = draw() * 0.6 - 0.3;
  const big = Math.sqrt(H / 9);
  const lobes: Lobe[] = [];
  const nodes: Vec3[] = [];
  const both = { ask, draw, stance, fate, count, first, blow, big };
  const family = { ...both, lobes, nodes };
  const trunks: Trunk[] = [];
  let bare = 0;
  let radius = 0;
  for (let i = 0; i < count; i++) {
    const stem = stemOf(family, i);
    const trunk = bole(ask, ask.draw(`bark ${i}`), {
      line: stem.line,
      thick: stem.thick,
      roots: 0.7,
      kind: "birch",
      marks: (ask.marks * 2.3 * stem.stout) / (count * 0.85),
    });
    trunks.push(trunk);
    const arms = armsOf(family, stem);
    bare += arms.bare;
    radius = Math.max(radius, arms.radius);
  }
  const left = 1 - bare / (count * ARMS[weight]);
  foliage(ask, {
    lobes,
    n: ask.leaves * 0.86 * left ** 0.7,
    seed: Math.trunc(ask.draw("leaves")() * 1e6),
    leaf: AIRY,
    size: H / 9,
    tips: lobes.map((lobe) => [lobe.c, lobe] as const),
    twigs: {
      nodes,
      draw: (line) =>
        strand(ask, "canopy", line, {
          half: (t) => big * lerp(0.0065, 0.0025, t),
          row: R.bark,
          tone: -0.08,
        }),
    },
  });
  return { trunks, radius };
}
