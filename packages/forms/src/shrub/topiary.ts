// Box and yew that somebody clips. Young, it is a few green cushions by a path.
// Later one of them has been let up into a shape, and the cushions and flowers
// stay round its feet. Without the shears the shape blurs under new shoots, then
// its trunk splits and the halves fall apart.

import { type Vec3, add, along, clamp, lerp, oneOf } from "@gaia/numbers";
import { wobble } from "../beds/chance.ts";
import { R } from "../paint/light.ts";
import { normalized } from "../paint/turns.ts";
import { tubeOf } from "../tube.ts";
import { type Bough, footOf, outOf, rimOf, topOf } from "./boughs.ts";
import {
  type Grown,
  type Growing,
  HUES,
  bareLimb,
  finished,
  grownBy,
} from "./growing.ts";
import { heap } from "./heap.ts";
import { mat } from "./low.ts";
import { ROUND, anyWay, arch, leaf, stalk } from "./strokes.ts";

const ball = (
  x: number,
  y: number,
  z: number,
  rx: number,
  ry = rx,
  rz = rx,
): Bough => ({ c: [x, y, z], r: [rx, ry, rz] });

const coneOf = (low: number, high: number, wide: number): Bough[] =>
  Array.from({ length: 8 }, (_, i) =>
    ball(
      0,
      lerp(low, high, i / 7),
      0,
      wide * lerp(1, 0.16, (i / 7) ** 1.15),
      ((high - low) / 7) * 1.1,
    ),
  );

type Style = "cushions" | "cone" | "tiers" | "spiral" | "arch" | "bird";

const STYLES: readonly (readonly Style[])[] = [
  ["cushions"],
  ["cushions", "cushions", "cone"],
  ["tiers", "cone", "spiral", "bird"],
  ["bird", "spiral", "tiers", "arch"],
  ["bird", "arch", "spiral", "arch"],
];

/** The temper of one clipped shape. */
interface Cut {
  /** Its size, in meters. */
  readonly q: number;
  /** Which way it looks. */
  readonly face: 1 | -1;
  readonly long: number;
  /** How high a bird holds its head and tail. */
  readonly proud: number;
  readonly turn: number;
}

/** A cushion as it is pressed against others, at an angle and a distance. */
function cushion({ draw }: Growing, a: number, o: number, k: number): Bough {
  const wide = (low: number, high: number): number =>
    k * lerp(low, high, draw());
  return ball(
    Math.cos(a) * o,
    k * 0.45,
    Math.sin(a) * o,
    wide(0.95, 1.1),
    wide(0.7, 0.92),
    wide(0.9, 1.05),
  );
}

const SHAPES: Readonly<
  Record<Style, (g: Growing, cut: Cut) => readonly Bough[]>
> = {
  /** Cushions of every size, pressed against each other. */
  cushions: (g, { q, turn }) => {
    const { draw, weight } = g;
    return [
      cushion(g, turn, q * 0.45, q * 0.86),
      cushion(g, turn + 2.3, q * 0.95, q * lerp(0.56, 0.7, draw())),
      cushion(g, turn - 2, q * 1.05, q * lerp(0.42, 0.56, draw())),
      ...(weight > 0 ? [cushion(g, turn + 0.5, q * 1.45, q * 0.38)] : []),
    ];
  },
  cone: ({ draw }, { q }) =>
    coneOf(q * 0.3, q * lerp(2, 2.7, draw()), q * 0.78),
  tiers: (_, { q }) => [
    ball(0, q * 0.48, 0, q, q * 0.52),
    ball(0, q * 1.22, 0, q * 0.74, q * 0.42),
    ball(0, q * 1.86, 0, q * 0.52, q * 0.36),
    ball(0, q * 2.4, 0, q * 0.3, q * 0.32),
  ],
  spiral: (_, { q }) => [
    ...coneOf(q * 0.2, q * 2.7, q * 0.5),
    ...Array.from({ length: 30 }, (__, i) => {
      const t = i / 29;
      const a = t * 15;
      return ball(
        Math.cos(a) * q * 0.5 * (1 - t * 0.9),
        q * lerp(0.2, 2.75, t),
        Math.sin(a) * q * 0.5 * (1 - t * 0.9),
        q * lerp(0.46, 0.12, t),
        q * lerp(0.2, 0.13, t),
      );
    }),
  ],
  arch: (_, { q }) => [
    ...Array.from({ length: 15 }, (__, i) => {
      const a = (i / 14) * Math.PI;
      return ball(
        Math.cos(a) * q * 1.05,
        q * 0.4 + Math.sin(a) * q * 1.75,
        0,
        q * 0.36,
        q * 0.34,
        q * 0.62,
      );
    }),
    ball(q * 1.05, q * 0.2, 0, q * 0.46, q * 0.35, q * 0.72),
    ball(-q * 1.05, q * 0.2, 0, q * 0.46, q * 0.35, q * 0.72),
    ball(0, q * 2.6, 0, q * 0.24),
  ],
  /** A bird on a drum: a full breast, a neck and head with a beak, and a tail that rises behind. */
  bird: (_, { q, face, long, proud }) =>
    [
      ball(0, q * 0.42, 0, q * 0.86, q * 0.55, q * 0.8),
      ball(0, q * 0.95, 0, q * 0.42, q * 0.3, q * 0.4),
      ball(0, q * 1.45, 0, q * 0.7, q * 0.42, q * 0.42),
      ball(-q * 0.42, q * 1.74, 0, q * 0.27, q * 0.42, q * 0.24),
      ball(-q * 0.54, q * 2.2, 0, q * 0.22, q * 0.21, q * 0.2),
      ball(-q * 0.8, q * 2.17, 0, q * 0.17, q * 0.075, q * 0.085),
      ball(q * 0.62, q * 1.66, 0, q * 0.32, q * 0.2, q * 0.24),
      ball(q * 0.9, q * 1.95, 0, q * 0.25, q * 0.26, q * 0.17),
      ball(q * 1.08, q * 2.28, 0, q * 0.17, q * 0.28, q * 0.12),
    ].map(({ c: [x, y, z], r: [rx, ry, rz] }, i): Bough => {
      const isHeld = i > 2;
      return {
        c: [
          x * face * long,
          y + (isHeld ? q * proud * (Math.abs(x) / q) : 0),
          z,
        ],
        r: [rx, ry * (isHeld ? 1 + 0.4 * proud : 1), rz],
      };
    }),
};

/** What has died back. Dying starts from the top/ends, leaving bare limbs without stranding an isolated dead tier over an empty gap. */
function diedBack(g: Growing, all: readonly Bough[]): readonly Bough[] {
  const { care, weight } = g;
  const { length } = all;
  const share = lerp(0.05, 0.5, care.dry);
  const dead = care.dry < 0.15 ? 0 : Math.round(length * share);
  const cutoff = Math.max(1, length - dead);
  const keepDead = Math.min(length, cutoff + Math.max(1, Math.floor(dead / 3)));
  return all.flatMap((bough, i): readonly Bough[] => {
    if (i < cutoff) return [bough];
    if (i % Math.ceil(length / 8) === 0 || length < 8) {
      bareLimb(g, bough, 5 + weight, 0.8);
    }
    return i < keepDead ? [{ ...bough, dead: 0.9 }] : [];
  });
}

/** The trunk, or both forks of one that has split. It is drawn only where it shows, between one mass of leaves and the next. */
function trunk(
  { planter }: Growing,
  boughs: readonly Bough[],
  q: number,
  crown: number,
  split: number,
): void {
  const living = boughs.filter(({ dead }) => dead === undefined);
  const thick = q * 0.06 + 0.01;
  for (const e of split > 0 ? [-1, 1] : [0]) {
    const line = Array.from({ length: 25 }, (_, i): Vec3 => {
      const t = i / 24;
      return [e * split * crown * t ** 1.4, crown * t - 0.05, 0];
    });
    const lay = (bare: readonly Vec3[]): void => {
      if (bare.length < 2) return;
      const [low, high] = [bare[0] as Vec3, bare.at(-1) as Vec3];
      const from = thick * (1 - 0.7 * clamp(low[1] / crown));
      const to = thick * (1 - 0.8 * clamp(high[1] / crown));
      const look = { sides: 6, uneven: 0.2, seed: 5 + e };
      planter.paint.wood.add(
        tubeOf(bare, (t) => lerp(from, to, t), look),
        R.bark,
        -0.2,
      );
    };
    let bare: Vec3[] = [];
    for (const p of line) {
      if (living.some((bough) => outOf(bough, p) < 0.72)) {
        lay(bare);
        bare = [];
      } else bare.push(p);
    }
    lay(bare);
  }
}

/** The branches connecting offset boughs back into the trunk or its split forks. */
function branches(
  { planter, draw, weight }: Growing,
  boughs: readonly Bough[],
  h: number,
  crown: number,
  split: number,
): void {
  for (const { c, r } of boughs) {
    if (Math.hypot(c[0], c[2]) <= 0.06) continue;
    const side = Math.sign(c[0]) || 1;
    const y = clamp(c[1] - 0.5 * r[1] - 0.12 * h, 0, crown);
    const t = clamp(y / Math.max(0.1, crown));
    const x = split > 0 ? side * split * crown * t ** 1.4 : 0;
    const way: Vec3 = [c[0] - x, c[1] - y, c[2]];
    const how = { sag: 0, steps: 3, crook: 0.12 };
    const line = arch([x, y, 0], way, Math.hypot(...way), draw, how);
    stalk(planter.paint.bags.leaves, line, {
      wide: 0.009 + 0.003 * weight,
      row: R.bark,
      tone: -0.2,
      flex: 0,
    });
  }
}

/** New shoots stand off the clipped face. */
function unclipped(g: Growing, boughs: readonly Bough[]): void {
  const { planter, draw, weight, care } = g;
  const { leaves } = planter.paint.bags;
  const grown = grownBy(g);
  for (let i = 0; i < 40 * (0.4 + weight) * care.shaggy; i++) {
    const own = oneOf(boughs, draw);
    const { c, r } = own;
    const a = draw() * ROUND;
    const y = lerp(0.1, 1, draw());
    const s = Math.sqrt(1 - y * y);
    const d: Vec3 = [Math.cos(a) * s, y, Math.sin(a) * s];
    const p: Vec3 = [
      c[0] + d[0] * r[0] * 0.86,
      c[1] + d[1] * r[1] * 0.86,
      c[2] + d[2] * r[2] * 0.86,
    ];
    const isHidden = boughs.some((o) => o !== own && outOf(o, p) < 1);
    if (own.dead !== undefined || isHidden) continue;
    const up = normalized([d[0] * 0.6, d[1] + 0.8, d[2] * 0.6]);
    const long = lerp(0.07, 0.24, draw()) * (0.5 + care.shaggy) * grown;
    stalk(leaves, [p, along(p, up, long)], {
      wide: 0.004 * grown,
      row: R.moss,
      tone: -0.08,
    });
    for (let j = 0; j < 4; j++) {
      leaf(leaves, {
        p: along(p, up, (long * (j + 0.6)) / 4),
        dir: add(up, anyWay(draw)),
        long: 0.05 * grown,
        wide: 0.022 * grown,
        row: draw() < 0.5 ? R.moss : R.leaf,
        tone: 0.02 * j + wobble(draw, 0.05),
      });
    }
  }
}

/** The shape itself, and the cushions it began among, on one side of its feet. */
function clipped(
  g: Growing,
  style: Style,
  cut: Cut,
): { readonly shape: readonly Bough[]; readonly feet: readonly Bough[] } {
  const { draw, weight } = g;
  const { q, turn } = cut;
  const shape = SHAPES[style](g, cut);
  const count =
    style === "cushions" || style === "arch" ? 0 : Math.floor(2 + weight / 2);
  const feet = Array.from({ length: count }, (_, i) => {
    const a = (i % 2 === 0 ? 1 : -1) * lerp(0.5, 0.75, draw()) * i;
    const o = q * lerp(0.85, 1.05, draw());
    return cushion(g, turn + a, o, q * lerp(0.62, 0.36, i / 3));
  });
  return { shape, feet };
}

/** Leans the two halves of a shape away from each other while keeping bird head/neck/beak and tail assemblies cohesive. */
const parted = (
  all: readonly Bough[],
  split: number,
  style: Style,
): readonly Bough[] =>
  all.map((bough, i): Bough => {
    const [x, y, z] = bough.c;
    let side = i % 2 === 0 ? -1 : 1;
    if (style === "bird" && Math.abs(x) > 0.05) {
      side = x < 0 ? -1 : 1;
    } else if (style === "spiral" && Math.abs(x) > 0.05) {
      side = x < 0 ? -1 : 1;
    }
    return { ...bough, c: [x + side * split * y, y * (1 - 0.35 * split), z] };
  });

/** Low flowers that run round the clipped green, so it never stands alone on the lawn. */
function edging(g: Growing, base: readonly Bough[], turn: number): void {
  const { planter, draw, weight, care, temper } = g;
  const reach = rimOf(base, { least: 0.08 });
  const [row, near] = oneOf(HUES[temper], draw);
  for (let i = 0; i < 2 + weight; i++) {
    const a = turn + i * 0.8 + wobble(draw, 0.6);
    const o = reach(a) + 0.08;
    mat(planter, draw, {
      x: Math.cos(a) * o,
      z: Math.sin(a) * o,
      w: lerp(0.22, 0.4, draw()) * grownBy(g),
      row,
      near,
      high: 0.12,
      flowers: 1.3 * care.bloom,
      n: 60 + 15 * weight,
      eye: row === R.daisy ? R.sun : undefined,
    });
  }
}

/** What of it stands on the ground. A shape that comes to a point has low growth round its foot. */
function baseOf(
  { planter, draw, n }: Growing,
  boughs: readonly Bough[],
  style: Style,
  q: number,
): readonly Bough[] {
  const low = boughs.filter((bough) => footOf(bough) < 0.15);
  if (style !== "cone" && style !== "spiral") return low;
  heap(planter, draw, [ball(0, 0.02, 0, q * 0.62, q * 0.3)], {
    n: n * 0.06,
    tone: -0.04,
    rows: { mid: R.ivy },
  });
  return [...low, ball(0, 0, 0, q * 0.72, q * 0.25)];
}

export function topiary(g: Growing): Grown {
  const { planter, draw, w, n, weight, care } = g;
  const style = oneOf(STYLES[weight] as readonly Style[], draw);
  const isLow = style === "cushions" || style === "arch";
  const q = w * (style === "cushions" ? 0.6 : 0.56);
  const cut: Cut = {
    q,
    face: draw() < 0.5 ? 1 : -1,
    long: lerp(0.88, 1.18, draw()),
    proud: lerp(-0.15, 0.4, draw()),
    turn: draw() * ROUND,
  };
  const { shape, feet } = clipped(g, style, cut);
  const h = Math.max(...shape.map(topOf));
  const split = isLow || care.lean < 0.5 ? 0 : 0.24 * care.lean * care.lean;
  const all = [...shape, ...feet];
  const boughs = diedBack(g, split > 0 ? parted(all, split, style) : all);
  heap(planter, draw, boughs, {
    n: n * 0.86,
    care: { ...care, leaf: lerp(0.62, 1, care.leaf) },
    rows: { deep: R.ivy, mid: R.ivy, lit: R.leaf },
    contrast: 0.66,
    tone: 0.025,
    under: 0.17,
    fine: 0.85,
    mottle: 0.1,
    depth: 0.45,
    rough: 0.2 + 0.7 * care.shaggy,
  });
  const onTrunk = boughs.filter(
    ({ c, r }) => Math.abs(Math.abs(c[0]) - split * c[1]) < r[0] * 0.85,
  );
  const crown = Math.max(0.1, ...onTrunk.map(({ c }) => c[1]));
  if (!isLow) trunk(g, boughs, q, crown, split);
  if (split > 0 || style === "spiral") branches(g, boughs, h, crown, split);
  unclipped(g, boughs);
  const base = baseOf(g, boughs, style, q);
  edging(g, base, cut.turn);
  const { radius } = finished(g, base, h, { foot: { tall: 0.09 } });
  return { radius, height: h };
}
