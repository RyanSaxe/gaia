// The bole of a tree: a trunk that spreads into roots below the grass and swells
// between them, with a dark hollow in some and torn wood at the top of others.

import {
  TAU,
  type Vec3,
  add,
  along,
  clamp,
  cross,
  dot,
  fbm,
  lerp,
  mix,
  scale,
  smooth,
} from "@gaia/numbers";
import type { Draw } from "../beds/chance.ts";
import type { Weight } from "../form.ts";
import { type Limb, limbOf } from "../limb.ts";
import { type Line, curve, longOf, pointOn, wayOn } from "../lines.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import type { Parts } from "../paint/paint.ts";
import { normalized } from "../paint/turns.ts";
import { fern } from "../shrub/frond.ts";
import { Surface } from "../surface.ts";
import { BARK, type Bark, bark, isRough } from "./bark.ts";
import type { Thick } from "./grow.ts";
import { type Growth, atHeight, raised, timber, wrapped } from "./growth.ts";
import { weathered } from "./weather.ts";

/** A tree as it is asked for. Lengths are in meters. */
export interface Ask extends Growth {
  /** The shared parts, for a tree that grows out of another. */
  readonly parts: Parts;
  /** Draws of its own for each part of the tree, by its name. */
  readonly draw: (name: string) => Draw;
  /** 0 a sapling to 4 a giant. */
  readonly weight: Weight;
  /** How high it is, how far it reaches and how deep it goes into the ground. */
  readonly H: number;
  readonly W: number;
  readonly sink: number;
  /** Marks to spend on its crown and on its bark. */
  readonly leaves: number;
  readonly marks: number;
}

/** An opening into a hollow trunk. */
export interface Door {
  /** How high its middle is, and the way it faces. */
  readonly at: number;
  readonly turn: number;
  /** Half its width and height. */
  readonly wide: number;
  readonly tall: number;
}

interface Bole {
  readonly line: Line;
  readonly thick: Thick;
  /** How far its roots spread. */
  readonly roots: number;
  readonly kind: Bark;
  readonly marks: number;
  readonly door?: Door | undefined;
  /** How far its broken top is torn. */
  readonly broken?: number;
  /** How lumpy it is. */
  readonly gnarl?: number | undefined;
  /** How thick it is where it gives way to limbs, beside what they need. */
  readonly crest?: number;
  /** Whether it has lost its top and ends in torn wood between its limbs. */
  readonly isCrowned?: boolean;
  /** How thick the stem is that it shares a foot with. With the same draws both have the same folds, so no seam shows where one comes out of the other. */
  readonly like?: number | undefined;
}

export interface Trunk {
  readonly line: Line;
  readonly girth: number;
  readonly limb: Limb;
  /** Whether a place is in its hollow, where nothing grows. */
  readonly inside: (p: Vec3) => boolean;
  /** Where its roots go under the turf. */
  readonly toes: readonly Vec3[];
}

/** Rings of a trunk. They stand closer together toward the foot. */
const RINGS = 44;
const rising = (f: number): number => f ** 1.6;

/** The line of a trunk, how high and thick it is, and what its surface is reckoned from. */
interface Core {
  readonly fine: Line;
  readonly tall: number;
  readonly girth: number;
  /** As thick as the folds are laid for. */
  readonly grown: number;
  /** Height against a grown tree's. */
  readonly s: number;
}

/** The roots a trunk spreads into, by the angle round it. */
interface Foot {
  readonly turn: number;
  /** 1 on the crest of a root, 0 between two. */
  readonly toe: (h: number) => number;
  /** How far it swells so many heights of the tree above the ground. */
  readonly flare: (up: number, h: number) => number;
}

function footOf(draw: Draw, roots: number, s: number): Foot {
  const flutes = 3 + Math.trunc(draw() * 5);
  const turn = draw() * TAU;
  const toe = (h: number): number =>
    (0.5 + 0.5 * Math.cos(h * flutes + turn + 1.3 * Math.sin(h + turn))) ** 1.6;
  // It spreads only in its last half meter, and as separate roots. Above them it is nearly even, or it stands there like the foot of an elephant.
  const spread = Math.min(roots, 1.35);
  const flare = (up: number, h: number): number => {
    const low = up * Math.max(1, s * 0.8);
    return (
      1 +
      0.055 * Math.cos(h * flutes + turn) * smooth(6, 1, up) +
      0.035 * Math.cos(h * 3 + up * 0.8 + turn) +
      0.09 * Math.exp(-low * 2.2) +
      0.62 *
        spread *
        toe(h) *
        (Math.exp(-low * 4.5) + 0.07 * Math.exp(-low * 1.6))
    );
  };
  return { turn, toe, flare };
}

/** The mouth of a hollow in a trunk. */
interface Hollow {
  /** How far a place on the bark lies in it, 0 to 1. */
  readonly opening: (p: Vec3) => number;
  /** The same of a place that has already sunk into it. */
  readonly inside: (p: Vec3) => boolean;
  /** Where a place lies from its middle: round the trunk and up it, 1 at its lip. */
  readonly from: (p: Vec3) => readonly [x: number, y: number];
}

function hollowOf(door: Door, { fine, tall, girth }: Core): Hollow {
  const out: Vec3 = [Math.cos(door.turn), 0, Math.sin(door.turn)];
  const middle = add(pointOn(fine, door.at / tall), scale(out, girth * 1.05));
  const opening = ([x, y, z]: Vec3): number => {
    const dy = (y - middle[1]) / door.tall;
    const across = Math.hypot(x - middle[0], z - middle[2]) / door.wide;
    const arched = across * (1 + 0.35 * Math.max(0, dy));
    return smooth(1, 0.6, Math.hypot(arched, dy));
  };
  const angle = ([x, y, z]: Vec3): number => {
    const c = pointOn(fine, y / tall);
    return wrapped(Math.atan2(z - c[2], x - c[0]) - door.turn);
  };
  const from = (p: Vec3): readonly [number, number] => [
    (angle(p) * girth) / door.wide,
    (p[1] - middle[1]) / door.tall,
  ];
  const inside = (p: Vec3): boolean => {
    const round = (Math.abs(angle(p)) * girth) / door.wide;
    return Math.hypot(round, (p[1] - middle[1]) / door.tall) < 1.02;
  };
  return { opening, inside, from };
}

/** What shapes the bark: burrs and hollows that run up it in long folds, ridges deep enough to have a light and a dark side, and broad planes. Each is asked a share of the height and an angle. */
interface Folds {
  readonly knot: (f: number, h: number) => number;
  readonly ridge: (f: number, h: number) => number;
  readonly plane: (f: number, h: number) => number;
}

function burrsOf(
  draw: Draw,
  tall: number,
  girth: number,
): (y: number, h: number) => number {
  const many = 3 + Math.trunc(draw() * 4);
  const burrs = Array.from({ length: many }, () => ({
    y: (0.12 + 0.75 * draw()) * tall,
    h: draw() * TAU,
    w: 0.28 + 0.3 * draw(),
    k: 0.07 + 0.1 * draw(),
  }));
  return (y, h) =>
    burrs.reduce((sum, burr) => {
      const a = wrapped(h - burr.h);
      const up = (y - burr.y) / (1.9 * burr.w * girth);
      return sum + burr.k * Math.exp(-((a / burr.w) ** 2) - up ** 2);
    }, 0);
}

function foldsOf(
  draw: Draw,
  { tall, girth, grown }: Core,
  gnarl: number,
  kind: Bark,
): Folds {
  const burr = gnarl > 0.2 ? burrsOf(draw, tall, girth) : (): number => 0;
  const folds = draw() * 90;
  const isDeep = kind === "furrowed" || kind === "silver";
  const deep = isDeep ? clamp((grown - 0.03) / 0.35) : 0;
  const turns = Math.max(2, grown * 5);
  const knot = (f: number, h: number): number => {
    const high = rising(f) * tall;
    const y = high / grown;
    const a = Math.cos(h) * 1.1 + folds;
    const b = Math.sin(h) * 1.1;
    const fine = fbm(a * 2.4 + 9, b * 2.4 + 0.9 * y, 2) - 0.5;
    const broad = fbm(a + 0.12 * y, b + 0.3 * y, 3) - 0.5;
    return 1 + burr(high, h) + gnarl * (broad + 0.35 * fine);
  };
  const ridge = (f: number, h: number): number => {
    const y = rising(f) * tall;
    const sway = 0.5 * Math.sin(y * 0.9 + 2 * Math.cos(h));
    const x = Math.cos(h) * turns + folds + sway;
    return deep * (fbm(x, Math.sin(h) * turns + y * 0.22, 2) - 0.5);
  };
  const plane = (f: number, h: number): number => {
    const y = (rising(f) * tall) / grown;
    const a = h + 0.25 * Math.sin(y * 0.22 + folds) + 0.12 * Math.sin(y * 0.6);
    const n = fbm(Math.cos(a) * 1.9 + folds, Math.sin(a) * 1.9 + y * 0.09, 2);
    return smooth(0.36, 0.5, n) + smooth(0.5, 0.64, n) - 1;
  };
  return { knot, ridge, plane };
}

/** All that is settled about a trunk before its surface is made. */
interface Shape extends Core {
  readonly foot: Foot;
  readonly folds: Folds;
  readonly hollow: Hollow | undefined;
}

/** How a trunk narrows toward its top, beside its own thickness. */
function crestAt(
  f: number,
  { broken = 0, isCrowned = false, crest = 0.5 }: Bole,
): number {
  if (broken > 0) return 1;
  if (isCrowned) {
    return lerp(1, 0.8, smooth(0.55, 0.95, f)) * (1 + 0.1 * smooth(0.85, 1, f));
  }
  return (
    lerp(1, crest, smooth(0.7, 0.94, f)) *
    Math.sqrt(1 - 0.99 * smooth(0.95, 1, f))
  );
}

/** Moves a finished place on a trunk: into its hollow, down with its roots, and up where its top is torn. */
function settled(
  { sink, weight }: Ask,
  { fine, tall, girth, foot, hollow }: Shape,
  { broken = 0, isCrowned = false, thick }: Bole,
): (p: Vec3, f: number, h: number) => Vec3 {
  const torn = broken > 0 ? broken : Number(isCrowned) * 0.4;
  const { turn } = foot;
  const rooted = ([x, high, z]: Vec3, c: Vec3, y: number): Vec3 => {
    // The foot of a leaning stem is level, or the lean would lift its roots out of the turf.
    const level = lerp(y, high, smooth(0, 2.5 * girth, y));
    const out = Math.hypot(x - c[0], z - c[2]) - girth * 1.25;
    if (out <= 0 || y >= 1.2 * girth) return [x, level, z];
    // Roots dive as they run out, so they end in the turf and never in a step, on a slope as well.
    const dive = 0.5 * out ** 1.15 * smooth(1.2 * girth, 0, y);
    return [x, level - Math.min(0.35 + 0.15 * weight, dive), z];
  };
  return (at, f, h) => {
    const c = pointOn(fine, rising(f));
    const w = hollow?.opening(at) ?? 0;
    const sunk = w > 0 ? mix(at, atHeight(c, at[1]), 0.5 * w) : at;
    const p = rooted(sunk, c, rising(f) * tall);
    if (f === 0) {
      // Below the turf they go on spreading, so on the low side of a hill they are seen running down into it.
      const wide = mix(p, atHeight(c, p[1]), -0.12);
      return atHeight(wide, wide[1] - sink);
    }
    if (torn === 0 || f <= 0.9) return p;
    const ragged =
      1 +
      Math.sin(h * 2 + turn) +
      0.7 * Math.sin(h * 5 + turn * 2) +
      0.4 * Math.sin(h * 9);
    const up = torn * Math.min(thick(1), 0.55) * ragged * smooth(0.9, 1, f);
    return along(p, wayOn(fine, 1), up);
  };
}

/** The surface of a trunk. */
function skinOf(ask: Ask, shape: Shape, asked: Bole): Limb {
  const { thick, kind, broken = 0 } = asked;
  const { fine, tall, s, foot, folds, hollow } = shape;
  const { knot, ridge, plane } = folds;
  const isPlain = kind === "birch" || ask.weight === 0;
  const line = Array.from({ length: RINGS }, (_, i) =>
    pointOn(fine, rising(i / (RINGS - 1))),
  );
  const least = hollow === undefined ? 0 : 64;
  const limb = limbOf(
    line,
    (f, h) =>
      crestAt(f, asked) *
      thick(rising(f)) *
      foot.flare((rising(f) * tall) / s, h) *
      knot(f, h) *
      (1 + 0.1 * ridge(f, h)),
    {
      sides: Math.max(least, [12, 18, 36, 60, 88][ask.weight] as number),
      tone: (f, h, p) =>
        0.3 * ridge(f, h) +
        (isPlain ? 0 : 0.045 * plane(f, h)) +
        0.35 * Math.min(0, knot(f, h) - 1) -
        0.09 * (1 - foot.toe(h)) * smooth(7, 0.2, (rising(f) * tall) / s) -
        (broken > 0 ? 0 : 0.12 * smooth(0.5, 1, f)) -
        0.68 * (hollow?.opening(p) ?? 0),
      settle: settled(ask, shape, asked),
    },
  );
  return kind === "birch" ? { ...limb, surface: rounded(limb.surface) } : limb;
}

/** A pale stem is round before any bark is drawn on it. */
function rounded(surface: Surface): Surface {
  const { positions, normals, index } = surface;
  const tone = surface.tone?.map((t, i) => {
    const [x, , z] = surface.normal(i);
    const to = x * -0.745 + z * 0.667;
    return t + lerp(-0.2, 0.05, smooth(-0.45, 0.6, to));
  });
  return new Surface(positions, normals, index, tone);
}

/** The grain of the wood runs round the lip of a hollow and on down into its dark. */
function lipOf(
  { planter }: Growth,
  draw: Draw,
  { surface, rings: { sides } }: Limb,
  { from }: Hollow,
  size: number,
  kind: Bark,
): void {
  const { solids } = planter.paint.bags;
  const { row, tone } = BARK[kind];
  for (let i = sides; i < surface.count - sides; i++) {
    const p = surface.place(i);
    const [x, y] = from(p);
    const far = Math.hypot(x, y);
    if (far > 1.22) continue;
    const n = surface.normal(i);
    const across = normalized([-n[2], 0, n[0]]);
    const lip = smooth(0.55, 0.95, far) * smooth(1.3, 1.05, far);
    const steep = Math.abs(x) / Math.max(0.2, far) + 0.25;
    const up = along(
      [0, lerp(1, steep, lip), 0],
      across,
      -lip * y * Math.sign(x) * 0.45,
    );
    const here = surface.tone?.[i] ?? 0;
    for (let k = 0; k < 2; k++) {
      const off = along(p, across, (draw() - 0.5) * 0.12 * size);
      solids.add({
        p: raised(off, (draw() - 0.5) * 0.12 * size),
        n,
        dir: normalized(along(up, across, 0.12 * (draw() - 0.5))),
        w: (0.04 + 0.07 * draw()) * size,
        h: (0.008 + 0.018 * draw()) * size,
        mark: draw() < 0.6 ? MARK.streak : MARK.ragged,
        row,
        tone: tone + here + (draw() - 0.5) * 0.045,
        face: 0,
        lift: 0.008,
        seed: draw(),
      });
    }
  }
}

interface Shards {
  readonly line: Line;
  readonly wide: number;
  readonly count: number;
  readonly row: number;
  readonly tone: number;
}

/** Slabs of torn wood standing round the edge of a break: many thin slivers, a few of them long, with paler wood on the inside. */
export function shards(
  of: Growth,
  draw: Draw,
  { line, wide: w, count, row, tone }: Shards,
): void {
  const end = line.at(-1) as Vec3;
  const way = wayOn(line, 1);
  const many = Math.round(count * 1.9);
  const east = normalized(along([1, 0, 0], way, -way[0]));
  const south = cross(east, way);
  for (let j = 0; j < many; j++) {
    const a = (j / many) * TAU + draw() * 0.6;
    const tall = Math.min(w, 0.7) * (0.06 + 1.7 * draw() ** 4);
    const isInner = draw() < 0.35;
    const out = along(scale(east, Math.cos(a)), south, Math.sin(a));
    const root = along(end, out, w * (isInner ? 0.66 : 0.86));
    const from = along(root, way, -w * 0.5);
    const top = along(along(from, out, w * 0.06), way, w * 0.6 + tall);
    const shard = limbOf(
      [from, along(from, way, w * 0.55), top],
      (t, h) =>
        w * 0.17 * (1 - t) ** 0.7 * (0.55 + 0.45 * Math.abs(Math.cos(h + a))) +
        0.003,
      { sides: 6 },
    );
    if (isInner) timber(of, shard, R.straw, -0.2);
    else timber(of, shard, row, tone - 0.04 * (j % 3));
  }
}

/** The torn top of an old bole, dark within. */
function crownOf(ask: Ask, draw: Draw, fine: Line, wide: number): void {
  const top = fine.at(-1) as Vec3;
  const way = wayOn(fine, 1);
  const down = (o: number): Vec3 => along(top, way, -o * wide);
  const core = limbOf(
    [down(0.1), down(0.55), down(0.6)],
    (t) => wide * (t < 0.9 ? 0.92 : 0.02),
    { sides: 20 },
  );
  timber(ask, core, R.moss, -0.24);
  const look = { row: R.bark, tone: -0.06 };
  shards(ask, draw, { ...look, line: fine, wide, count: 15 });
}

/** How thick a root is that leaves at this angle, against the others. */
const stoutness = (h: number): number => 0.5 + 0.5 * Math.sin(h * 7.3);

/** Each fold at the foot of a bole runs out into a root that winds a little, thins to nothing and dives under the turf. Gives back where they do. */
function rootsOf(
  ask: Ask,
  draw: Draw,
  { fine, girth, s, foot }: Shape,
  { roots, kind, marks, door }: Bole,
): readonly Vec3[] {
  const c = fine[0] as Vec3;
  const { toe } = foot;
  const crests = Array.from({ length: 180 }, (_, i) => (i / 180) * TAU).filter(
    (h) => toe(h) >= toe(h - 0.035) && toe(h) > toe(h + 0.035),
  );
  const low = Math.min(girth, 0.9);
  const { row, tone } = BARK[kind];
  const toes: Vec3[] = [];
  for (const h of crests) {
    const d: Vec3 = [
      0.95 * Math.cos(h) - 0.313 * Math.sin(h),
      0,
      -0.313 * Math.cos(h) - 0.95 * Math.sin(h),
    ];
    const side: Vec3 = [-d[2], 0, d[0]];
    // None may start in the mouth of a hollow.
    if (door !== undefined) {
      const out: Vec3 = [Math.cos(door.turn), 0, Math.sin(door.turn)];
      if (dot(d, out) > 0.72) continue;
    }
    const long =
      (0.4 * girth + 0.6 * low) * (0.7 + 1.5 * draw()) * (0.6 + 0.35 * roots);
    const at = girth * (1.05 + 0.42 * roots);
    const bow = (draw() - 0.5) * 0.7 * long;
    const put = (o: number, y: number, off: number): Vec3 =>
      atHeight(along(along(c, d, o), side, off), y);
    const line = curve(
      [
        put(0.3 * girth, 0.7 * low, 0),
        put(at * 0.62, 0.5 * low, 0),
        put(at * 0.95, 0.17 * low, 0.1 * bow),
        put(at + 0.35 * long, 0.01 * low, 0.5 * bow),
        put(at + 0.7 * long, -0.13 * low - 0.03, bow),
        put(at + long, -0.5 * low - 0.12, 1.1 * bow),
      ],
      12,
    );
    const thick =
      Math.min(girth, 0.35 + 0.45 * girth) *
      0.33 *
      (0.55 + 0.45 * stoutness(h));
    const limb = limbOf(
      line,
      (t) => thick * smooth(-0.12, 0.3, t) * (1 - 0.93 * t ** 1.1),
      { sides: 8, joins: { line: fine, at: 0.04, radius: girth * 1.35 } },
    );
    timber(ask, limb, row, tone - 0.02);
    if (kind !== "birch") {
      bark(ask.planter.paint, limb, {
        kind,
        n: marks * 0.03,
        seed: 300 + toes.length,
        axis: wayOn(line, 0.5),
        grain: line,
        size: 0.7 * Math.sqrt(s),
        dim: 0.02,
      });
    }
    toes.push(line[8] as Vec3);
  }
  return toes;
}

/** Ferns have the damp earth in the mouth of a hollow, and hide its sill. */
function sill(
  { planter, weight }: Ask,
  draw: Draw,
  { fine, girth }: Core,
  roots: number,
  door: Door,
): void {
  const [x, , z] = fine[0] as Vec3;
  for (let i = 0; i < 2 + weight; i++) {
    const a = door.turn + (draw() - 0.5) * 1.1;
    const o = girth * (1.15 + 0.5 * roots + 0.35 * draw());
    footFern(planter, draw, {
      p: [x + Math.cos(a) * o, -0.03, z + Math.sin(a) * o],
      size: Math.min(0.55, 0.55 * girth) * (0.7 + 0.6 * draw()),
    });
  }
}

/** One fern at the foot of a tree. Its longest frond is a little longer than `size`. */
export function footFern(
  planter: Growth["planter"],
  draw: Draw,
  { p, size }: { readonly p: Vec3; readonly size: number },
): void {
  const isLarge = size > 0.3;
  fern(planter, draw, {
    p,
    size: size * 1.3,
    n: isLarge ? 230 : 150,
    fronds: isLarge ? 8 : 6,
    dry: 0.08,
    light: -0.02,
  });
}

/** The lip of a hollow, and what grows on its sill if that is near the ground. */
function mouth(
  ask: Ask,
  draw: Draw,
  limb: Limb,
  shape: Shape,
  door: Door,
  { roots, kind }: Bole,
): void {
  const { s, girth, hollow } = shape;
  const size = Math.max(Math.sqrt(s), 1.15 * girth);
  if (hollow !== undefined) lipOf(ask, draw, limb, hollow, size, kind);
  if (door.at < 2 * girth) sill(ask, draw, shape, roots, door);
}

const NOWHERE = (): boolean => false;

/** Lays the wood of a trunk and brushes its bark. */
function barked(
  ask: Ask,
  draw: Draw,
  limb: Limb,
  { fine, girth, s, hollow }: Shape,
  { kind, marks }: Bole,
): void {
  const { paint } = ask.planter;
  const { row, tone } = BARK[kind];
  timber(ask, limb, row, tone);
  const skip = hollow?.inside;
  bark(paint, limb, {
    kind,
    n: marks,
    seed: 11 + Math.trunc(draw() * 1e4),
    size: Math.max(Math.sqrt(s), 1.15 * girth),
    skip,
    grain: fine,
  });
  // Long cracks and planes run up a stout bole, or it is putty from three strides away.
  if (!isRough(kind) || ask.weight <= 1) return;
  weathered(paint, limb, {
    line: fine,
    n: marks * 0.7,
    seed: 21,
    row,
    tone,
    size: Math.max(Math.sqrt(s), 1.1 * girth),
    rags: 0.25,
    lichen: 0.12,
    skip,
  });
}

function shapeOf(
  { H, weight }: Ask,
  draw: Draw,
  { line, thick, roots, kind, door, gnarl, like }: Bole,
): Shape {
  const s = H / 9;
  const girth = thick(0);
  const core = {
    fine: curve(line, 80),
    tall: longOf(line),
    girth,
    grown: like ?? girth,
    s,
  };
  const foot = footOf(draw, roots, s);
  const folds = foldsOf(draw, core, gnarl ?? 0.08 + 0.07 * weight, kind);
  return { ...core, foot, folds, hollow: door && hollowOf(door, core) };
}

/** Paints a trunk, and gives back what is needed to grow things on it. */
export function bole(ask: Ask, draw: Draw, asked: Bole): Trunk {
  const { thick, roots, door, isCrowned = false } = asked;
  const shape = shapeOf(ask, draw, asked);
  const { fine, girth, hollow } = shape;
  const limb = skinOf(ask, shape, asked);
  barked(ask, draw, limb, shape, asked);
  if (door !== undefined) mouth(ask, draw, limb, shape, door, asked);
  if (isCrowned) crownOf(ask, draw, fine, thick(1) * 0.86);
  const hasRoots = ask.weight > 0 && roots > 0.4;
  return {
    line: fine,
    girth,
    limb,
    inside: hollow?.inside ?? NOWHERE,
    toes: hasRoots ? rootsOf(ask, draw, shape, asked) : [],
  };
}
