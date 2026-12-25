// Low growth that keeps a plant company: mats of tiny flowers, fans of long
// leaves, bramble canes and uncut grass.

import {
  type Vec3,
  along,
  clamp,
  cross,
  lerp,
  mix,
  noise,
  oneOf,
  smooth,
  sub,
} from "@gaia/numbers";
import { type Draw, UP, about, wobble } from "../beds/chance.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { TINT } from "../paint/paint.ts";
import { normalized } from "../paint/turns.ts";
import { berries, blossom } from "./blossom.ts";
import {
  type Planter,
  type Stroke,
  lit,
  nearest,
  placedAt,
  plan,
  run,
  sheet,
  turned,
  yawed,
} from "./sow.ts";
import {
  ROUND,
  TRUE,
  anyWay,
  arch,
  leaf,
  placeOn,
  runOn,
  stalk,
} from "./strokes.ts";

const MATS = run(0, 64);
const matPlan = (draw: Draw): readonly Stroke[] =>
  Array.from({ length: 14 }, (_, i): Stroke => {
    const a = i * 2.4 + wobble(draw, 0.8);
    const o = 0.12 * ((i + draw()) / 14) ** 0.55;
    const up = draw();
    const e = lerp(0.056, 0.036, draw()) * lerp(0.8, 1.15, draw());
    return {
      p: [
        Math.cos(a) * o,
        up * 0.085 * (1 - 0.4 * (o / 0.12)),
        Math.sin(a) * o,
      ],
      n: about(UP, 0.7, draw),
      dir: anyWay(draw),
      w: e * 1.2,
      h: e,
      mark: oneOf([MARK.birch, MARK.leaves, MARK.birch], draw),
      row: i > 10 ? R.deep : TINT,
      tone: lerp(-0.11, 0.04, up) + wobble(draw, 0.04),
      face: 0.5,
      seed: 0.5,
      flex: 0.005,
    };
  });

const HANDFULS = run(0, 48);
/** One handful of tiny flowers over a touch of their own shade. */
function handfulPlan(draw: Draw, eye: number | undefined): readonly Stroke[] {
  const flower = { row: TINT, seed: 0.5, flex: 0.005 };
  const strokes: Stroke[] = [
    {
      ...flower,
      p: [0, 0, 0],
      n: UP,
      dir: anyWay(draw),
      w: 0.048,
      h: 0.04,
      mark: MARK.dots,
      tone: -0.16,
      face: 0.45,
    },
  ];
  for (let j = 0; j < 8; j++) {
    const a = j * 2.4;
    const d = 0.1 * Math.sqrt((j + draw()) / 8);
    const t = 0.02 * lerp(0.75, 1.15, draw());
    const p: Vec3 = [Math.cos(a) * d, 0.015 + 0.03 * draw(), Math.sin(a) * d];
    strokes.push({
      ...flower,
      p,
      n: about(UP, 0.6, draw),
      dir: anyWay(draw),
      w: t,
      h: t * 0.85,
      mark: draw() < 0.6 ? MARK.petal : MARK.dab,
      tone: 0.03 + wobble(draw, 0.08),
      face: 0.55,
      lift: 0.012,
    });
    if (eye === undefined || j % 2 === 0) continue;
    strokes.push({
      ...flower,
      p,
      n: UP,
      dir: anyWay(draw),
      w: t * 0.3,
      h: t * 0.28,
      mark: MARK.dab,
      row: eye,
      tone: -0.05,
      face: 0.55,
      lift: 0.02,
    });
  }
  return strokes;
}

export interface Mat {
  readonly x: number;
  readonly z: number;
  /** How far it runs from its middle. */
  readonly w: number;
  readonly row: number;
  readonly near: number;
  /** How rich in flowers it is, and how high. */
  readonly flowers: number;
  readonly high?: number;
  /** About how many leaves it has. */
  readonly n: number;
  readonly eye?: number | undefined;
}

/** A low mat that runs out into the lawn: small leaves close to the earth, sown with handfuls of tiny flowers. Its outline wanders, and at its edge it takes the lawn's own color. */
export function mat(
  planter: Planter,
  draw: Draw,
  { x, z, w, row, near, flowers, high = 0.09, n, eye }: Mat,
): void {
  const k = draw() * 99;
  const turn = draw() * ROUND;
  /** A place on it toward an angle, and how far out that is. */
  const placeAt = (a: number, far: number): readonly [Vec3, number] => {
    const o =
      far ** 0.6 *
      lerp(0.5, 1.2, noise(Math.cos(a) * 1.6 + k, Math.sin(a) * 1.6));
    const u = Math.cos(a) * o * w;
    const v = Math.sin(a) * o * w * 0.66;
    const p: Vec3 = [
      x + u * Math.cos(turn) - v * Math.sin(turn),
      0,
      z + u * Math.sin(turn) + v * Math.cos(turn),
    ];
    return [p, o];
  };
  const count = Math.max(2, Math.round(n / 14));
  for (let i = 0; i < count; i++) {
    const a = i * 2.4 + wobble(draw, 0.8);
    const [p, o] = placeAt(a, (i + draw()) / count);
    const edge = clamp(o * 1.1 - 0.1);
    const variant = planter.unlike("mat", p, MATS, draw, 0.5);
    planter.sow("mat", variant, plan("mat", variant, matPlan), {
      bag: "leaves",
      p,
      turn: yawed(draw() * ROUND),
      size: Math.min(1.15, 0.5 + 1.6 * w) * Math.sqrt(high / 0.09),
      mark: lerp(1.15, 0.75, Math.min(1, o)),
      row: R.leaf,
      into: R.lawn,
      share: edge,
      tone: -0.09 * edge + 0.05 * (noise(p[0] * 6 + k, p[2] * 6) - 0.5),
      ...lit(0.7),
    });
  }
  const eyes = eye === undefined ? 0 : 4;
  const key = `sown:${eye ?? "none"}`;
  for (let i = 0; i < flowers * w * 26; i++) {
    const [[px, , pz], o] = placeAt(draw() * ROUND, draw());
    if (noise(px * 2.6 + k, pz * 2.6) < 0.36) continue;
    const p: Vec3 = [px, high * (1.1 - 0.7 * o * o) * 0.9, pz];
    const many = Math.round(lerp(8, 3, o));
    const variant = planter.unlike(key, p, HANDFULS, draw, 0.4);
    const strokes = plan(key, variant, (own) => handfulPlan(own, eye));
    planter.sow(key, variant, strokes, {
      bag: "bloom",
      p,
      turn: yawed(draw() * ROUND),
      size: 1,
      mark: lerp(1.1, 0.8, o),
      full: Math.min(1, (1 + many * (eyes > 0 ? 1.5 : 1)) / (9 + eyes)),
      row,
      into: near,
      share: near === row ? 0 : 0.2,
      tone: wobble(draw, 0.1) - 0.06,
      ...lit(0.6),
    });
  }
}

/** Long leaves that stand, as of iris, and those that bend over, as of bluebells. */
const SWORDS = { key: "swords", most: 9, stiff: 0.93 } as const;
const STRAPS = { key: "straps", most: 13, stiff: 0.45 } as const;
/** The share of dry leaves in a fan of each age. */
const SERE = [0, 0.25, 0.6] as const;
const FANS = 32;

function strapsPlan(
  draw: Draw,
  { most, stiff }: typeof SWORDS | typeof STRAPS,
  dry: number,
): readonly Stroke[] {
  const strokes: Stroke[] = [];
  const first = draw() * ROUND;
  for (let i = 0; i < most; i++) {
    const a = first + i * 2.4 + draw();
    const long = lerp(0.6, 1.1, draw());
    const isGone = draw() < dry;
    const line = arch(
      [Math.cos(a) * 0.15 * draw(), 0, Math.sin(a) * 0.15 * draw()],
      [Math.cos(a), lerp(1.2, 4, stiff) * lerp(0.8, 1.2, draw()), Math.sin(a)],
      long,
      draw,
      {
        sag: lerp(1.5, 0.35, stiff) * (isGone ? 1.8 : 1),
        steps: 3,
        crook: 0.04,
        floor: 0.07,
      },
    );
    const tone = wobble(draw, 0.1);
    const rowAt = (j: number): number => {
      if (isGone && j > 0) return j === 2 && i % 2 === 1 ? R.straw : R.wild;
      return j === 0 || draw() < 0.3 ? R.deep : TINT;
    };
    for (const [j, thick] of [1.05, 1.15, 1].entries()) {
      const [from, to] = [line[j] as Vec3, line[j + 1] as Vec3];
      strokes.push({
        p: mix(from, to, 0.5),
        n: about(UP, 0.4, draw),
        dir: normalized(sub(to, from)),
        w: (long / 3) * 0.78,
        h: 0.045 * thick * (j === 2 ? 1.5 : 1),
        mark: j === 2 ? MARK.streak : MARK.dab,
        row: rowAt(j),
        tone: tone + lerp(-0.16, 0.06, j / 2) - (isGone ? 0.08 : 0),
        face: 0.72,
        seed: 0.5,
        flex: 0.012 * j,
      });
    }
  }
  return strokes;
}

export interface Straps {
  readonly x: number;
  readonly z: number;
  readonly long: number;
  readonly n: number;
  readonly wide: number;
  /** Whether they stand like swords. */
  readonly isStiff?: boolean;
  readonly row?: number;
  readonly dry: number;
}

/** A fountain of long narrow leaves that bend over at their tips: iris, daylily, bluebell. */
export function straps(
  planter: Planter,
  draw: Draw,
  { x, z, long, n, wide, isStiff = false, row = R.leaf, dry }: Straps,
): void {
  const of = isStiff ? SWORDS : STRAPS;
  const old = Number(dry >= 0.12) + Number(dry >= 0.4);
  const p: Vec3 = [x, -0.02, z];
  const few = run(old * FANS, FANS);
  const variant = planter.unlike(of.key, p, few, draw, 1);
  const strokes = plan(of.key, variant, (own) =>
    strapsPlan(own, of, SERE[old] as number),
  );
  planter.sow(of.key, variant, strokes, {
    bag: "leaves",
    p,
    turn: yawed(draw() * ROUND),
    size: long,
    mark: Math.min(long * 1.15, Math.max(long * 0.95, wide / 0.045)),
    full: Math.min(1, n / of.most),
    row,
    tone: wobble(draw, 0.04),
    ...lit(0.5),
  });
}

/** How long a cane is against its leaves, and the two ways it bows: how it sets out, and how far it sags. */
const CANES = [0.45, 0.65, 0.9, 1.25] as const;
const BOWS = [
  { out: [0.6, 1.5], sag: 1.65 },
  { out: [0.95, 1.35], sag: 2.6 },
] as const;
const ALIKE = 16;
const A_BOW = CANES.length * ALIKE;

/** A place on a cane where leaves sit, and the way they look. */
interface Node {
  readonly p: Vec3;
  readonly out: Vec3;
  readonly t: number;
}

function canePlan(
  draw: Draw,
  variant: number,
): { readonly leaves: readonly Stroke[]; readonly nodes: readonly Node[] } {
  const bow = Math.floor(variant / A_BOW);
  const long = CANES[Math.floor((variant % A_BOW) / ALIKE)] as number;
  const { out: way, sag } = BOWS[bow] as (typeof BOWS)[number];
  const line = arch([0, 0, 0], [way[0], way[1], 0], long, draw, {
    sag,
    steps: 8,
    crook: 0.14,
    floor: bow === 0 ? 0.02 : -9,
  });
  const { leaves } = sheet();
  stalk(leaves, line, {
    wide: 0.0075,
    row: draw() < 0.4 ? R.bark : R.moss,
    tone: -0.15,
    flex: 0.004,
    taper: 0.7,
    n: UP,
  });
  const count = Math.round(long * 9);
  const nodes = Array.from({ length: count }, (_, i): Node => {
    const t = lerp(0.12, 1, (i + draw()) / count);
    const p = placeOn(line, t);
    const a = i * 2.4;
    const out = normalized(
      along([Math.cos(a), 0.4, Math.sin(a)], runOn(line, t), 0.6),
    );
    const s = 0.07 * lerp(1.1, 0.7, t) * lerp(0.8, 1.2, draw());
    const tone = lerp(-0.12, 0, smooth(0, 0.6, p[1])) + wobble(draw, 0.05);
    const side = normalized(cross(out, UP));
    for (const e of [0, -0.9, 0.9]) {
      leaf(leaves, {
        p,
        dir: along(out, side, e),
        long: s * (e === 0 ? 1.1 : 0.85),
        wide: s * 0.6,
        row: TINT,
        tone: tone + e * 0.02,
        mark: MARK.dab,
        face: 0.45,
        keep: TRUE,
      });
    }
    return { p, out, t };
  });
  return { leaves: leaves.all, nodes };
}

export interface Cane {
  readonly p: Vec3;
  readonly dir: Vec3;
  readonly long: number;
  /** The share of its leaves, and how rich it is in flowers and berries. */
  readonly leaves: number;
  readonly flowers: number;
  readonly tone?: number;
  readonly isBowed?: boolean;
  readonly row?: number;
  /** How large its leaves are. */
  readonly size?: number;
}

/** A bramble cane: a brown or green arch with leaves in threes, a pale flower or a dark berry. */
export function cane(
  planter: Planter,
  draw: Draw,
  {
    p,
    dir,
    long,
    leaves,
    flowers,
    tone = 0,
    isBowed = false,
    row = R.leaf,
    size = 1,
  }: Cane,
): void {
  const bow = Number(isBowed);
  const length = nearest(CANES, long / size);
  const few = run(bow * A_BOW + length * ALIKE, ALIKE);
  const variant = planter.unlike("cane", p, few, draw, long);
  const { leaves: strokes, nodes } = plan("cane", variant, canePlan);
  const flat = Math.hypot(dir[0], dir[2]);
  const [x, y] = (BOWS[bow] as (typeof BOWS)[number]).out;
  const lean = Math.atan2(flat, dir[1]) - Math.atan2(x, y);
  const at = {
    p,
    turn: yawed(Math.atan2(dir[2], dir[0]), clamp(lean, -0.6, 0.6)),
    size: long / (CANES[length] as number),
  };
  planter.sow("cane", variant, strokes, {
    ...at,
    bag: "leaves",
    row,
    tone: tone + 0.18 * smooth(0, 0.9, p[1] + 0.2 * long) - 0.03,
    ...lit(0.35),
    full: Math.min(1, (8 + (strokes.length - 8) * leaves) / strokes.length),
  });
  for (const node of nodes) {
    if (draw() < flowers * 0.4 && node.t > 0.35) {
      blossom(planter, draw, {
        p: placedAt(along(node.p, node.out, 0.06 / at.size), at),
        n: turned(node.out, at.turn),
        size: 0.026,
        row: oneOf([R.daisy, R.rose], draw),
        tone: 0,
        eye: R.sun,
      });
    } else if (draw() < flowers * 0.35) {
      berries(planter, draw, {
        p: placedAt(node.p, at),
        size: 0.035,
        row: R.violet,
        near: R.lily,
        share: 0.5,
        n: 4,
        tone: -0.3,
        dab: 0.4,
      });
    }
  }
}

/** How tall a sheaf is, and how dry. */
const HAYS = [0.2, 0.32, 0.46, 0.66] as const;
const DRY = [0.25, 0.5, 0.75] as const;
const SHEAVES = 10;

function hayPlan(draw: Draw, variant: number): readonly Stroke[] {
  const high = HAYS[Math.floor(variant / 30)] as number;
  const dry = DRY[Math.floor(variant / SHEAVES) % 3] as number;
  const wide = 0.0075 + 0.008 * high;
  const strokes: Stroke[] = [];
  for (let i = 0; i < 6; i++) {
    const a = wobble(draw, 3.4);
    const k = 0.3 * draw() + 0.08;
    const long = high * lerp(0.55, 1.12, draw());
    const p: Vec3 = [wobble(draw, 0.18), 0, wobble(draw, 0.18)];
    const up = normalized([Math.cos(a) * k, 1, Math.sin(a) * k]);
    const bent = k + 0.45;
    const nod = normalized([Math.cos(a) * bent, 0.8, Math.sin(a) * bent]);
    const middle = along(p, up, long * 0.55);
    const sere = (): number => (draw() < 0.3 ? R.straw : R.wild);
    const row = draw() < dry ? sere() : R.lawn;
    const tone = wobble(draw, 0.06);
    const flex = long * 0.05;
    const piece = (
      from: Vec3,
      dir: Vec3,
      l: number,
      h: number,
      ramp: number,
      value: number,
    ): Stroke => ({
      p: along(from, dir, l * 0.5),
      n: UP,
      dir,
      w: l * 0.56,
      h,
      mark: MARK.streak,
      row: ramp,
      tone: value,
      face: 0.95,
      seed: 0.5,
      flex,
    });
    const nodding = (row === R.lawn ? -0.05 : -0.1) + tone;
    strokes.push(
      piece(p, up, long * 0.6, wide * 1.3, R.lawn, -0.13 + tone),
      piece(middle, nod, long * 0.5, wide, row, nodding),
    );
    if (draw() >= 0.55) continue;
    // The ear moves with the blade that carries it.
    for (let j = 0; j < 4; j++) {
      const [x, y, z] = along(middle, nod, long * (0.26 + 0.075 * j));
      const isUp = j % 2 === 1;
      strokes.push({
        p: [x, y + (isUp ? 0.4 : -0.4) * wide, z],
        n: UP,
        dir: [nod[0], nod[1] + (isUp ? 0.35 : -0.35), nod[2]],
        w: wide * 2.3,
        h: wide * (1.05 - 0.13 * j),
        mark: MARK.dab,
        row,
        tone: -0.06 + tone + wobble(draw, 0.05),
        face: 0.95,
        seed: 0.5,
        flex,
      });
    }
  }
  return strokes;
}

export interface Hay {
  readonly x: number;
  readonly z: number;
  readonly high: number;
  /** How many stems it has, and how far apart its sheaves stand. */
  readonly n: number;
  readonly spread?: number;
  readonly dry: number;
}

/** Long meadow grass gone to seed, in a loose sheaf. Every stem is the lawn's green at its foot, ripens toward the top and nods. */
export function hay(
  planter: Planter,
  draw: Draw,
  { x, z, high, n, spread = 0.1, dry }: Hay,
): void {
  const tall = nearest(HAYS, high);
  const sere = nearest(DRY, dry);
  const few = run((tall * 3 + sere) * SHEAVES, SHEAVES);
  const off = (): number => (n > 6 ? wobble(draw, spread) : 0);
  for (let left = n; left > 0; left -= 6) {
    const p: Vec3 = [x + off(), -0.02, z + off()];
    const variant = planter.unlike("hay", p, few, draw, 0.5);
    planter.sow("hay", variant, plan("hay", variant, hayPlan), {
      bag: "leaves",
      p,
      turn: yawed(draw() * ROUND),
      size: high / (HAYS[tall] as number),
      full: Math.min(1, left / 6),
      ...lit(0.5),
    });
  }
}
