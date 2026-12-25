// What grows on a stone and at its foot: ferns, herbs, flowers, seedlings in the
// clefts, and ivy that hangs from them.

import {
  type Stream,
  TAU,
  type Vec3,
  add,
  along,
  cross,
  distance,
  dot,
  lerp,
  mix,
  noise,
  onto,
  scale,
  smooth,
  streamOf,
  sub,
  unit,
  oneOf,
} from "@gaia/numbers";
import { R, SUN } from "../paint/light.ts";
import { MARK, type Marks } from "../paint/marks.ts";
import { type PaintsPart, TINT } from "../paint/paint.ts";
import { normalized, toward } from "../paint/turns.ts";
import { anyWay, roll, wobble } from "./chances.ts";
import type { Skin } from "./skin.ts";
import { type Canvas, dab, spread } from "../paint/touches.ts";
import { worn } from "./worn.ts";

const LEAVES = [MARK.ragged, MARK.leaves, MARK.birch, MARK.lobed] as const;

interface Trailing {
  readonly rand: Stream;
  /** How far it hangs, in meters. */
  readonly long: number;
  readonly count: number;
  /** The size of a leaf. */
  readonly size: number;
}

/** Ivy that has rooted in a cleft and hangs down the face: a few stems that wander, with leaves in clumps on either side. */
export function trail(
  { paint }: Canvas,
  sk: Skin,
  from: Vec3,
  { rand, long, count, size }: Trailing,
): void {
  const face = worn(sk.of);
  const { at } = sk.of;
  let q = face(unit(sub(from, at)));
  let way = onto([wobble(rand, 1.6), -1, wobble(rand, 1.6)], q.n);
  const step = (long / count) * 2.2;
  const o = rand.range(0, 90);
  for (let i = 0; i * step < long; i++) {
    const t = (i * step) / long;
    const c = noise(i * 0.35 + o, 2);
    if (q.p[1] < 0.02) return;
    const side = cross(q.n, unit(way));
    for (let j = 0; j < 3; j++) {
      const s = size * rand.range(0.7, 1.3) * (1 - 0.45 * t);
      const off = wobble(rand, 1) * size * (2.6 - 1.2 * t) * (0.5 + c);
      dab(paint.bags.leaves, {
        p: along(along(q.p, side, off), q.n, 0.01 + 0.03 * rand.next()),
        n: unit(add(q.n, anyWay(rand, 0.35))),
        dir: add(unit(way), anyWay(rand, 0.7)),
        w: s,
        h: s * 0.8,
        mark: rand.pick(LEAVES),
        row: R.ivy,
        tone: -0.12 + (c - 0.5) * 0.2 + wobble(rand, 0.06),
        ao: 0.9,
        face: 0.3,
        lift: 0.01,
        seed: rand.next(),
        flex: 0.004,
      });
    }
    const down: Vec3 = [wobble(rand, 0.7), -0.35, wobble(rand, 0.7)];
    way = onto(add(unit(way), down), q.n);
    q = face(unit(sub(along(q.p, unit(way), step), at)));
  }
}

interface Sapling {
  readonly rand: Stream;
  readonly high: number;
  /** How many leaves it has. */
  readonly count: number;
}

/** A seedling that took root in a cleft: a thin bent stem and a few loose handfuls of leaves. It is tall enough to change the outline. */
export function seedling(
  canvas: Canvas,
  at: Vec3,
  { rand, high, count }: Sapling,
): void {
  const lean: Vec3 = [wobble(rand, 0.5), 1, wobble(rand, 0.5)];
  const on = (t: number): Vec3 => [
    at[0] + lean[0] * high * t ** 1.6,
    at[1] + high * t,
    at[2] + lean[2] * high * t ** 1.6,
  ];
  const row = rand.pick([R.leaf, R.birch, R.blue]);
  const stem = (a: Vec3, b: Vec3, w: number): void =>
    dab(canvas.paint.bags.leaves, {
      p: mix(a, b, 0.5),
      n: [0, 0.2, 1],
      dir: sub(b, a),
      w: distance(a, b) * 0.75,
      h: w,
      mark: MARK.dab,
      row: R.bark,
      tone: -0.3,
      face: 1,
      seed: 0.5,
    });
  for (let i = 0; i < 7; i++) {
    stem(on(i / 7), on((i + 1) / 7), high * 0.026 * (1.3 - i / 7));
  }
  const heads = 6;
  for (let i = 0; i < heads; i++) {
    const t = 0.42 + (0.58 * (i + 1)) / heads;
    const a = i * 2.4 + wobble(rand, 0.8);
    const d = high * (i === heads - 1 ? 0.03 : 0.3 * (1.25 - t));
    const head = add(on(t), [Math.cos(a) * d, high * 0.05, Math.sin(a) * d]);
    stem(on(t - 0.1), head, high * 0.012);
    const size = high * rand.range(0.16, 0.24);
    handfuls(canvas, head, SPRIGS, {
      rand,
      size,
      count: Math.round(count / heads),
      row,
    });
  }
}

/** A clump of leaves one meter in radius, painted as a few wedges. Which way a wedge looks is its own, because the sun lights one side of a clump. */
interface Clump {
  readonly key: string;
  readonly sides: number;
  /** Leaves in a wedge. */
  readonly count: number;
  /** Whether it hangs in the air, so it is leafy underneath as well. */
  readonly isUp: boolean;
}
const HERBS: Clump = { key: "rock/herbs", sides: 6, count: 34, isUp: false };
const SPRIGS: Clump = { key: "rock/sprigs", sides: 4, count: 20, isUp: true };
/** Variants of each wedge. */
const KINDS = 18;

const HERB_LEAVES = [MARK.birch, MARK.leaves, MARK.ragged] as const;

/** What differs between leaves that hang in the air and those that lie on the ground. */
const HELD = {
  up: { size: [0.2, 0.34], lit: 0.6, tone: -0.14, ao: [0.55, 0.45] },
  low: { size: [0.1, 0.17], lit: 0.9, tone: -0.22, ao: [0.8, 0.2] },
} as const;

const wedge =
  (side: number, { sides, count, isUp }: Clump): PaintsPart =>
  (marks, draw) => {
    const { size, lit: most, tone, ao } = HELD[isUp ? "up" : "low"];
    const o = draw() * 90;
    for (const [ex, ez] of spread(count, draw)) {
      const even = ex * ex + ez * ez;
      const y = isUp ? lerp(-0.7, 1, even) : even;
      const turn = (Math.atan2(ez, ex) / TAU + 1) % 1;
      const a = ((side + turn) / sides) * TAU;
      const q = Math.sqrt(1 - y * y);
      const d: Vec3 = [Math.cos(a) * q, y, Math.sin(a) * q];
      const b = noise(d[0] * 2 + o, d[2] * 2 + y);
      const k = (0.75 + 0.25 * draw()) * (0.75 + 0.5 * b);
      const lit = smooth(-0.2, 0.9, dot(d, SUN));
      const s = lerp(size[0], size[1], draw());
      const above = Math.max(0, y);
      marks.add({
        p: [d[0] * k, d[1] * k * 0.75, d[2] * k],
        n: unit(
          isUp ? [d[0], d[1] + 0.5, d[2]] : [d[0] * 0.35, 1, d[2] * 0.35],
        ),
        dir: normalized([roll(draw, 2), roll(draw, 2), roll(draw, 2)]),
        w: s,
        h: s * 0.7,
        mark: oneOf(HERB_LEAVES, draw),
        row: lit > 0.45 || draw() < most ? TINT : R.deep,
        tone: tone + 0.15 * above * lit + (b - 0.5) * 0.12 + roll(draw, 0.04),
        ao: ao[0] + ao[1] * above,
        face: 0.5,
        seed: draw(),
        flex: 0.006,
      });
    }
  };

interface Leafy {
  readonly rand: Stream;
  readonly size: number;
  /** How many leaves there are in all. */
  readonly count: number;
  readonly row: number;
}

function handfuls(
  { paint }: Canvas,
  at: Vec3,
  clump: Clump,
  { rand, size, count, row }: Leafy,
): void {
  const { key, sides } = clump;
  const many = count / sides / clump.count;
  for (let i = 0; i < sides; i++) {
    const variant = i + sides * Math.floor(rand.next() * KINDS);
    paint.part(key, variant, wedge(i, clump), {
      bag: "leaves",
      p: [at[0], at[1] - 0.03, at[2]],
      turn: wobble(rand, 0.5),
      size,
      mark: size * Math.max(1, Math.sqrt(many)),
      full: Math.min(1, many),
      row,
    });
  }
}

/** Loose low leaves where turf and stone meet: small clumps, darkest underneath. */
export const herbs = (canvas: Canvas, at: Vec3, how: Leafy): void =>
  handfuls(canvas, at, HERBS, how);

/** Pairs of leaflets on a frond, and how many different fronds there are. Every third is an inner one, which stands steeper. */
const PAIRS = 12;
const FRONDS = 96;

/** One frond a meter long that leaves the root along x. */
const frond =
  (isInner: boolean): PaintsPart =>
  (marks, draw) => {
    const rise = isInner ? lerp(0.85, 1.1, draw()) : lerp(0.55, 0.85, draw());
    const twist = roll(draw, 0.35);
    const side: Vec3 = [0, 0, -1];
    const on = (t: number): Vec3 => [
      0.82 * t,
      rise * t * 1.15 - 0.95 * rise * t * t * t,
      -twist * t * t,
    ];
    for (let j = 0; j < PAIRS; j++) {
      const t = lerp(0.12, 0.99, (j + 0.5) / PAIRS);
      const p = on(t);
      const way = unit(sub(on(t + 0.03), p));
      const up = unit(cross(way, side));
      const n = up[1] < 0 ? scale(up, -1) : up;
      const l = 0.25 * Math.sin(Math.PI * (0.14 + 0.84 * t)) ** 1.1;
      for (const k of [-1, 1]) {
        const dir = unit(add(scale(side, k), scale(way, 0.7)));
        marks.add({
          p: along(add(p, scale(dir, l * 0.5)), [0, 1, 0], -l * 0.12),
          n: unit(add(n, scale(side, k * 0.25))),
          dir,
          w: l * 0.6,
          h: (0.95 / PAIRS) * 0.85,
          mark: MARK.streak,
          row: TINT,
          tone: 0.07 * t + (k > 0 ? 0.015 : -0.015) + roll(draw, 0.02),
          ao: 0.6 + 0.4 * t,
          face: 0.1,
          seed: draw(),
          flex: 0.012 * t,
        });
      }
      if (j % 2 === 1) continue;
      marks.add({
        p,
        n,
        dir: way,
        w: 1.1 / PAIRS,
        h: 0.014,
        mark: MARK.streak,
        row: TINT,
        tone: 0.04,
        face: 0.2,
        seed: 0.5,
        flex: 0.012 * t,
      });
    }
  };

interface Fern {
  readonly rand: Stream;
  readonly size: number;
  readonly fronds: number;
}

/** A fern: arching fronds in a shuttlecock, each drawn as pairs of narrow leaflets that shorten to a point. */
export function fern(
  { paint }: Canvas,
  at: Vec3,
  { rand, size, fronds }: Fern,
): void {
  const turn = rand.range(0, TAU);
  const row = rand.pick([R.leaf, R.lawn, R.leaf]);
  const used = new Set<number>();
  for (let i = 0; i < fronds; i++) {
    const a = turn + ((i + wobble(rand, 0.6)) / fronds) * TAU;
    const out: Vec3 = [Math.cos(a), 0, Math.sin(a)];
    const isInner = i % 3 === 0;
    const long = size * rand.range(0.75, 1.1) * (isInner ? 0.85 : 1);
    const kind = isInner ? 0 : 1 + (i % 2);
    let own = Math.floor((rand.next() * FRONDS) / 3);
    while (used.has(own * 3 + kind)) own = (own + 1) % (FRONDS / 3);
    used.add(own * 3 + kind);
    const lit = smooth(-0.6, 0.8, dot(out, SUN));
    paint.part("rock/frond", own * 3 + kind, frond(isInner), {
      bag: "leaves",
      p: [at[0], at[1] - 0.02, at[2]],
      turn: toward(out),
      size: long,
      tone: -0.17 + 0.1 * lit + wobble(rand, 0.06),
      row,
    });
  }
}

/** Flowers in a bunch, and how many different bunches there are. */
const BUNCH = 6;
const BUNCHES = 96;

interface Flower {
  readonly foot: Vec3;
  readonly lean: Vec3;
  readonly big: number;
}

/** Where the flowers of a bunch stand, one meter tall. Its stems and its heads are two parts, because petals and leaves take the light differently, and both ask here. */
function bunch(variant: number): Flower[] {
  const r = streamOf(`bunch ${variant}`);
  return Array.from({ length: BUNCH }, (_, i) => {
    const a = i * 2.4 + wobble(r, 1);
    const d = Math.sqrt((i + r.next()) / BUNCH);
    const h = r.range(0.6, 1.1) * (1 - 0.2 * d);
    return {
      foot: [Math.cos(a) * d * 0.42, 0, Math.sin(a) * d * 0.42],
      lean: [
        Math.cos(a) * 0.2 * h + wobble(r, 0.2),
        h,
        Math.sin(a) * 0.2 * h + wobble(r, 0.2),
      ],
      big: r.range(0.8, 1.2),
    };
  });
}

const stems =
  (variant: number): PaintsPart =>
  (marks: Marks, draw) => {
    for (const [i, { foot, lean }] of bunch(variant).entries()) {
      marks.add({
        p: along(foot, lean, 0.3),
        n: [0, 1, 0.01],
        dir: unit(lean),
        w: lean[1] * 0.7,
        h: 0.018,
        mark: MARK.streak,
        row: R.leaf,
        tone: -0.12,
        face: 0.9,
        flex: 0.008,
        seed: 0.5,
      });
      if (i % 2 === 1) continue;
      marks.add({
        p: along(foot, lean, lerp(0.05, 0.5, draw())),
        n: [0, 1, 0],
        dir: normalized([roll(draw, 2), roll(draw, 2), roll(draw, 2)]),
        w: 0.3,
        h: 0.215,
        mark: draw() < 0.5 ? MARK.birch : MARK.leaves,
        row: R.leaf,
        tone: -0.16 + roll(draw, 0.06),
        face: 0.5,
        flex: 0.005,
        seed: draw(),
      });
    }
  };

/** The ramp of a flower's heart, and how much lighter than its petals it is, because a placement tones both. */
interface Eye {
  readonly row: number;
  readonly tone: number;
}

const heads =
  (variant: number, eye: Eye | undefined): PaintsPart =>
  (marks, draw) => {
    for (const { foot, lean, big } of bunch(variant)) {
      const top = add(foot, lean);
      const n = unit([
        roll(draw, 0.9) + SUN[0] * 0.4,
        1,
        roll(draw, 0.9) + SUN[2] * 0.4,
      ]);
      const tone = roll(draw, 0.1);
      marks.add({
        p: top,
        n,
        dir: normalized([roll(draw, 2), roll(draw, 2), roll(draw, 2)]),
        w: big,
        h: big * 0.9,
        mark: MARK.petal,
        row: TINT,
        tone,
        face: 0.6,
        lift: 0.01,
        seed: 0.5,
        flex: 0.01,
      });
      if (eye === undefined) continue;
      marks.add({
        p: along(top, n, 0.025),
        n,
        w: big * 0.3,
        h: big * 0.28,
        mark: MARK.dab,
        row: eye.row,
        tone: eye.tone,
        face: 0.6,
        lift: 0.016,
        seed: 0.5,
        flex: 0.01,
      });
    }
  };

/** A kind of flower: the ramps of its petals and, if it has one, its heart. */
export interface Bloom {
  readonly row: number;
  readonly eye?: number;
}

interface Posy {
  readonly rand: Stream;
  readonly count: number;
  readonly tall: number;
  readonly bloom: Bloom;
  readonly wide: number;
  readonly size: number;
}

/** Colored petals sit lower in their ramps, where the color is. */
function deepOf({ row }: Bloom): number {
  if (row === R.daisy) return -0.04;
  return row === R.sun ? -0.12 : -0.3;
}

function headsOf({ row, eye }: Bloom): string {
  if (eye === undefined) return "rock/posy heads";
  return row === R.daisy ? "rock/posy daisies" : "rock/posy eyed";
}

/** Small flowers on thin stems, gathered in loose handfuls with grass between them. */
export function posy(
  { paint }: Canvas,
  at: Vec3,
  { rand, count, tall, bloom, wide, size }: Posy,
): void {
  const deep = deepOf(bloom);
  const eye =
    bloom.eye === undefined ? undefined : { row: bloom.eye, tone: -deep };
  const many = Math.round(count / BUNCH);
  const turn = rand.range(0, TAU);
  for (let i = 0; i < many; i++) {
    const a = turn + i * 2.4 + wobble(rand, 0.8);
    const d = many > 1 ? wide * 0.72 * Math.sqrt((i + 0.5) / many) : 0;
    const own = Math.floor(rand.next() * BUNCHES);
    const place = {
      p: [at[0] + Math.cos(a) * d, at[1], at[2] + Math.sin(a) * d] as const,
      turn: rand.range(0, TAU),
      size: tall * rand.range(0.88, 1.08) * (1 - (0.15 * d) / wide),
    };
    paint.part("rock/posy stems", own, stems(own), { ...place, bag: "leaves" });
    paint.part(headsOf(bloom), own, heads(own, eye), {
      ...place,
      bag: "bloom",
      mark: size,
      row: bloom.row,
      tone: deep,
    });
  }
}
