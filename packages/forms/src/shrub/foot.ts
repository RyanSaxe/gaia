// Where a plant meets the lawn. It throws its shade away from the sun, grass
// stands up against its leaves and leans over them, and small creeping leaves run
// out in the lawn's own color, so the plant has no edge of its own. The grass
// starts below the ground, so a slope never shows a gap, and the shade lies just
// above it.

import { type Vec3, clamp, lerp, noise, oneOf, smooth } from "@gaia/numbers";
import { type Draw, UP, level, wobble } from "../beds/chance.ts";
import { R, SUNUP } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { TINT } from "../paint/paint.ts";
import { normalized } from "../paint/turns.ts";
import {
  type Planter,
  type Stroke,
  type Taker,
  nearest,
  plan,
  run,
  yawed,
} from "./sow.ts";
import { ROUND, anyWay } from "./strokes.ts";

/** The value of the lawn, which grass and shade at the foot of a plant start from. */
export const LAWN = -0.09;

/** How far a plant goes in the direction of an angle. */
export type Reach = (a: number) => number;

/** The way its shade falls. */
const AWAY = normalized([-SUNUP[0], 0, -SUNUP[2]]);

/** How long grass is, by its logarithm. Long grass is no broader in the blade than short grass, so each length is a part of its own. */
const LENGTHS = [0.07, 0.115, 0.18, 0.29].map(Math.log);
/** How many different tufts there are of each length. */
const TUFTS = 32;

interface Blade {
  readonly way: Vec3;
  readonly long: number;
  readonly row: number;
  readonly tone: number;
}

/** One blade of grass that grows from about its root. */
const blade = (
  draw: Draw,
  [x, y, z]: Vec3,
  { way, long, row, tone }: Blade,
): Stroke => ({
  p: [
    x + wobble(draw, 0.05) + way[0] * long * 0.45,
    y + long * 0.4 - 0.015,
    z + wobble(draw, 0.05) + way[2] * long * 0.45,
  ],
  n: UP,
  dir: way,
  w: long * 0.56,
  h: Math.min(0.017, long * 0.12),
  mark: MARK.streak,
  row,
  tone: tone + wobble(draw, 0.04),
  face: 0.9,
  flex: long * 0.08,
  seed: draw(),
});

function turfPlan(draw: Draw, variant: number): readonly Stroke[] {
  const usual = Math.exp(LENGTHS[Math.floor(variant / TUFTS)] as number);
  return Array.from({ length: 16 }, (_, i): Stroke => {
    const root = (i % 5) * 2.4 + 0.3 * variant;
    const o = 0.12 * Math.sqrt(((i % 5) + 0.4) / 5);
    const a = draw() * ROUND;
    const k = 0.6 * draw();
    const long = usual * lerp(0.6, 1.25, draw());
    const way: Vec3 = [Math.cos(a) * k, 0.95, Math.sin(a) * k];
    const at: Vec3 = [Math.cos(root) * o, 0, Math.sin(root) * o];
    return blade(draw, at, { way, long, row: TINT, tone: 0 });
  });
}

export interface Turf {
  readonly x: number;
  readonly z: number;
  readonly long: number;
  readonly tone: number;
  /** The share gone to straw. */
  readonly dry?: number;
  /** The share in the color of tall grass, which some lands wear all over. */
  readonly ripe?: number;
  /** The share of its blades that are there. */
  readonly full: number;
}

/** A tuft of grass: five roots within a hand, and up to sixteen blades. */
export function turf(
  planter: Planter,
  draw: Draw,
  { x, z, long, tone, dry = 0, ripe = 0, full }: Turf,
): void {
  const p: Vec3 = [x, 0, z];
  const length = nearest(LENGTHS, Math.log(long));
  const few = run(length * TUFTS, TUFTS);
  const variant = planter.unlike("turf", p, few, draw, 0.35);
  const share = dry + (1 - dry) * ripe;
  planter.sow("turf", variant, plan("turf", variant, turfPlan), {
    bag: "grass",
    p,
    turn: yawed(draw() * ROUND),
    size: long / Math.exp(LENGTHS[length] as number),
    full,
    row: R.lawn,
    into: R.wild,
    share,
    tone: tone - 0.07 * share,
  });
}

export interface Sprig {
  readonly x: number;
  /** The height of the ground there. */
  readonly y?: number;
  readonly z: number;
  readonly long: number;
  readonly tone?: number;
  /** The share gone to straw. */
  readonly dry: number;
  /** How far its blades lean. */
  readonly lean?: number;
}

/** Three blades from one root. */
export function sprig(
  grass: Taker,
  draw: Draw,
  { x, y = 0, z, long, tone = LAWN, dry, lean = 0.55 }: Sprig,
): void {
  for (let i = 0; i < 3; i++) {
    const a = draw() * ROUND;
    const k = lean * draw();
    const l = long * lerp(0.6, 1.25, draw());
    const way: Vec3 = [Math.cos(a) * k, 0.95, Math.sin(a) * k];
    const isStraw = draw() < dry;
    // Green grass lets the draw go by that would ripen it.
    if (!isStraw) draw();
    const row = isStraw ? R.wild : R.lawn;
    const value = tone + (isStraw ? -0.05 : 0);
    grass.add(blade(draw, [x, y, z], { way, long: l, row, tone: value }));
  }
}

const SHADES = run(0, 48);
/** A patch of shade is small marks a little off the ground, because on a slope the earth would cut a broad level one into dashes. */
const shadePlan = (draw: Draw): readonly Stroke[] =>
  Array.from({ length: 16 }, (_, i): Stroke => {
    const a = i * 2.4 + wobble(draw, 0.8);
    const o = 0.27 * ((i + draw()) / 16) ** 0.6;
    const s = 0.055 * lerp(0.8, 1.25, draw());
    return {
      p: [Math.cos(a) * o, 0.008 * draw(), Math.sin(a) * o],
      n: UP,
      dir: anyWay(draw),
      w: s * 1.3,
      h: s,
      mark: oneOf([MARK.leaves, MARK.ragged, MARK.ragged, MARK.birch], draw),
      row: R.lawn,
      tone: wobble(draw, 0.02),
      face: 0,
      lift: 0.006,
      flex: 0,
      seed: draw(),
    };
  });

const CREEPERS = run(0, 32);
/** Small leaves that creep out along x into the lawn and take its color. */
const creepPlan = (draw: Draw): readonly Stroke[] =>
  Array.from({ length: 12 }, (_, i): Stroke => {
    const u = (i + draw()) / 12;
    const s = lerp(0.045, 0.022, u);
    const isOwn = u < 0.35;
    return {
      p: [0.22 * (u - 0.5), 0.04 * (1 - u) * draw(), wobble(draw, 0.34)],
      n: UP,
      dir: anyWay(draw),
      w: s * 1.2,
      h: s,
      mark: oneOf([MARK.birch, MARK.leaves], draw),
      row: isOwn ? TINT : R.lawn,
      tone: isOwn ? LAWN - 0.13 : LAWN - 0.06 * (1 - u),
      face: 0.45,
      flex: 0.004,
      seed: 0.5,
    };
  });

export interface Foot {
  readonly reach: Reach;
  /** How much of it there is. */
  readonly n: number;
  readonly wild: number;
  /** The ramp of the leaves that creep out. */
  readonly creep?: number;
  /** How long its grass is, in meters. */
  readonly tall?: number;
  /** How high the plant is, which its shade is as long as. */
  readonly high: number;
  /** How dark its shade is, 0 to 1. */
  readonly shade?: number;
  readonly ripe?: number;
}

/** What every painter of one foot knows. */
interface Ground extends Required<Foot> {
  readonly planter: Planter;
  readonly draw: Draw;
  /** Its own place in the noise. */
  readonly k: number;
  /** How far the plant goes at its widest. */
  readonly wide: number;
}

/** Broad soft touches, which are what is left of the shade from across a lawn. */
function softShade(ground: Ground): void {
  const { planter, draw, reach, wide, high, shade } = ground;
  const long = 0.16 + 0.4 * high;
  const count = Math.round((7 + 9 * wide) * (0.3 + 0.7 * shade));
  for (let i = 0; i < count; i++) {
    const a = draw() * ROUND;
    const o = reach(a) * lerp(0.3, 0.95, draw());
    const u = (i + draw()) / count;
    const s =
      lerp(0.17, 0.1, u) *
      Math.min(1.5, 0.6 + 0.5 * wide) *
      lerp(0.8, 1.2, draw());
    const [x, , z] = level(draw, 1);
    planter.paint.bags.grass.add({
      p: [
        Math.cos(a) * o + AWAY[0] * long * 0.8 * u,
        0.03,
        Math.sin(a) * o + AWAY[2] * long * 0.8 * u,
      ],
      n: UP,
      dir: [x, 0, z + 0.2],
      w: s * 1.4,
      h: s,
      mark: oneOf([MARK.ragged, MARK.leaves, MARK.birch], draw),
      row: R.lawn,
      tone: LAWN - lerp(0.15, 0.06, u) * lerp(0.6, 1, shade),
      face: 0,
      lift: 0.004,
      flex: 0,
      seed: draw(),
    });
  }
}

/** Places on a patch where the noise is asked whether it stands. */
const PROBES = [
  [0, 0],
  [0.13, 0],
  [-0.13, 0],
  [0, 0.13],
  [0, -0.13],
] as const;

/** The shade itself, in soft patches. The far end of it breaks into the shapes of leaves. */
function patches(ground: Ground): void {
  const { planter, draw, reach, wide, high, shade, n, k } = ground;
  const long = 0.16 + 0.4 * high;
  const count = Math.round((n * 3.2 * (0.4 + 0.6 * shade)) / 16);
  const size = clamp(wide * 0.9, 0.4, 1.1);
  for (let i = 0; i < count; i++) {
    // The patches share the ground evenly, so they never pile up into one blot.
    const a = i * 2.4 + wobble(draw, 0.9) + k;
    const o = reach(a) * (0.55 + 0.5 * Math.sqrt(draw())) + 0.03;
    const u = (((i * 0.618) % 1) * 0.8 + 0.2 * draw()) ** 1.7;
    const x = Math.cos(a) * o + AWAY[0] * long * u;
    const z = Math.sin(a) * o + AWAY[2] * long * u;
    const gone = smooth(0.35, 1, u);
    const full =
      PROBES.filter(
        ([e, f]) =>
          noise((x + e * size) * 3.2 + k, (z + f * size) * 3.2) >= 0.66 * gone,
      ).length / PROBES.length;
    if (full === 0) continue;
    const p: Vec3 = [x, 0.032, z];
    const variant = planter.unlike("shade", p, SHADES, draw, 0.5);
    planter.sow("shade", variant, plan("shade", variant, shadePlan), {
      bag: "grass",
      p,
      turn: yawed(draw() * ROUND),
      size,
      mark:
        (lerp(0.062, 0.04, gone) / 0.055) * Math.min(1.3, 0.7 + 0.35 * wide),
      full,
      tone: LAWN - lerp(0.21, 0.045, gone) * lerp(0.45, 1, shade),
    });
  }
}

/** Grass that stands up against the leaves, long in some places and missing in others. */
function rimGrass(ground: Ground, first: number): void {
  const { planter, draw, reach, n, k, wild, tall, ripe } = ground;
  const count = Math.round(n / 2);
  for (let i = 0; i < count; i++) {
    const a = first + ((i + draw()) / count) * ROUND;
    const w = noise(Math.cos(a) * 1.7 + k, Math.sin(a) * 1.7);
    const f = reach(a);
    if (draw() > smooth(0.22, 0.6, w) + wild * 0.5) continue;
    const o = f * lerp(0.86, 1.06, draw()) + 0.16 * draw() * draw() * (0.6 + w);
    // Along a third of the rim the grass was never cut and climbs into the leaves.
    const climbs = smooth(0.52, 0.7, w) * smooth(f * 1.12, f * 0.98, o);
    const long =
      tall *
        lerp(0.6, 1.4, w) *
        (1 + wild * 1.3 * draw()) *
        lerp(1.1, 0.6, smooth(f, f + 0.2, o)) +
      climbs * lerp(0.08, 0.17, draw());
    turf(planter, draw, {
      x: Math.cos(a) * o,
      z: Math.sin(a) * o,
      long,
      full: 0.56,
      tone: LAWN - 0.04 - 0.09 * smooth(f + 0.12, f * 0.9, o) + 0.04 * climbs,
      dry: 0.12 * wild * wild,
      ripe,
    });
  }
}

/** Close turf that hides the seam where leaves and lawn meet. */
function seam(ground: Ground, first: number): void {
  const { planter, draw, reach, n, k, wild, tall, ripe } = ground;
  const count = Math.round((n * 1.1) / 4);
  for (let i = 0; i < count; i++) {
    const a = first + ((i + draw()) / count) * ROUND;
    const w = noise(Math.cos(a) * 3.1 + k + 3, Math.sin(a) * 3.1);
    const f = reach(a);
    const o = f * lerp(0.92, 1.03, draw()) + 0.18 * draw() * draw();
    const long =
      (lerp(0.06, 0.2, w * draw()) * (tall / 0.12) * (1 + 0.5 * wild) + 0.03) *
      lerp(1.1, 0.7, smooth(f, f + 0.18, o));
    const behind = Math.cos(a) * AWAY[0] + Math.sin(a) * AWAY[2];
    turf(planter, draw, {
      x: Math.cos(a) * o,
      z: Math.sin(a) * o,
      long,
      full: 0.75,
      tone:
        LAWN -
        0.04 -
        (0.05 + 0.08 * smooth(-0.2, 0.7, behind)) *
          smooth(f + 0.15, f * 0.95, o),
      dry: 0.06 * wild * wild,
      ripe,
    });
  }
}

function creepers({ planter, draw, reach, n, k, creep }: Ground): void {
  const count = Math.round((n * 0.8) / 12);
  for (let i = 0; i < count; i++) {
    const a = draw() * ROUND;
    const w = noise(Math.cos(a) * 2.3 + k + 7, Math.sin(a) * 2.3);
    if (w < 0.42) continue;
    const o = reach(a) + 0.11 * w;
    const p: Vec3 = [Math.cos(a) * o, 0.022, Math.sin(a) * o];
    const variant = planter.unlike("creep", p, CREEPERS, draw, 0.5);
    planter.sow("creep", variant, plan("creep", variant, creepPlan), {
      bag: "leaves",
      p,
      turn: yawed(a),
      size: 1,
      row: creep,
    });
  }
}

/** The soft foot of a plant that stands round the origin. */
export function foot(planter: Planter, draw: Draw, asked: Foot): void {
  const { reach, n } = asked;
  const ground: Ground = {
    creep: R.leaf,
    tall: 0.075 + n * 0.0004,
    shade: 1,
    ripe: 0,
    ...asked,
    planter,
    draw,
    k: draw() * 99,
    wide: Math.max(0.1, reach(0), reach(1.57), reach(3.14), reach(4.71)),
  };
  softShade(ground);
  patches(ground);
  const first = draw() * ROUND;
  rimGrass(ground, first);
  seam(ground, first);
  creepers(ground);
}
