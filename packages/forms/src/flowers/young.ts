// The green that joins flowers into one planting, and what sows itself in the
// lawn round them.

import { type Vec3, add, lerp, noise, oneOf } from "@gaia/numbers";
import { type Draw, UP, level, wobble } from "../beds/chance.ts";
import { R, SUNUP } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { TINT } from "../paint/paint.ts";
import {
  type Stroke,
  type Taker,
  lit,
  nearest,
  plan,
  run,
  sheet,
  yawed,
} from "../shrub/sow.ts";
import { ROUND, TRUE, anyWay, leaf, placeOn } from "../shrub/strokes.ts";
import {
  type Flower,
  type Flowering,
  SWAY,
  petal,
  ring,
  rosette as leavesOf,
  stem,
} from "./stems.ts";

/** One soft touch of a flower's color, at a height. */
export function touch(
  draw: Draw,
  y: number,
  size: number,
  isOpen: boolean,
): Stroke {
  const [x, , z] = level(draw, 0.18);
  return {
    p: [x, y, z],
    n: UP,
    dir: anyWay(draw),
    w: size * lerp(0.5, 0.75, draw()),
    h: size * lerp(0.42, 0.62, draw()),
    mark: !isOpen || draw() < 0.3 ? MARK.dots : MARK.petal,
    row: TINT,
    tone: -0.18 + wobble(draw, 0.08),
    face: 0.6,
    seed: 0.5,
    flex: SWAY,
  };
}

const HAZES = run(0, 32);
const hazePlan = (draw: Draw): readonly Stroke[] =>
  Array.from({ length: 8 }, () => touch(draw, wobble(draw, 0.16), 0.06, false));

export interface Haze {
  readonly p: Vec3;
  readonly row: number;
  /** Up to eight touches, half the width of one, and how large the whole is. */
  readonly n: number;
  readonly touch: number;
  readonly size: number;
}

/** Broad soft touches of the flowers' own color among them. From across a lawn they are what is left, so a drift stays one clear color. */
export function haze(
  { planter, draw, care }: Flowering,
  { p, row, n, touch: half, size }: Haze,
): void {
  const key = "haze-close";
  const variant = planter.unlike(key, p, HAZES, draw, 0.6);
  const open = care.bloom * 1.15;
  if (n < 4 && draw() > open) return;
  planter.sow(key, variant, plan(key, variant, hazePlan), {
    bag: "bloom",
    p,
    turn: yawed(draw() * ROUND),
    size,
    mark: half / 0.06,
    full: Math.max(Math.min(1, open) * Math.min(1, n / 8), 0.13),
    row,
    ...lit(0.4),
  });
}

/** How tall a seedling is drawn. */
const YOUNG = 0.27;
const COMPANIES = run(0, 48);

/** A small head, or one touch of a short spike. */
const youngHead = (
  bloom: Taker,
  draw: Draw,
  p: Vec3,
  s: number,
  [mark, tone]: readonly [mark: number, tone: number],
): void =>
  petal(bloom, {
    p: add(p, level(draw, 0.01)),
    n: UP,
    dir: anyWay(draw),
    w: s,
    h: s * 0.85,
    mark,
    tone: tone + wobble(draw, 0.06),
    flex: 0,
  });

function youngPlan(
  draw: Draw,
  isSpike: boolean,
): { readonly leaves: readonly Stroke[]; readonly bloom: readonly Stroke[] } {
  const { leaves, bloom } = sheet();
  for (let i = 0; i < 5; i++) {
    const o = i > 0 ? 0.42 * Math.sqrt((i + draw()) / 5) : 0.06;
    const at: Vec3 = [Math.cos(i * 2.4) * o, 0, Math.sin(i * 2.4) * o];
    const high = YOUNG * lerp(0.72, 1.18, draw());
    const row = i % 4 === 0 ? TINT : R.lawn;
    const { leaves: own } = sheet();
    const line = stem(own, draw, high, { k: 0.3, steps: 1, row, tone: -0.12 });
    for (let j = 0; j < 2; j++) {
      leaf(own, {
        p: [0, 0.01, 0],
        dir: ring(draw() * ROUND, lerp(0.7, 1.6, draw())),
        long: high * lerp(0.32, 0.52, draw()),
        wide: 0.016 + 0.024 * high,
        row,
        tone: -0.07 + wobble(draw, 0.05),
        mark: MARK.dab,
        keep: TRUE,
      });
    }
    for (const stroke of own.all) {
      leaves.add({ ...stroke, p: add(stroke.p, at) });
    }
    if (isSpike) {
      for (let j = 0; j < 5; j++) {
        const s = 0.026 * lerp(1.1, 0.55, j / 4);
        const p = add(placeOn(line, lerp(0.55, 1, j / 4)), at);
        youngHead(bloom, draw, p, s, [MARK.blot, -0.07 + 0.02 * j]);
      }
    } else {
      const s = lerp(0.026, 0.036, draw());
      const p = add(placeOn(line, 1), at);
      youngHead(bloom, draw, p, s, [MARK.petal, -0.07]);
    }
  }
  return { leaves: leaves.all, bloom: bloom.all };
}

export interface Seedlings extends Flower {
  readonly near: number;
  readonly green: number;
  /** Whether they are of a tall kind, with a short spike each. */
  readonly isSpike: boolean;
}

/** Young plants that sowed themselves in the lawn, five to a company a stride across: a leaf or two and a small head each. */
export function seedlings(
  { planter, draw, care }: Flowering,
  { x, z, high, row, near, green, isSpike }: Seedlings,
): void {
  const key = isSpike ? "seedling-spikes" : "seedlings";
  const p: Vec3 = [x, 0, z];
  const variant = planter.unlike(key, p, COMPANIES, draw, 3);
  const { leaves, bloom } = plan(key, variant, (own) =>
    youngPlan(own, isSpike),
  );
  const at = { p, turn: yawed(draw() * ROUND), size: high / YOUNG };
  planter.sow(key, variant, leaves, {
    ...at,
    bag: "leaves",
    row: green,
    ...lit(0.4),
  });
  if (care.seed >= 1) return;
  planter.sow(`${key}-bloom`, variant, bloom, {
    ...at,
    bag: "bloom",
    full: 1 - care.seed,
    row,
    into: near,
    share: near === row ? 0 : 0.2,
    ...lit(0.4),
  });
}

const ROSETTES = run(0, 32);

/** A broad blue-green rosette on the ground. */
export function rosette(
  { planter, draw, care }: Flowering,
  x: number,
  z: number,
  size: number,
): void {
  const key = "rosette-broad";
  const p: Vec3 = [x, 0, z];
  const variant = planter.unlike(key, p, ROSETTES, draw, 2);
  const strokes = plan(key, variant, (own) => {
    const { leaves } = sheet();
    leavesOf(leaves, own, 1, 11, 0.5);
    return leaves.all;
  });
  planter.sow(key, variant, strokes, {
    bag: "leaves",
    p,
    turn: yawed(wobble(draw, 0.9)),
    size,
    row: R.blue,
    into: R.moss,
    share: care.dry * 0.5,
    ...lit(0.38),
  });
}

/** How tall a tuft of shoots is, and how near the rim of a planting it stands. */
const FILLS = [0.13, 0.21, 0.32, 0.5, 0.76] as const;
const RIMS = [0.05, 0.5, 0.95] as const;
const ALIKE = 8;
/** The most shoots in a tuft. */
const FULL = 24;

interface Fill {
  readonly high: number;
  readonly rim: number;
  readonly under: number;
  readonly isLoose: boolean;
}

function fillPlan(
  draw: Draw,
  { high, rim, under, isLoose }: Fill,
): readonly Stroke[] {
  const { leaves } = sheet();
  const rowAt = (t: number): number => {
    if (draw() < 0.25 + 0.6 * rim) return R.lawn;
    return t < 0.32 ? under : TINT;
  };
  for (let i = 0; i < FULL; i++) {
    const a = draw() * ROUND;
    // Loose ones thin out toward the flowers.
    const t = ((i * 0.618 + draw() * 0.1) % 1) ** (isLoose ? 1.5 : 1);
    const k = lerp(0.35, 0.95, draw());
    const long = lerp(0.09, 0.17, draw()) * Math.min(1, 0.55 + high);
    const [x, , z] = level(draw, 0.12);
    const row = rowAt(t);
    const tone =
      lerp(lerp(-0.2, -0.13, rim), lerp(0.08, -0.02, rim), t) +
      0.07 * Math.cos(a) * SUNUP[0] +
      wobble(draw, 0.06);
    leaf(leaves, {
      p: [x, high * t * 0.8, z],
      dir: [Math.cos(a) * k, 1, Math.sin(a) * k],
      long: long * lerp(1.15, 0.85, t),
      wide: long * lerp(0.24, 0.17, t),
      row,
      tone,
      face: 0.6,
      mark: draw() < 0.3 ? MARK.leaves : MARK.streak,
      keep: TRUE,
    });
  }
  return leaves.all;
}

export interface Shoots {
  readonly x: number;
  readonly z: number;
  readonly high: number;
  readonly n: number;
  /** The ramps of its leaves and of those at the ground. */
  readonly row?: number;
  readonly under?: number;
  /** Whether lawn shows between them. */
  readonly isLoose?: boolean;
  /** How near the rim of the planting they stand, 0 to 1. */
  readonly rim?: number;
  /** The share in the color of tall grass. */
  readonly ripe?: number;
}
const SHOOTS = {
  row: R.leaf,
  under: R.deep,
  isLoose: false,
  rim: 0,
  ripe: 0,
} as const;

/** Upright leaves and shoots that fill the lower half of a planting, dark at the ground and lighter where they reach the sun. */
export function shoots(
  { planter, draw, care }: Flowering,
  asked: Shoots,
): void {
  const { x, z, high, n, row, under, isLoose, rim, ripe } = {
    ...SHOOTS,
    ...asked,
  };
  const tall = nearest(FILLS, high);
  const edge = nearest(RIMS, rim);
  const key = `shoots:${isLoose ? "loose" : "close"}:${under}`;
  const fill = {
    high: FILLS[tall] as number,
    rim: RIMS[edge] as number,
    under,
    isLoose,
  };
  const few = run((tall * RIMS.length + edge) * ALIKE, ALIKE);
  const many = Math.ceil(n / FULL);
  const dry = 0.2 * care.dry;
  const share = dry + (1 - dry) * ripe;
  for (let i = 0; i < many; i++) {
    const [dx, , dz] = many > 1 ? level(draw, 0.06) : [0, 0, 0];
    const p: Vec3 = [x + dx, -0.02, z + dz];
    const turn = yawed(wobble(draw, 2));
    const variant = planter.unlike(key, p, few, draw, 0.3, turn);
    const strokes = plan(key, variant, (own) => fillPlan(own, fill));
    const isRipe = ripe > draw() * (ripe + dry);
    planter.sow(key, variant, strokes, {
      bag: "leaves",
      p,
      turn,
      size: high / fill.high,
      full: n / many / FULL,
      row,
      into: isRipe ? R.wild : oneOf([R.moss, R.wild, R.moss, R.bark], draw),
      share,
      tone: 0.12 * (noise(x * 5, z * 5) - 0.5) - 0.06 * share,
      ...lit(0.35),
    });
  }
}
