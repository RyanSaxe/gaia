// The round crowns: masses of leaves from a skirt to a top, on a stem that may
// bend or part. Every seed pushes some of them out and leaves a bay between others.

import { TAU, add, clamp, lerp, smooth } from "@gaia/numbers";
import type { Draw } from "../beds/chance.ts";
import type { Weight } from "../form.ts";
import { type Line, curve } from "../lines.ts";
import { polar } from "../shrub/growing.ts";
import { atHeight } from "./growth.ts";
import type { Habit, Mass } from "./grow.ts";

export interface Size {
  readonly weight: Weight;
  /** How high the tree is and how far it reaches, in meters. */
  readonly H: number;
  readonly W: number;
}

/** What a crown and its wood are made from, in meters, before anything has happened to it. */
export interface Plan {
  readonly stems: readonly Line[];
  readonly masses: readonly Mass[];
  readonly girth: number;
  /** How far its roots spread. */
  readonly roots: number;
  readonly habit: Habit;
  /** How many lobes a mass opens into, and how close they keep to its middle. */
  readonly lobes: number;
  readonly tight?: number;
  /** How far the wood of a limb runs along its stem where it comes out of it, beside the limb's own thickness. */
  readonly collar?: number;
  /** How lumpy an old bole is, and the share of its girth it keeps to its top. */
  readonly gnarl?: number;
  readonly stout?: number;
  /** How far several stems from one root lean apart, 1 as a rule. */
  readonly apart?: number;
}

export interface Shape {
  /** The bottom of the crown and how far up the stem reaches, as shares of the height. */
  readonly base: number;
  readonly leader: number;
  /** Half its width at a share of the crown's height, 0 to 1. */
  readonly profile: (f: number) => number;
  /** How many masses it has and how large they are, against the usual. */
  readonly many?: number;
  readonly big?: number;
  readonly flat: number;
  /** How large the top masses are beside the usual. */
  readonly crest?: number;
  readonly girth: number;
  readonly roots: number;
  /** How far its stem bends. */
  readonly crook: number;
  readonly habit: Habit;
  readonly lobes?: number;
  /** Whether its bole never forks near the ground. */
  readonly isWhole?: boolean;
}

/** Masses in a crown at each weight, and its girth and roots against a grown tree's. */
export const COUNT = [3, 6, 11, 16, 23] as const;
const STOUT = [0.5, 0.56, 0.6, 0.86, 1.25] as const;
const ROOTS = [0, 0.5, 0.85, 1.1, 1.4] as const;

/** What the draws have settled about one crown. */
interface Crown {
  readonly draw: Draw;
  readonly size: Size;
  readonly shape: Shape;
  /** The usual width of a mass, and how open the crown is. */
  readonly big: number;
  readonly open: number;
  /** How high its bottom is. */
  readonly base: number;
}

/** The masses that fill a crown. */
function filled(
  { draw, size, shape, big, open, base }: Crown,
  many: number,
  first: number,
  proud: number,
  bay: number,
): Mass[] {
  const { weight, H, W } = size;
  const { profile, flat, crest = 0.86, isWhole = false } = shape;
  return Array.from({ length: many }, (_, i): Mass => {
    const f = (i + 0.35 + 0.3 * draw()) / many;
    const a = first + i * 2.39996 + (draw() - 0.5) * 0.7;
    const side =
      1 +
      0.17 * Math.cos(a - proud) -
      0.2 * Math.max(0, Math.cos(a - bay)) ** 3;
    const k = big * (0.82 + 0.36 * draw()) * lerp(1.08, crest, f);
    const up = k * flat;
    const reach = profile(f) * W * side * (0.92 + 0.16 * draw());
    const o = Math.max(0, reach - k * 0.72) * (i % 4 === 3 ? 0.35 : 1);
    // Seen from below, a crown opens in the middle: its lowest leaves hang out at the rim, and the limbs that carry them show against the light.
    const isHeart = weight > 1 && f < 0.4 && !isWhole;
    const heart = isHeart ? smooth(0.55, 0.2, o / W) * (0.4 + 0.6 * open) : 0;
    const y =
      lerp(base + up * 0.7, H - up, f) +
      (draw() - 0.5) * 0.7 * up +
      heart * 0.13 * H;
    return {
      c: polar(a, o, y),
      r: [k * (1 - 0.2 * heart), up * (1 - 0.3 * heart)],
      full: 1,
    };
  });
}

/** An open crown is two to four heads at different heights with sky between them, and its underside is never one line. A shapely one parts less. */
function parted(
  { draw, size: { weight, H, W }, shape }: Crown,
  masses: readonly Mass[],
): { readonly masses: Mass[]; readonly from: number } {
  const heads =
    weight > 0 ? 2 + Math.trunc(draw() * Math.min(2.99, 1 + weight)) : 1;
  const much = shape.isWhole === true ? 0.45 : 1;
  const from = draw() * TAU;
  const drop = Array.from({ length: heads }, (_, i) => {
    const low = i > 0 ? -(0.045 + 0.065 * draw()) * (i > 1 ? 0.6 : 1) : 0.015;
    return low * much * H;
  });
  const push = drop.map(
    (_, i) => (i > 0 ? 0.06 + 0.08 * draw() : 0.07) * much * W,
  );
  if (heads === 1) return { masses: [...masses], from };
  const moved = masses.map((mass, j): Mass => {
    const { c, r } = mass;
    const a = Math.atan2(c[2], c[0]);
    const near = (i: number): number => Math.cos(a - from - (i * TAU) / heads);
    const i =
      j === masses.length - 1
        ? 0
        : drop.reduce((best, _, k) => (near(k) > near(best) ? k : best), 0);
    const out = add(c, polar(from + (i * TAU) / heads, push[i] as number));
    const y = c[1] + (drop[i] as number) * lerp(0.55, 1.0, c[1] / H);
    return { ...mass, c: atHeight(out, Math.max(y, r[1] * 0.9 + 0.06 * H)) };
  });
  // Keep the apex mass anchored within the vertical reach of its upper neighbors so no lone crown puff floats over open sky.
  const apexIndex = moved.length - 1;
  if (apexIndex > 0) {
    const apex = moved[apexIndex] as Mass;
    const rest = moved.slice(0, apexIndex);
    const support = rest.reduce((best, cur) =>
      cur.c[1] > best.c[1] ? cur : best,
    );
    const maxY = support.c[1] + 0.72 * (apex.r[1] + support.r[1]);
    if (apex.c[1] > maxY) {
      moved[apexIndex] = { ...apex, c: atHeight(apex.c, maxY) };
    }
  }
  return { masses: moved, from };
}

/** In the open a tree keeps its lowest boughs. They leave the bole on their own, reach out under the rest and may hang almost to the grass. */
function lowest(
  { draw, size: { weight, H, W }, shape, big, base }: Crown,
  from: number,
): Mass[] {
  if (weight === 0) return [];
  const isWhole = shape.isWhole === true;
  const many = isWhole ? 1 : 1 + Math.trunc(draw() * (weight > 1 ? 2.6 : 1.7));
  const masses: Mass[] = [];
  let a = from + Math.PI * (0.6 + 0.8 * draw());
  for (let i = 0; i < many; i++) {
    // Each climbs in two or three steps toward the crown, so it is a bough in leaf along its length and never a pad on a stick.
    const q = big * (0.6 + 0.26 * draw());
    const y = Math.max(q * 0.5 + 0.25, H * (0.17 + 0.17 * draw()));
    const o = W * (0.52 + 0.3 * draw()) * (isWhole ? 0.7 : 1);
    const way = draw() < 0.5 ? 1 : -1;
    const steps = weight > 1 ? 3 : 2;
    for (let j = 0; j < steps; j++) {
      const f = j / steps;
      const k = q * ([1, 0.8, 0.86][j] as number);
      const out = o * (1 - 0.1 * j + 0.12 * (draw() - 0.5));
      const high =
        lerp(y, Math.max(y, base + 0.1 * H), f) + (draw() - 0.5) * 0.3 * k;
      const c = polar(a + way * f * 0.95, out, high);
      masses.push({ c, r: [k, k * 0.62], full: 0.92 });
    }
    a += 2.1 + draw();
  }
  return masses;
}

/** The stem, or both stems of a tree that forks a little above the turf. */
function stemsOf(
  { draw, size: { weight, H, W }, shape }: Crown,
  top: number,
): readonly Line[] {
  const isWhole = shape.isWhole === true;
  const crook = shape.crook * lerp(0.9, 2.5, draw());
  const bend = Math.min(0.11, crook, isWhole ? 0.05 : 1) * H;
  const turn = draw() * TAU;
  const tilt = (0.03 + 0.17 * draw()) * (isWhole ? 0.5 : 1) * top;
  const lean = draw() * TAU;
  const stem = curve(
    [
      [0, 0, 0],
      polar(turn, bend * 0.12, top * 0.16),
      polar(turn + 0.5, bend * 0.42, top * 0.42),
      polar(turn + 2.4, bend * 0.75, top * 0.72),
      polar(turn + 1.4, bend, top),
    ],
    34,
  ).map((p) => add(p, polar(lean, tilt * (p[1] / top) ** 1.3)));
  if (weight === 0 || isWhole || draw() >= 0.52) return [stem];
  const from = 0.12 + 0.3 * draw();
  const side = draw() * TAU;
  const wide = (0.2 + 0.16 * draw()) * W;
  const low = lerp(0.8, 1, draw());
  // Both run up from the same foot, one inside the other, until they part.
  const part = (a: number, o: number, high: number): Line =>
    stem.map(([x, y, z], i) => {
      const f = i / 34;
      const after = (f - from) / (1 - from);
      const up = f > from ? lerp(1, high, after) : 1;
      const u = smooth(from, 1, f) * 0.6 + 0.4 * clamp(after);
      return [x + Math.cos(a) * o * u, y * up, z + Math.sin(a) * o * u];
    });
  return [
    part(side, wide * 0.6, 1),
    part(side + Math.PI + (draw() - 0.5), wide, low),
  ];
}

export function dome(draw: Draw, size: Size, shape: Shape): Plan {
  const { weight, H, W } = size;
  const { flat, crest = 0.86, habit, isWhole = false } = shape;
  const many = Math.max(3, Math.round(COUNT[weight] * (shape.many ?? 1)));
  const first = draw() * TAU;
  const big = Math.min(0.62, (1.55 * (shape.big ?? 1)) / Math.sqrt(many)) * W;
  const open = draw();
  const lifted = isWhole ? 0.85 + 0.5 * open : 0.95 + 0.62 * open;
  const base = shape.base * H * lifted;
  const proud = draw() * TAU;
  const bay = proud + 1.9 + draw() * 2.4;
  const crown = { draw, size, shape, big, open, base };
  const fill = filled(crown, many, first, proud, bay);
  fill.push({
    c: [(draw() - 0.5) * 0.2 * W, H - big * flat, (draw() - 0.5) * 0.2 * W],
    r: [big * 1.1 * crest, big * flat],
    full: 1,
  });
  const { masses, from } = parted(crown, fill);
  masses.push(...lowest(crown, from));
  // No two boles in a wood are alike: one is a slim post, the next a squat bottle, some bend, and some fork a little above the turf.
  const stout = lerp(0.72, 1.16, draw());
  const flare = lerp(0.45, 1.1, draw());
  const top = H * shape.leader;
  const stems = stemsOf(crown, top);
  const lowLimb = clamp((base / top) * lerp(0.6, 0.38, open), 0.13, 0.4);
  return {
    stems,
    masses,
    girth: shape.girth * H * STOUT[weight] * (weight > 0 ? stout : 1),
    roots: shape.roots * ROOTS[weight] * flare,
    habit: {
      ...habit,
      from: isWhole ? habit.from : lowLimb,
      rise: habit.rise * lerp(0.9, 1.5, open),
    },
    lobes: shape.lobes ?? 5,
  };
}
