// A great trunk lying where it fell, sunk in the grass and green along its back:
// blown over with its roots in the air, or snapped off and resting on its stump.

import {
  TAU,
  type Vec3,
  add,
  along,
  clamp,
  dot,
  drawsFrom,
  lerp,
  scale,
  smooth,
  sub,
} from "@gaia/numbers";
import { type Draw, UP, gapOf } from "../beds/chance.ts";
import { limbOf } from "../limb.ts";
import { type Line, curve, fork, pointOn } from "../lines.ts";
import type { Block } from "../form.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { Paint } from "../paint/paint.ts";
import { pour } from "../paint/pour.ts";
import { Planter } from "../shrub/sow.ts";
import { BARK, type Bark, bark } from "./bark.ts";
import { type Ask, bole, footFern } from "./bole.ts";
import { bramble } from "./bramble.ts";
import { foliage } from "./crown.ts";
import { crook, dead, kneesOf } from "./dead.ts";
import { atHeight, raised, timber, wrapped } from "./growth.ts";
import type { Leafing, Lobe } from "./leafing.ts";
import { mossy } from "./moss.ts";
import { NATURES, type Species } from "./natures.ts";
import { rootPlate, spoke } from "./rootplate.ts";
import { brackets, shoots } from "./snag.ts";
import { strand } from "./twigs.ts";
import { weathered } from "./weather.ts";
import { young } from "./young.ts";

/** How a sort of tree lies. */
interface Form {
  /** How long its trunk is against its height. */
  readonly long?: number;
  /** How many limbs hold, and how far they stand up. */
  readonly limbs?: number;
  readonly flat?: number;
  /** How many stubs are left, and how many shoots come up. */
  readonly stubs?: number;
  readonly shoots?: number;
}
const FORMS: Partial<Record<Species, Form>> = {
  pine: { long: 0.7, limbs: 2, flat: 0.6, stubs: 9 },
  fir: { long: 0.72, limbs: 1, flat: 0.5, stubs: 16 },
  poplar: { long: 0.66, limbs: 2, stubs: 7 },
  birch: { long: 0.66, limbs: 3 },
  cedar: { long: 0.6, limbs: 5, flat: 0.12, stubs: 4 },
  willow: { limbs: 2, shoots: 7 },
  beech: { long: 0.6, limbs: 3 },
  lime: { long: 0.6, shoots: 3 },
  elder: { long: 0.62, limbs: 3 },
  thorn: { long: 0.8, limbs: 5 },
  blossom: { long: 0.62, limbs: 4 },
};

interface Fallen {
  readonly species: Species;
  readonly girth: number;
  readonly bark: Bark;
  readonly leaf: Leafing;
  /** Whether its roots still feed it, so that it has sprouted all along its back. */
  readonly isAlive: boolean;
}

/** A piece of a trunk, between two shares of its length. */
interface Piece {
  readonly from: number;
  readonly to: number;
  readonly line: Line;
}

/** A log while it is painted. */
interface Log extends Fallen {
  readonly ask: Ask;
  readonly draw: Draw;
  readonly form: Form;
  readonly long: number;
  /** Half the thickness of its foot. */
  readonly g: number;
  /** The way it lies, as an angle and as a way, and the way across it. */
  readonly a: number;
  readonly way: Vec3;
  readonly side: Vec3;
  /** How large it is against a grown tree. */
  readonly size: number;
  /** Whether it broke off, and how high its stump is. */
  readonly isSnapped: boolean;
  readonly stump: number;
  readonly start: Vec3;
  /** Lumps along it. */
  readonly knots: readonly Knot[];
  readonly girthOf: (t: number) => number;
  readonly pieces: readonly Piece[];
}
interface Knot {
  readonly t: number;
  readonly h: number;
  readonly k: number;
}

/** The piece on which a share of the whole length lies, and how far along that. */
function pieceAt(
  { pieces }: Log,
  t: number,
): { readonly line: Line; readonly u: number } {
  const last = pieces.at(-1) as Piece;
  const piece = pieces.find(({ to }) => t <= to) ?? last;
  const { from, to, line } = piece;
  return { line, u: (t - from) / (to - from) };
}
function spot(log: Log, t: number): Vec3 {
  const { line, u } = pieceAt(log, t);
  return pointOn(line, u);
}
/** A place on its back, `s` of half its width to one side. */
const backAt = (log: Log, t: number, s: number): Vec3 =>
  raised(
    along(spot(log, t), log.side, s * log.girthOf(t) * 0.5),
    log.girthOf(t) * 0.86,
  );

const eitherSide = (draw: Draw): 1 | -1 => (draw() < 0.5 ? -1 : 1);

/** Its lines, whole or in two. Its middle has sagged, or it broke across a hollow and its far end rolled a little aside. */
function piecesOf(
  draw: Draw,
  at: (t: number, off?: number) => Vec3,
  g: number,
  isParted: boolean,
): readonly Piece[] {
  const cut = 0.5 + 0.14 * draw();
  const slip = eitherSide(draw) * g * (0.5 + 0.5 * draw());
  if (!isParted) {
    const line = curve(
      [0, 0.25, 0.5, 0.75, 1].map((t) => at(t)),
      36,
    );
    return [{ from: 0, to: 1, line }];
  }
  const from = cut + 0.045;
  const near = curve(
    [0, 0.33, 0.66, 1].map((u) => at(u * cut)),
    22,
  );
  const far = curve(
    [0, 0.5, 1].map((u) =>
      raised(at(lerp(from, 1, u), slip * (1 + 1.4 * u)), -0.1 * g),
    ),
    16,
  );
  return [
    { from: 0, to: cut, line: near },
    { from, to: 1, line: far },
  ];
}

function logOf(ask: Ask, asked: Fallen): Log {
  const { H } = ask;
  const draw = ask.draw("fallen");
  const form = FORMS[asked.species] ?? {};
  const isSnapped = draw() < 0.4;
  const long = H * (form.long ?? 0.52) * (0.85 + 0.4 * draw());
  const g = Math.min(asked.girth * 1.12, 0.085 * H);
  const a = (draw() - 0.5) * 1.1 + (draw() < 0.5 ? Math.PI : 0);
  const way: Vec3 = [Math.cos(a), 0, Math.sin(a)];
  const side: Vec3 = [-way[2], 0, way[0]];
  const stump = g * (1.5 + 1.6 * draw());
  const isParted = !isSnapped && draw() < 0.45;
  const bend = (draw() - 0.5) * 0.22 * long;
  const start = scale(way, -long * 0.5);
  const knots = Array.from({ length: 5 }, () => ({
    t: draw(),
    h: draw() * TAU,
    k: 0.08 + 0.1 * draw(),
  }));
  const girthOf = (t: number): number => g * lerp(1, 0.7, t);
  const heightAt = (t: number): number => {
    if (isSnapped) {
      const fall = smooth(0, 0.86, t) ** 0.8;
      return lerp(stump + 0.5 * g, girthOf(1) * 0.62, fall);
    }
    const lies = girthOf(t) * (0.66 + 0.12 * Math.sin(t * 5 + bend));
    return lies - 0.1 * g * Math.sin(Math.PI * t);
  };
  const at = (t: number, off = 0): Vec3 => {
    const on = along(start, way, long * t);
    const bent = along(on, side, bend * Math.sin(Math.PI * t) + off);
    return atHeight(bent, heightAt(t));
  };
  return {
    ...asked,
    ask,
    draw,
    form,
    long,
    g,
    a,
    way,
    side,
    size: Math.sqrt(H / 9),
    isSnapped,
    stump,
    start,
    knots,
    girthOf,
    pieces: piecesOf(draw, at, g, isParted),
  };
}

/** The stump of one that snapped still stands, torn at the top, and the trunk leans on it by a hinge of pale wood. */
function stumpOf(log: Log): void {
  const { ask, draw, g, way, stump, start, size, bark: kind } = log;
  const foot = atHeight(along(start, way, -0.75 * g), 0);
  const post = curve(
    [foot, atHeight(foot, stump * 0.5), atHeight(foot, stump)],
    10,
  );
  const trunk = bole({ ...ask, H: Math.max(ask.H * 0.6, 3) }, draw, {
    line: post,
    thick: (t) => g * lerp(1.12, 0.92, t),
    roots: 1.3,
    kind,
    broken: 0.9,
    marks: ask.marks * 0.3,
  });
  const n = ask.leaves * 0.08;
  mossy(ask, trunk.limb, { n, seed: 31, size, girth: g, deep: 0.8 });
  const core = limbOf(
    [0.5, 0.12, 0.1].map((o) => atHeight(foot, stump - o * g)),
    (t) => g * (t < 0.9 ? 0.84 : 0.02),
    { sides: 20 },
  );
  timber(ask, core, R.soil, -0.24);
  for (let i = 0; i < 12; i++) {
    const b = draw() * TAU;
    const from = add(foot, [
      Math.cos(b) * g * 0.72,
      stump - 0.4 * g,
      Math.sin(b) * g * 0.72,
    ]);
    const tall = g * (0.6 + 1.1 * draw());
    const shard = limbOf(
      [
        from,
        raised(from, tall * 0.5),
        raised(along(from, way, 0.25 * g), tall),
      ],
      (t) => Math.min(0.11, g * 0.22) * (1 - t) ** 0.8 + 0.003,
      { sides: 5 },
    );
    timber(ask, shard, i % 2 === 0 ? R.bark : R.bone, -0.08);
  }
}

/** A torn end: long broken staves round a dark hollow. */
function tear(
  { ask, draw, g, side }: Log,
  end: Vec3,
  w: number,
  out: Vec3,
): void {
  const core = limbOf(
    [0.02, -0.5, -0.9].map((o) => along(end, out, o * g)),
    (u) => w * lerp(0.84, 0.3, u),
    { sides: 18 },
  );
  timber(ask, core, R.bark, -0.28);
  for (let j = 0; j < 40; j++) {
    const b = (j / 40) * TAU + 0.4 * draw();
    const d = spoke(side, b);
    const from = along(along(end, d, w * 0.84), out, -0.7 * w);
    const tall = w * (0.72 + 1.5 * draw() ** 3);
    if (from[1] <= -0.1) continue;
    const tip = along(along(from, out, tall), d, -0.1 * w);
    const stave = limbOf(
      [from, along(from, out, tall * 0.6), tip],
      (u, h) =>
        w *
          (0.07 + 0.05 * ((j * 0.618) % 1)) *
          (1 - u) ** 0.8 *
          (0.3 + 0.7 * Math.abs(Math.cos(h - b))) +
        0.002,
      { sides: 6 },
    );
    timber(ask, stave, R.bark, -0.09 - 0.07 * ((j * 0.382) % 1));
  }
}

/** One piece of the trunk, with its bark, its torn ends and the moss along its back. */
function pieceOf(log: Log, { from, to, line }: Piece, i: number): void {
  const { ask, long, g, way, size, isSnapped, knots, girthOf } = log;
  const { bark: kind } = log;
  const { paint } = ask.planter;
  // The foot of one that was blown over is still in the earth of its roots.
  const isRooted = i === 0 && !isSnapped;
  const thick = (u: number, h: number): number => {
    const t = lerp(from, to, u);
    const lumps = knots.reduce((sum, knot) => {
      const round = wrapped(h - knot.h) / 0.5;
      const on = ((t - knot.t) * long) / (0.7 * g);
      return sum + knot.k * Math.exp(-(on ** 2) - round ** 2);
    }, 0);
    return (
      girthOf(t) *
      (1 +
        (isRooted ? 0.16 * Math.exp(-t * 14) : 0) +
        0.05 * Math.cos(h * 3 + t * 6) +
        0.035 * Math.cos(h * 5 - t * 9) +
        lumps)
    );
  };
  const settle = (p: Vec3, u: number, h: number): Vec3 => {
    if (u > 0.93) {
      const torn = 0.35 * Math.sin(h * 3 + 1) + 0.25 * Math.sin(h * 7);
      return along(p, way, g * torn * smooth(0.93, 1, u));
    }
    if (isRooted || u >= 0.07) return p;
    const torn = 0.3 * Math.sin(h * 4) + 0.2 * Math.sin(h * 9);
    return along(p, way, g * torn * smooth(0.07, 0, u));
  };
  const body = limbOf(line, thick, {
    sides: [12, 18, 28, 36, 46][ask.weight] as number,
    settle,
  });
  const { row } = BARK[kind];
  const tone = BARK[kind].tone + (kind === "birch" ? 0 : -0.03);
  timber(ask, body, row, tone);
  const start = line[0] as Vec3;
  const end = line.at(-1) as Vec3;
  // No stroke may reach past the wood into the earth of its roots.
  const skip = isRooted
    ? (p: Vec3): boolean => dot(sub(p, start), way) < 0.18 * size + 0.1 * g
    : undefined;
  const share = to - from;
  bark(paint, body, {
    kind,
    n: ask.marks * 1.1 * share,
    seed: 5 + i,
    axis: way,
    grain: line,
    size,
    skip,
  });
  weathered(paint, body, {
    line,
    n: ask.leaves * 0.16 * share,
    seed: 70 + i,
    row,
    tone,
    size,
    rags: 0.35,
    lichen: 1,
    skip,
  });
  tear(log, pointOn(line, 1), girthOf(to), way);
  if (!isRooted) tear(log, start, girthOf(from), scale(way, -1));
  mossy(ask, body, {
    n: ask.leaves * 0.42 * share,
    seed: 9 + i,
    size,
    girth: g,
    deep: 0.75,
    isLying: true,
    within: (p) =>
      gapOf(p, end) > g * 0.9 && (isRooted || gapOf(p, start) > g * 0.9),
  });
}

/** One broken limb, as long as it was and how much of it still reaches out. */
interface Limb {
  readonly t: number;
  readonly arm: Line;
  readonly thick: number;
  readonly isWhole: boolean;
  /** How long it was. */
  readonly long: number;
}

function limbAt(log: Log, i: number, many: number, first: number): Limb {
  const { draw, form, long, way, side, girthOf } = log;
  const on = 0.28 + first + (0.62 * (i + draw() * 0.7)) / many;
  const t = clamp(on, 0.2, 0.96);
  const s = draw() < 0.5 ? 1 : -1;
  const isWhole = i === 0 || draw() < 0.55;
  const l = long * (isWhole ? 0.2 + 0.16 * draw() : 0.07 + 0.08 * draw());
  const up = form.flat ?? 0.35 + 0.65 * draw();
  const { line, u } = pieceAt(log, t);
  const out = along(pointOn(line, u), side, s * l * (1.05 - 0.5 * up));
  const end = raised(
    along(out, way, l * (0.2 + 0.5 * draw())),
    l * (0.15 + up),
  );
  const how = { lift: 0.08, sway: 0.12, steps: 11 };
  const arm = fork(draw, line, u, end, how);
  const thick = girthOf(t) * (isWhole ? 0.3 : 0.24) * (0.8 + 0.4 * draw());
  return { t, arm, thick, isWhole, long: l };
}

/** A bough of a cherry that has not noticed yet: it still blooms. */
function blooming(
  log: Log,
  { t, arm, thick: w, long: l }: Limb,
  nodes: Vec3[],
): Lobe[] {
  const { ask, draw, girthOf, bark: kind } = log;
  const { row, tone } = BARK[kind];
  const { line, u: at } = pieceAt(log, t);
  const limb = limbOf(
    arm,
    (v) => w * (1 - 0.84 * v) * (1 + 0.5 * Math.exp(-v * 12)),
    { sides: 9, free: true, joins: { line, at, radius: girthOf(t) } },
  );
  timber(ask, limb, row, tone);
  nodes.push(...arm.slice(3));
  return Array.from({ length: 11 }, (_, k): Lobe => {
    const from = 0.4 + 0.055 * k;
    const c = add(pointOn(arm, from), [
      (draw() - 0.5) * 0.5 * l,
      0.34 * l * (draw() - 0.25),
      (draw() - 0.5) * 0.5 * l,
    ]);
    const q = l * (0.055 + 0.05 * draw());
    const how = { lift: 0.1, sway: 0.1, steps: 7 };
    const twigLine = fork(draw, arm, from - 0.1, c, how);
    const twig = limbOf(
      twigLine,
      (u) => Math.max(0.006, w * 0.22 * (1 - 0.8 * u)),
      { sides: 5, free: true },
    );
    timber(ask, twig, row, tone - 0.1);
    nodes.push(...twigLine.slice(1));
    return { c, r: [q, q * 0.7, q], m: arm.at(-1) as Vec3, full: 0.9 };
  });
}

/** Dead limb `i` of so many. */
function brokenLimb(log: Log, limb: Limb, i: number, many: number): void {
  const { ask, draw, girthOf, bark: kind } = log;
  const { t, arm, thick: w, isWhole } = limb;
  const { row, tone } = BARK[i % 2 === 0 ? kind : "silver"];
  const { line, u: at } = pieceAt(log, t);
  dead(ask, draw, {
    line: crook(arm, kneesOf(draw, arm), 30),
    thick: (v) => w * (1 - 0.6 * v) * (1 + 0.5 * Math.exp(-v * 12)),
    row,
    tone: tone - 0.03,
    H: ask.H,
    marks: (ask.leaves * 0.1) / many,
    seed: 40 + i,
    joins: { line, at, radius: girthOf(t) },
    cut: isWhole ? 0.86 + 0.14 * draw() : 0.7,
    arms: isWhole ? 2 + Math.trunc(draw() * 2) : 0,
    depth: isWhole && ask.weight > 1 ? 1 : 0,
    rags: 0.6,
    isMossy: true,
  });
}

/** Broken limbs, some still reaching up. */
function limbsOf(log: Log): void {
  const { ask, draw, form, species } = log;
  const many = (form.limbs ?? 3) + (ask.weight > 2 ? 1 : 0);
  const first = draw() * 0.3;
  const nodes: Vec3[] = [];
  let blooms: readonly Lobe[] = [];
  for (let i = 0; i < many; i++) {
    const limb = limbAt(log, i, many, first);
    const isCherry = species === "blossom" && limb.isWhole;
    if (isCherry && blooms.length === 0) blooms = blooming(log, limb, nodes);
    else brokenLimb(log, limb, i, many);
  }
  const { row, tone } = BARK[log.bark];
  foliage(ask, {
    lobes: blooms,
    n: ask.leaves * 0.1,
    seed: 77,
    leaf: NATURES.blossom.leaf,
    size: ask.H / 9,
    twigs: {
      nodes,
      draw: (line) =>
        strand(ask, "canopy", line, {
          half: (t) => lerp(0.008, 0.003, t),
          row,
          tone: tone - 0.14,
          stem: 0,
        }),
    },
  });
}

/** Stubs all round a trunk that had many small boughs. */
function stubsOf(log: Log): void {
  const { ask, draw, form, way, side, girthOf } = log;
  const many = form.stubs ?? 0;
  for (let i = 0; i < many; i++) {
    const t = 0.25 + (0.72 * (i + draw())) / many;
    const { line, u: at } = pieceAt(log, t);
    const b = (draw() - 0.5) * 2.6;
    const d = spoke(side, b);
    const w = girthOf(t);
    const l = w * (0.7 + 1.4 * draw());
    const from = along(pointOn(line, at), d, w * 0.7);
    const arm = curve(
      [
        from,
        along(along(from, d, l * 0.6), way, 0.12 * l),
        along(along(from, d, l), way, 0.3 * l),
      ],
      6,
    );
    const isBare = i % 3 === 0;
    dead(ask, draw, {
      line: crook(arm, kneesOf(draw, arm), 12),
      thick: (u) =>
        Math.max(0.012, w * 0.12) *
        (1 - 0.35 * u) *
        (1 + 0.5 * Math.exp(-u * 8)),
      row: isBare ? R.bone : R.bark,
      tone: isBare ? -0.15 : -0.09,
      H: ask.H,
      marks: 30 + 14 * ask.weight,
      seed: 700 + i,
      joins: { line, at, radius: w },
      cut: 0.3 + 0.65 * draw() ** 1.5,
      rags: 0.6,
    });
  }
}

/** It lies in the grass, not on it: blades and ferns stand up along both flanks. */
function flanked(log: Log): void {
  const { ask, draw, side, girthOf } = log;
  const { weight, planter } = ask;
  const { grass } = planter.paint.bags;
  for (let i = 0; i < 90 + 110 * weight; i++) {
    const t = draw();
    const s = eitherSide(draw);
    const off = s * girthOf(t) * (0.78 + 0.5 * draw() ** 2);
    const p = along(spot(log, t), side, off);
    const above = p[1] - girthOf(t);
    const h =
      (0.05 + 0.08 * draw() ** 1.5) *
      (0.8 + 0.3 * weight) *
      (above > 0.3 ? 0.4 : 1);
    if (above > 0.45) continue;
    grass.add({
      p: atHeight(p, h * 0.42),
      n: UP,
      dir: [0, 0, 0],
      w: h * (0.8 + 0.5 * draw()) * eitherSide(draw),
      h,
      mark: MARK.tuft,
      row: R.lawn,
      tone: -0.09 + 0.04 * (draw() - 0.5),
      face: 1,
      seed: draw(),
      flex: 0.12 * h,
    });
  }
  const many = 4 + weight * 3;
  let here = draw();
  for (let i = 0; i < many; i++) {
    const on = i % 3 === 0 ? 0.35 * i * draw() : 0.09 * draw();
    const t = (here + on) % 1;
    const s = eitherSide(draw);
    // Ferns stand in threes.
    if (i % 3 === 0) here = draw();
    const off = s * girthOf(t) * (1 + 0.3 * draw());
    footFern(planter, draw, {
      p: atHeight(along(spot(log, t), side, off), -0.03),
      size: (0.24 + 0.08 * weight) * (0.7 + 0.7 * draw()),
    });
  }
  if (weight <= 1) return;
  for (let i = 0; i < weight; i++) {
    const p = backAt(log, 0.1 + 0.7 * draw(), draw() - 0.5);
    footFern(planter, draw, { p, size: 0.14 + 0.03 * weight });
  }
}

/** Bramble has the side where the broken limbs lie. */
function brambled(log: Log): void {
  const { ask, draw, side, girthOf } = log;
  const { weight } = ask;
  if (weight === 0) return;
  const s = eitherSide(draw);
  for (let i = 0; i < 1 + weight; i++) {
    const t = 0.35 + (0.55 * (i + draw())) / (1 + weight);
    const off = s * girthOf(t) * (1.05 + 0.5 * draw());
    bramble(ask, draw, {
      at: atHeight(along(spot(log, t), side, off), -0.03),
      size: (0.5 + 0.16 * weight) * (0.8 + 0.4 * draw()),
      n: 260 + 90 * weight,
    });
  }
}

/** A whole young tree of its own at a place: a whip in the leaves of its parent. */
function sapling(log: Log, at: Vec3, tall: number, n: number): void {
  const { ask, draw, species, leaf, bark: kind } = log;
  const { paint } = ask.planter;
  const own = new Paint(ask.parts);
  const small: Ask = {
    ...ask,
    planter: new Planter(own),
    stem: 0,
    draw: () => drawsFrom(Math.trunc(draw() * 1e6)),
    weight: tall > 1.9 ? 1 : 0,
    H: tall,
    W: tall * 0.3,
    sink: 0.1,
    leaves: n * 0.95,
    marks: n * 0.05,
  };
  young(small, {
    species,
    stance: "spreading",
    leaf: { ...leaf, tone: leaf.tone + 0.02 },
    bark: kind,
    fate: { lost: 0, full: 0.95, torn: 0, turning: 0 },
  });
  pour(paint, own, at);
}

/** New trees come up where the light came in when it fell: along its back, or from the earth beside it. Gives back how high they are. */
function renewed(log: Log): number {
  const { ask, draw, form, g, side, isAlive } = log;
  const { weight, leaves } = ask;
  const heart = 0.12 + 0.72 * draw();
  const tall = 0.8 + 0.5 * weight;
  const isBeside = draw() < 0.35;
  const shot = Math.max(form.shoots ?? 0, isAlive ? 6 : 0);
  const many = 1 + Math.trunc(draw() * (weight + 0.4));
  for (let i = 0; i < many; i++) {
    const isFirst = i === 0;
    const off = isFirst ? 0 : (draw() - 0.5) * 0.6;
    const t = clamp(heart + off, 0.08, 0.9);
    const s = eitherSide(draw);
    const from =
      isBeside && isFirst
        ? atHeight(along(spot(log, t), side, s * g * 1.7), -0.03)
        : raised(backAt(log, t, draw() - 0.5), -0.05);
    const high = tall * (isFirst ? 0.85 + 0.5 * draw() : 0.35 + 0.4 * draw());
    sapling(log, from, high, leaves * (isFirst ? 0.13 : 0.05));
  }
  if (shot > 0) sprouted(log, shot + weight, tall);
  return tall;
}

/** Shoots all along its back. */
function sprouted(log: Log, roots: number, tall: number): void {
  const { ask, draw, isAlive, leaf } = log;
  shoots(ask, draw, {
    at: Array.from({ length: roots }, (_, i) => {
      const t = 0.12 + (0.8 * (i + 0.6 * draw())) / roots;
      return raised(backAt(log, t, 0.4 * (draw() - 0.5)), -0.04);
    }),
    tall: tall * (isAlive ? 1 : 0.8),
    n: ask.leaves * (isAlive ? 0.4 : 0.22),
    leaf: { ...leaf, tone: leaf.tone + 0.02 },
  });
}

export function fallen(
  ask: Ask,
  asked: Fallen,
): {
  readonly solid: Block;
  readonly radius: number;
  readonly height: number;
} {
  const log = logOf(ask, asked);
  const { draw, long, g, way, side, stump, isSnapped, girthOf } = log;
  const { weight } = ask;
  if (isSnapped) stumpOf(log);
  for (const [i, piece] of log.pieces.entries()) pieceOf(log, piece, i);
  if (!isSnapped) {
    const base = log.pieces[0]?.line[0] as Vec3;
    rootPlate(ask, draw, { base, way, side, girth: g, weight });
  }
  limbsOf(log);
  stubsOf(log);
  flanked(log);
  brackets(ask, draw, {
    line: (log.pieces[0] as Piece).line,
    thick: girthOf,
    n: 2 + weight * 2,
    turn: Math.atan2(side[2], side[0]) + (draw() < 0.5 ? Math.PI : 0),
    from: 0.45,
    to: 0.9,
    isLying: true,
  });
  brambled(log);
  const tall = renewed(log);
  return {
    solid: {
      at: [0, g * 0.6, 0],
      half: [long * 0.5, g * 0.7, g * 0.9],
      turn: -log.a,
    },
    radius: long * 0.5 + g,
    height: Math.max(isSnapped ? stump + g : g * 3, g * 1.6 + tall),
  };
}
