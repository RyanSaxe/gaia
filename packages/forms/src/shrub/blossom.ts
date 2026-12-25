// Blossom and fruit. Each is painted in many variants for the ways it can look,
// in the light it stands in, and turned only the little that is left.

import {
  type Vec3,
  add,
  along,
  cross,
  dot,
  lerp,
  oneOf,
  scale,
  smooth,
} from "@gaia/numbers";
import { type Draw, UP, about, calm, strayed, wobble } from "../beds/chance.ts";
import { R, SUNUP } from "../paint/light.ts";
import { MARK, type Marks } from "../paint/marks.ts";
import { TINT } from "../paint/paint.ts";
import { normalized } from "../paint/turns.ts";
import {
  type Planter,
  type Stroke,
  between,
  facing,
  fanned,
  lit,
  plan,
  run,
  yawed,
} from "./sow.ts";
import { ROUND, anyWay } from "./strokes.ts";

const FACES = fanned(32, -0.75);
const HEADS = fanned(128, -0.75);
const SPRAYS = fanned(64, -0.75);

/** What a flower's heart is called in the name of its part. */
const eyeName = (eye: number | undefined): string => String(eye ?? "none");

/** One small open flower a meter wide: a shaded petal mark, a lit one over it, and a warm eye. */
function flowerPlan(
  draw: Draw,
  n: Vec3,
  eye: number | undefined,
): readonly Stroke[] {
  const dir = anyWay(draw);
  const petal = {
    mark: MARK.petal,
    row: TINT,
    face: 0.55,
    seed: 0.5,
    flex: 0.01,
    n,
  };
  const petals: readonly Stroke[] = [
    { ...petal, p: [0, 0, 0], dir, w: 0.92, h: 0.82, tone: 0.07, lift: 0.25 },
    { ...petal, p: [0, -0.22, 0], dir, w: 1, h: 0.92, tone: -0.1 },
  ];
  if (eye === undefined) return petals;
  return [
    ...petals,
    {
      ...petal,
      p: [0, 0, 0],
      dir: [1, 0, 0],
      w: 0.24,
      h: 0.22,
      mark: MARK.dab,
      row: eye,
      tone: -0.1,
      lift: 0.45,
    },
  ];
}

export interface Blossom {
  readonly p: Vec3;
  /** The way it looks. */
  readonly n: Vec3;
  readonly size: number;
  readonly row: number;
  readonly tone: number;
  readonly eye?: number | undefined;
}

export function blossom(
  planter: Planter,
  draw: Draw,
  { p, n, size, row, tone, eye }: Blossom,
): void {
  const key = `blossom:${eyeName(eye)}`;
  const variant = planter.unlike(key, p, facing(FACES, n, 8), draw, 0.3);
  const face = FACES[variant] as Vec3;
  const strokes = plan(key, variant, (own) => flowerPlan(own, face, eye));
  planter.sow(key, variant, strokes, {
    bag: "bloom",
    p,
    turn: between(face, normalized(n)),
    size,
    row,
    tone,
    ...lit(0.5),
  });
}

function bunchPlan(
  draw: Draw,
  d: Vec3,
  { most, size, eye }: Spray,
): readonly Stroke[] {
  const first = draw() * ROUND;
  const petal = {
    row: TINT,
    face: 0.62,
    seed: 0.5,
    flex: 0.01,
    mark: MARK.petal,
  };
  const strokes: Stroke[] = [
    {
      ...petal,
      p: add(scale(d, -0.45), [0, -0.2, 0]),
      n: d,
      dir: anyWay(draw),
      w: 0.72,
      h: 0.55,
      mark: MARK.dots,
      tone: -0.2,
      face: 0.55,
    },
  ];
  for (let i = 0; i < most; i++) {
    const a = first + i * 2.4;
    const e = 0.95 * Math.sqrt((i + 0.4) / most);
    const flat: Vec3 = [Math.cos(a) * e, wobble(draw, 1.1), Math.sin(a) * e];
    const p = along(flat, d, 0.2);
    const t = size * lerp(0.78, 1.14, draw());
    const sunward: Vec3 = [
      d[0] + SUNUP[0] * 0.6,
      d[1] + 0.3,
      d[2] + SUNUP[2] * 0.6,
    ];
    const n = about(sunward, 1.1, draw);
    strokes.push({
      ...petal,
      p,
      n,
      dir: anyWay(draw),
      w: t,
      h: t * lerp(0.72, 0.95, draw()),
      tone: 0.13 * p[1] + 0.03 + wobble(draw, 0.03),
      lift: 0.08,
    });
    if (eye === undefined || i % 2 === 0) continue;
    strokes.push({
      ...petal,
      p,
      n,
      dir: anyWay(draw),
      w: t * 0.27,
      h: t * 0.25,
      mark: MARK.dab,
      row: eye,
      tone: -0.1,
      lift: 0.14,
    });
  }
  return strokes;
}

/** The two sprays there are. A small one has fewer and broader petals for its width. */
interface Spray {
  readonly name: string;
  /** The most flowers it holds, and half the width of one against the spray. */
  readonly most: number;
  readonly size: number;
  readonly eye?: number | undefined;
}
const FEW = { name: "few", most: 4, size: 0.4 } as const;
const MANY = { name: "many", most: 7, size: 0.34 } as const;

export interface Bunch {
  readonly p: Vec3;
  /** The way it looks. */
  readonly d: Vec3;
  readonly row: number;
  /** The ramp of some of its flowers. */
  readonly near?: number;
  /** Half the width of a flower, how many there are, and half the width of the bunch. */
  readonly size: number;
  readonly many: number;
  readonly wide: number;
  readonly eye?: number | undefined;
  /** How much light there is where it hangs, 0 to 1. */
  readonly light?: number;
}

/** A loose spray of small flowers over one dab of their own shade. Each turns its own way, the shaded ones hang below and the pale ones look at the sun, so from a few strides off it is one touch of paint. */
export function bunch(
  planter: Planter,
  draw: Draw,
  { p, d, row, near = row, size, many, wide, eye, light = 0.6 }: Bunch,
): void {
  const spray = { ...(many < 5 ? FEW : MANY), eye };
  const key = `bunch:${spray.name}:${eyeName(eye)}`;
  const turn = yawed(wobble(draw, 0.7));
  const few = facing(SPRAYS, d, 7);
  const variant = planter.unlike(key, p, few, draw, wide * 4, turn);
  const eyes = (of: number): number =>
    eye === undefined ? 0 : Math.floor(of / 2);
  const marks = 1 + spray.most + eyes(spray.most);
  const strokes = plan(key, variant, (own) =>
    bunchPlan(own, SPRAYS[variant] as Vec3, spray),
  );
  planter.sow(key, variant, strokes, {
    bag: "bloom",
    p,
    turn,
    size: wide,
    mark: size / spray.size,
    full: Math.min(1, (1 + many + eyes(many)) / marks),
    row,
    into: near,
    share: near === row ? 0 : 0.24,
    tone: lerp(-0.15, 0.03, light) + wobble(draw, 0.04),
    ...lit(0.55),
  });
}

const MOPS = run(0, 64);

function mopPlan(draw: Draw, n: number): readonly Stroke[] {
  const petal = { row: TINT, mark: MARK.petal, seed: 0.5, flex: 0.008 };
  const ball = Array.from({ length: 4 }, (_, i): Stroke => {
    const at: Vec3 = [
      wobble(draw, 0.4),
      (i / 3 - 0.42) * 0.6,
      wobble(draw, 0.4),
    ];
    return {
      ...petal,
      p: along(at, SUNUP, -0.12),
      n: UP,
      dir: anyWay(draw),
      w: 0.4,
      h: 0.36,
      tone: -0.27 + 0.03 * i,
      face: 0.95,
    };
  });
  const florets = Array.from({ length: n }, (_, i): Stroke => {
    const y = lerp(-0.75, 1, (i + draw()) / n);
    const a = i * 2.4 + wobble(draw, 0.4);
    const q = Math.sqrt(1 - y * y);
    const e: Vec3 = [Math.cos(a) * q, y, Math.sin(a) * q];
    return {
      ...petal,
      p: [e[0], e[1] * 0.82, e[2]],
      n: e,
      dir: anyWay(draw),
      w: 0.33 * lerp(0.85, 1.12, draw()),
      h: 0.29,
      tone:
        lerp(-0.25, 0.1, smooth(-0.6, 0.95, dot(e, SUNUP))) -
        0.06 * (1 - y) +
        0.03 +
        wobble(draw, 0.03),
      face: 0.5,
      lift: 0.08 * draw(),
    };
  });
  return [...ball, ...florets];
}

export interface Mophead {
  readonly p: Vec3;
  readonly d: Vec3;
  readonly size: number;
  readonly row: number;
  readonly near: number;
  readonly tone?: number;
  readonly light: number;
  /** How many florets it has. */
  readonly n: number;
}

/** A round head of close florets: a soft shaded ball first, then petals that lighten toward the sun. */
export function mophead(
  planter: Planter,
  draw: Draw,
  { p, d, size, row, near, tone = 0, light, n }: Mophead,
): void {
  const up = normalized([d[0] * 0.7, d[1] * 0.6 + 0.5, d[2] * 0.7]);
  const c = along(p, up, size * 0.35);
  const key = `mophead:${n}`;
  const variant = planter.unlike(key, c, MOPS, draw, size * 6);
  const strokes = plan(key, variant, (own) => mopPlan(own, n));
  planter.sow(key, variant, strokes, {
    bag: "bloom",
    p: c,
    turn: yawed(wobble(draw, 0.6)),
    size,
    row,
    into: near,
    share: near === row ? 0 : 0.3,
    tone: tone + lerp(-0.1, 0.03, light) + wobble(draw, 0.05),
    ...lit(0.4),
  });
}

function rosePlan(draw: Draw, d: Vec3): readonly Stroke[] {
  const u = normalized(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : UP));
  const w = cross(u, d);
  const first = draw() * ROUND;
  const petal = (
    a: number,
    [out, up]: readonly [out: number, up: number],
    size: number,
    tone: number,
    lift: number,
    mark: number = MARK.dab,
  ): Stroke => {
    const e = along(scale(u, Math.cos(a)), w, Math.sin(a));
    return {
      p: along(scale(e, out), d, up),
      n: d,
      dir: cross(d, e),
      w: size,
      h: size * 0.8,
      mark,
      row: TINT,
      tone: tone + 0.2 * dot(e, SUNUP) + wobble(draw, 0.04),
      face: 0.5,
      lift,
      seed: 0.5,
      flex: 0.01,
    };
  };
  return [
    ...[0, 1, 2, 3, 4].map((i) =>
      petal(
        first + i * 2.513,
        [0.56, 0],
        0.62,
        -0.02 - 0.05 * (i % 2),
        0.036 * i,
      ),
    ),
    ...[0, 1, 2].map((i) =>
      petal(first + 0.6 + i * 2.094, [0.27, 0.16], 0.4, 0.07, 0.21 + 0.036 * i),
    ),
    petal(first, [0.02, 0.24], 0.22, -0.16, 0.36, MARK.clump),
  ];
}

export interface RoseHead {
  readonly p: Vec3;
  readonly d: Vec3;
  readonly size: number;
  readonly row: number;
  readonly light: number;
}

/** A full rose: broad outer petals, deep on the side away from the sun, three closer ones folded over them, and a dusky heart. */
export function roseHead(
  planter: Planter,
  draw: Draw,
  { p, d, size, row, light }: RoseHead,
): void {
  const few = facing(HEADS, d, 5);
  const variant = planter.unlike("rose", p, few, draw, size * 5);
  const face = HEADS[variant] as Vec3;
  const strokes = plan("rose", variant, (own) => rosePlan(own, face));
  planter.sow("rose", variant, strokes, {
    bag: "bloom",
    p,
    turn: between(face, normalized(d)),
    size,
    row,
    tone: lerp(-0.22, -0.07, light) + wobble(draw, 0.05),
    ...lit(0.5),
  });
}

/** The dry head a flower leaves behind. */
export const seedHead = (
  bloom: Marks,
  draw: Draw,
  p: Vec3,
  size: number,
): void =>
  bloom.add({
    p,
    n: calm(SUNUP),
    dir: anyWay(draw),
    w: size * 0.6,
    h: size * 0.52,
    mark: oneOf([MARK.clump, MARK.dab], draw),
    row: oneOf([R.straw, R.bark, R.bark], draw),
    tone: -0.12 + wobble(draw, 0.1),
    face: 0.7,
    seed: 0.5,
    flex: 0.012,
  });

const CLUSTERS = run(0, 48);

function berryPlan(draw: Draw, hasShade: boolean): readonly Stroke[] {
  const berry = { row: TINT, seed: 0.5, flex: 0.01 };
  const strokes: Stroke[] = [];
  if (hasShade) {
    strokes.push({
      ...berry,
      p: [0, -0.4, 0],
      n: UP,
      dir: anyWay(draw),
      w: 0.95,
      h: 0.8,
      mark: MARK.dots,
      tone: -0.12,
      face: 0.7,
      lift: 0.2,
    });
  }
  for (let i = 0; i < 8; i++) {
    strokes.push({
      ...berry,
      p: hasShade
        ? add(strayed(draw, 1.7, 1.5, 1.7), [0, -0.4, 0])
        : anyWay(draw),
      n: SUNUP,
      dir: anyWay(draw),
      w: 0.28,
      h: 0.28,
      mark: MARK.dab,
      tone: wobble(draw, 0.2),
      face: 0.85,
      lift: 0.4,
    });
  }
  return strokes;
}

export interface Berries {
  readonly p: Vec3;
  /** Half the width of the cluster, and of a berry against the usual 0.29 of that. */
  readonly size: number;
  readonly dab?: number;
  readonly row: number;
  readonly near?: number;
  /** The share of them in the second ramp. */
  readonly share?: number;
  /** Up to eight. */
  readonly n?: number;
  /** Whether one touch of their own color lies under them. */
  readonly hasShade?: boolean;
  readonly tone: number;
}

/** Berries, buds or seeds that hang close within a hand. */
export function berries(
  planter: Planter,
  draw: Draw,
  {
    p,
    size,
    dab = 0.29,
    row,
    near = row,
    share = 0,
    n = 7,
    hasShade = false,
    tone,
  }: Berries,
): void {
  const key = hasShade ? "fruit" : "berries";
  const under = hasShade ? 1 : 0;
  const variant = planter.unlike(key, p, CLUSTERS, draw, size * 5);
  const strokes = plan(key, variant, (own) => berryPlan(own, hasShade));
  planter.sow(key, variant, strokes, {
    bag: "bloom",
    p,
    turn: yawed(draw() * ROUND),
    size,
    mark: (size * dab) / 0.29,
    full: Math.min(1, (n + under) / (8 + under)),
    row,
    into: near,
    share,
    tone,
    ...lit(0.5),
  });
}
