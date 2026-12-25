// Twigs. Where a person walks up to a crown it carries single leaves on forked
// twigs, and everywhere else a thin twig is a few long strokes among the leaves.

import {
  type Vec3,
  add,
  along,
  clamp,
  cross,
  dot,
  lerp,
  mix,
  scale,
  sub,
} from "@gaia/numbers";
import { type Draw, UP, squareTo } from "../beds/chance.ts";
import { type Line, pointOn } from "../lines.ts";
import { SUN, SUNUP } from "../paint/light.ts";
import { MARK, type Mark } from "../paint/marks.ts";
import { TINT } from "../paint/paint.ts";
import { normalized } from "../paint/turns.ts";
import { type Taker, laid } from "../shrub/sow.ts";
import { FACES, VARIANTS, faced, laidAlong } from "./faces.ts";
import { type Growth, raised, sizeOf } from "./growth.ts";
import type { Leaves } from "./sprays.ts";

/** What stands along a twig. */
export type Bud = "leaf" | "needle" | "flower";

/** Marks of one twig. */
const TWIG = 32;
/** Half the length a twig is painted at, from a sapling's to a great tree's. Its leaves and wood keep nearly their own size at each, so a small one is not a large one shrunk. */
const SPANS = [0.12, 0.2, 0.34] as const;

function spanOf(wide: number): number {
  if (wide < 0.155) return SPANS[0];
  return wide < 0.26 ? SPANS[1] : SPANS[2];
}

/** What differs between leaves, slivers of needle and little flowers on a twig. */
interface Look {
  /** Half its size at a share `u` of a fork. */
  readonly size: (u: number, draw: Draw) => number;
  /** How far it leans along the fork, and across it. */
  readonly on: number;
  readonly across: number;
  /** How far from the fork its middle lies, and its half width and height, against its size. */
  readonly off: number;
  readonly w: number;
  readonly h: number;
  readonly mark: number;
  readonly tone: number;
}
const LOOKS: Readonly<Record<Bud, Look>> = {
  leaf: {
    size: (_, draw) => 0.036 + 0.017 * draw(),
    on: 0.62,
    across: 0.8,
    off: 0.85,
    w: 1,
    h: 1.7,
    mark: MARK.streak,
    tone: 0.02,
  },
  // Needles lie in slivers that lean forward, so each fork is a feather.
  needle: {
    size: (u) => 0.036 * (1.15 - 0.4 * u),
    on: 0.9,
    across: 0.62,
    off: 0.9,
    w: 1.15,
    h: 0.24,
    mark: MARK.streak,
    tone: -0.03,
  },
  flower: {
    size: () => 0.024,
    on: 0.62,
    across: 0.8,
    off: 0.85,
    w: 1,
    h: 0.95,
    mark: MARK.petal,
    tone: 0.02,
  },
};
const FORK_LEAVES = 5;

/** One long stroke of wood from a place to another. */
function stroke(
  draw: Draw,
  a: Vec3,
  b: Vec3,
  { h, tone }: { readonly h: number; readonly tone: number },
): Mark {
  const way = sub(b, a);
  return {
    p: mix(a, b, 0.5),
    n: [0, 0, 0],
    dir: normalized(way),
    w: sizeOf(way) * 0.82,
    h,
    mark: MARK.streak,
    row: TINT,
    tone,
    face: 0.85,
    seed: draw(),
    flex: 0.012,
  };
}

/** The frame of a twig as it is painted: the way it grows, its flat side, the way that faces out, and half its length. */
interface Rod {
  readonly way: Vec3;
  readonly flat: Vec3;
  readonly n: Vec3;
  readonly span: number;
  readonly stem: (t: number) => Vec3;
}

function rodOf(draw: Draw, d: Vec3, span: number): Rod {
  const n = normalized(raised(scale(d, 0.8), 0.35));
  const way = normalized([
    d[0] + (draw() - 0.5) * 0.7,
    d[1] * 0.6 - 0.04 + (draw() - 0.5) * 0.3,
    d[2] + (draw() - 0.5) * 0.7,
  ]);
  const flat = normalized(cross(way, n));
  const bow = (draw() - 0.5) * 0.25 * span;
  const stem = (t: number): Vec3 => {
    const on = scale(way, span * lerp(-0.8, 0.55, t));
    const out = along(on, flat, 4 * t * (1 - t) * bow);
    return raised(out, 4 * t * (1 - t) * 0.07 * span);
  };
  return { way, flat, n, span, stem };
}

interface Fork {
  readonly rod: (u: number) => Vec3;
  readonly out: Vec3;
  readonly across: Vec3;
}

/** The fork at the end of a twig goes on the way the twig went. */
function endOf(draw: Draw, { way, n, span, stem }: Rod): Fork {
  return forkAt(draw, stem(0.6), way, span * 0.57, n);
}

function sideFork(
  draw: Draw,
  { way, flat, n, span, stem }: Rod,
  k: number,
): Fork {
  const t = 0.24 + 0.68 * ((k + 0.5 * draw()) / 4);
  const hand = k % 2 === 0 ? -1 : 1;
  const long = span * ((0.66 - 0.36 * t) * (0.8 + 0.4 * draw()));
  const on = along(scale(way, 0.62), flat, 0.8 * hand);
  const out = normalized(along(on, n, 0.3 * (draw() - 0.5)));
  return forkAt(draw, stem(t), out, long, n);
}

function forkAt(
  draw: Draw,
  from: Vec3,
  out: Vec3,
  long: number,
  n: Vec3,
): Fork {
  const across = normalized(cross(out, n));
  const bend = (draw() - 0.5) * 0.3 * long;
  const rod = (u: number): Vec3 => {
    const on = along(from, out, long * u);
    const bent = along(on, across, 4 * u * (1 - u) * bend);
    return raised(bent, -0.12 * long * u * u);
  };
  return { rod, out, across };
}

/** Leaf `j` of a fork. Each is held a little differently to the light, so a twig glitters in two or three close values and is never a stencil. */
function leafOn(
  draw: Draw,
  { rod, out, across }: Fork,
  n: Vec3,
  look: Look,
  j: number,
): Mark {
  const u = (j + 0.75) / FORK_LEAVES;
  const isLast = j === FORK_LEAVES - 1;
  const side = j % 2 === 0 ? -1 : 1;
  const size = look.size(u, draw) * (0.85 + 0.3 * draw());
  const on = scale(out, isLast ? 1 : look.on);
  const over = along(on, across, (isLast ? 0.1 : look.across) * side);
  const aim = normalized(along(over, n, 0.24 * (draw() - 0.4)));
  const held: Vec3 = [
    across[0] * side * 0.42 + (draw() - 0.5) * 0.5,
    0.2 + (draw() - 0.5) * 0.5,
    across[2] * side * 0.42 + (draw() - 0.5) * 0.5,
  ];
  const sunny = dot(normalized(add(n, held)), SUNUP) - dot(n, SUNUP);
  return {
    p: along(rod(u), aim, size * look.off),
    n: held,
    dir: aim,
    w: size * look.w,
    h: size * look.h,
    mark: look.mark,
    row: TINT,
    tone: look.tone + 0.055 * sunny + (draw() - 0.5) * 0.016,
    face: 0.35,
    seed: draw(),
    flex: 0.012,
  };
}

/** The marks of a twig. A smaller one has fewer forks, and each fork keeps the leaves at its tip longest. */
function twigMarks(
  draw: Draw,
  d: Vec3,
  span: number,
  look: Look,
): readonly Mark[] {
  const whole = rodOf(draw, d, span);
  const { stem, n } = whole;
  // This year's wood is green. Brown would turn to straw here, because the sun shines through whatever lies among the leaves.
  const wood = [0, 1, 2].map((i) =>
    stroke(draw, stem(i / 3), stem((i + 1) / 3), {
      h: 2.3 * 0.0068 * (1 - 0.233 * (i + 0.5)),
      tone: -0.27,
    }),
  );
  const forks = [0, 1, 2, 3, 4].map((k) => {
    const isEnd = k === 4;
    const fork = isEnd ? endOf(draw, whole) : sideFork(draw, whole, k);
    const { rod } = fork;
    const rodLook = { h: 2.3 * 0.0032, tone: -0.23 };
    const rods = isEnd ? [] : [stroke(draw, rod(0), rod(0.95), rodLook)];
    const leaves = Array.from({ length: FORK_LEAVES }, (_, j) =>
      leafOn(draw, fork, n, look, j),
    );
    return { rods, leaves };
  });
  const first = [forks.at(-1) as (typeof forks)[number], ...forks.slice(0, -1)];
  return [
    ...wood,
    ...first.flatMap(({ rods, leaves }) => [
      ...rods,
      ...leaves.slice(2).toReversed(),
    ]),
    ...first.flatMap(({ leaves }) => leaves.slice(0, 2)),
  ];
}

/** A twig as one sees it from two strides away: it tapers, forks by turns to either side, and carries single leaves of a true size. */
export function twig(
  { planter, stem }: Growth,
  draw: Draw,
  bud: Bud,
  { p, d, light, wide, count, row, tone }: Leaves,
): void {
  const { variant, turn } = faced(d, draw);
  const span = spanOf(wide);
  planter.paint.part(
    `twig ${bud} ${span}`,
    variant,
    (marks, own) => {
      const all = twigMarks(own, FACES[variant] as Vec3, span, LOOKS[bud]);
      for (const mark of laid(all)) marks.add(mark);
    },
    {
      bag: "leaves",
      p,
      turn,
      size: wide / span,
      mark: (wide / span) ** 0.45,
      full: Math.min(1, count / TWIG),
      row,
      tone,
      light,
      own: 0.5,
      stem,
    },
  );
}

const STRAND = 4;
/** How many ways a strand may bow, and be slim. */
const BOWS = 8;
const SLIMS = VARIANTS / BOWS;
const THIN = 0.002;
const STEP = 1.36;

interface Strand {
  /** Half its thickness a share `t` of the way along. */
  readonly half: (t: number) => number;
  readonly row: number;
  readonly tone: number;
  /** Makes it a hair lighter or darker than the next. */
  readonly seed?: number;
  /** How thick the twig is that it belongs to. Left out, as thick as the tree's twigs are. */
  readonly stem?: number;
}

/** A place on a strand as it is painted, one unit long. */
const bowed = (t: number, bow: number): Vec3 => [
  t,
  4 * t * (1 - t) * bow * 0.05,
  0,
];

/** A way square to `x`, the way a line from `from` bows, or up where it hardly does. */
function bowOf(
  middle: Vec3,
  x: Vec3,
  long: number,
): { readonly high: number; readonly y: Vec3 } {
  const side = squareTo(along(middle, x, -0.5 * long), x);
  const high = sizeOf(side) / long;
  const y = high > 0.01 ? side : along(UP, x, -x[1]);
  return { high, y: dot(y, y) < 1e-6 ? [1, 0, 0] : y };
}

/** A last thin twig in four long strokes, laid with the leaves. Its variant is how far it bows and how slim it is beside its length. */
export function strand(
  { planter, stem: usual }: Growth,
  bag: "canopy" | "leaves",
  line: Line,
  { half, row, tone, seed = 0.5, stem = usual }: Strand,
): void {
  const from = line[0] as Vec3;
  const chord = sub(line.at(-1) as Vec3, from);
  const long = sizeOf(chord);
  // A twig may begin where it ends, and then it has no direction to be drawn in.
  if (!(long > 1e-3)) return;
  const x = scale(chord, 1 / long);
  const { high, y } = bowOf(sub(pointOn(line, 0.5), from), x, long);
  const slim = Math.max(0.005, 2.3 * half(0.5)) / long;
  const bow = clamp(Math.round(high / 0.05), 0, BOWS - 1);
  const fine = clamp(
    Math.round(Math.log(slim / THIN) / Math.log(STEP)),
    0,
    SLIMS - 1,
  );
  planter.paint.part(
    "strand",
    bow * SLIMS + fine,
    (marks, own) => {
      for (let i = 0; i < STRAND; i++) {
        const [a, b] = [bowed(i / STRAND, bow), bowed((i + 1) / STRAND, bow)];
        const way = sub(b, a);
        const l = sizeOf(way);
        marks.add({
          p: mix(a, b, 0.5),
          n: [0, 0, 0],
          dir: scale(way, 1 / l),
          w: l * 0.82,
          h: THIN * STEP ** fine * lerp(1.5, 0.5, (i + 0.5) / STRAND),
          mark: MARK.streak,
          row: TINT,
          face: 0.85,
          seed: own(),
          flex: 0.012,
        });
      }
    },
    {
      bag,
      p: from,
      turn: laidAlong(x, normalized(y)),
      size: long,
      row,
      tone: tone + 0.03 * (seed - 0.5),
      light: normalized(squareTo(SUN, x)),
      own: 0,
      stem,
    },
  );
}

interface Thread {
  readonly half: (t: number) => number;
  readonly row: number;
  readonly tone: number;
  readonly seed: number;
  /** How many strokes it has. */
  readonly parts?: number;
  readonly stem?: number;
}

/** A thin twig in single strokes, for one that is like no other. */
export function thread(
  bag: Taker,
  line: Line,
  { half, row, tone, seed, parts = 3, stem = 0 }: Thread,
): void {
  for (let i = 0; i < parts; i++) {
    const a = pointOn(line, i / parts);
    const b = pointOn(line, (i + 1) / parts);
    const way = sub(b, a);
    const long = sizeOf(way);
    if (!(long > 1e-3)) continue;
    bag.add({
      p: mix(a, b, 0.5),
      n: normalized(along(SUN, way, -dot(SUN, way) / long ** 2)),
      dir: scale(way, 1 / long),
      w: long * 0.82,
      h: Math.max(0.005, 2.3 * half((i + 0.5) / parts)),
      mark: MARK.streak,
      row,
      tone,
      face: 0.85,
      seed: (seed + i * 0.37) % 1,
      flex: 0.012,
      stem,
    });
  }
}
