import {
  type Vec3,
  add,
  clamp,
  dot,
  lerp,
  mix,
  oneOf,
  scale,
  smooth,
  sub,
} from "@gaia/numbers";
import { type Draw, about, gapOf, strayed, wobble } from "../beds/chance.ts";
import { R, SUNUP } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { TINT } from "../paint/paint.ts";
import { normalized } from "../paint/turns.ts";
import type { Bough } from "./boughs.ts";
import {
  type Grown,
  type Growing,
  type Hue,
  type Temper,
  finished,
  grownBy,
  polar,
} from "./growing.ts";
import { type Stroke, lit, nearest, plan, run, sheet, yawed } from "./sow.ts";
import { ROUND, TRUE, anyWay, arch, leaf, placeOn, runOn } from "./strokes.ts";

/** How a whip bows and how far it leans, by where it stands. One that sets out low is bent most by its own weight, and one in the heart of the bush hardly at all. */
const BOWS = {
  heart: { at: 0, sag: 1.45, lean: 0.17 },
  crown: { at: 1, sag: 2.15, lean: 0.36 },
  skirt: { at: 2, sag: 2.8, lean: 0.88 },
  fallen: { at: 3, sag: 0.8, lean: 1.1 },
} as const;
type Bow = (typeof BOWS)[keyof typeof BOWS];
const EVERY_BOW = Object.values(BOWS);

/** How far a whip faces the sun. */
const SIDES = [0.2, 0.5, 0.8] as const;
const ALIKE = 10;

/** One whip a meter long: its leaves and flowers, and what is left of it when it has died. */
interface Whip {
  readonly leaves: readonly Stroke[];
  readonly bloom: readonly Stroke[];
  readonly bare: readonly Stroke[];
}

/** A whip that leaves the origin toward x: five lengths of stem, then small leaves along it, and flowers on its outer half. */
function whipPlan(draw: Draw, variant: number, flowers: number): Whip {
  const { sag, lean } = EVERY_BOW[Math.floor(variant / 30)] as Bow;
  const side = SIDES[Math.floor(variant / ALIKE) % 3] as number;
  const way: Vec3 = [Math.sin(lean), Math.cos(lean), 0];
  const line = arch([0, 0, 0], way, 1, draw, {
    sag,
    steps: 5,
    crook: 0.05,
    floor: 0.02,
  });
  const { leaves, bloom, grass: bare } = sheet();
  const green = variant % 3 === 0 ? R.moss : R.leaf;
  for (let j = 0; j < 5; j++) {
    const t = (j + 0.5) / 5;
    const [from, to] = [line[j] as Vec3, line[j + 1] as Vec3];
    const stem = {
      p: mix(from, to, 0.5),
      n: SUNUP,
      dir: normalized(sub(to, from)),
      w: gapOf(to, from) * 0.66,
      mark: MARK.flat,
      face: 0.95,
      flex: 0.03 * t,
      seed: 0.5,
    };
    leaves.add({
      ...stem,
      h: 0.0165 * lerp(1.25, 0.6, t),
      row: t < 0.45 ? R.deep : green,
      tone: lerp(-0.25, 0.03, smooth(0, 0.7, t)) + 0.06 * (side - 0.5) * t,
    });
    bare.add({
      ...stem,
      h: 0.01 * lerp(1.25, 0.6, t),
      row: t < 0.7 ? R.bark : R.moss,
      tone: lerp(-0.22, -0.12, t),
    });
  }
  for (let i = 0; i < 32; i++) {
    // Shuffled, so a whip with fewer of them has fewer everywhere.
    const j = (i * 13) % 32;
    const t = lerp(0.16, 1, ((j + draw()) / 32) ** 0.85);
    const p = add(placeOn(line, t), strayed(draw, 0.036, 0.03, 0.036));
    const sun = clamp(
      0.62 * side +
        0.75 * p[1] -
        0.14 +
        0.12 * smooth(0.6, 1, t) +
        wobble(draw, 0.16),
    );
    const dir = add(runOn(line, t), scale(anyWay(draw), 0.7));
    // Each leaf and flower moves with the length of stem that carries it.
    const flex = (0.03 * (Math.min(4, Math.floor(t * 5)) + 0.5)) / 5;
    if (draw() < flowers * smooth(0.3, 0.55, t)) {
      // Each touch is a few small blooms in one dab, larger toward the middle of the whip.
      bloom.add({
        p,
        n: SUNUP,
        dir,
        w: 0.038 * lerp(1.1, 0.6, smooth(0.4, 1, t)),
        h: 0.026 * lerp(1.1, 0.7, t),
        mark: oneOf([MARK.blot, MARK.dots, MARK.birch], draw),
        row: TINT,
        tone: lerp(-0.3, 0.06, sun) + wobble(draw, 0.05),
        face: 0.6,
        seed: 0.5,
        flex,
      });
      continue;
    }
    leaf(leaves, {
      p,
      dir,
      long: lerp(0.036, 0.061, draw()),
      wide: 0.011,
      row: leafRow(sun),
      tone: lerp(-0.22, 0.07, sun) + wobble(draw, 0.04),
      flex,
      keep: TRUE,
    });
  }
  return { leaves: leaves.all, bloom: bloom.all, bare: bare.all };
}

function leafRow(sun: number): number {
  if (sun > 0.6) return R.leaf;
  return sun > 0.35 ? R.blue : R.deep;
}

/** How rich in flowers the whips of a plume are. */
const RICH = { key: "whip-rich", flowers: 0.8 } as const;
const POOR = { key: "whip-poor", flowers: 0.38 } as const;
const GREEN = { key: "whip-green", flowers: 0 } as const;
function richness(flowers: number): typeof RICH | typeof POOR | typeof GREEN {
  if (flowers > 0.6) return RICH;
  return flowers > 0 ? POOR : GREEN;
}

/** One of the roots the plumes leave, and how large it is against the others. */
interface Root {
  readonly p: Vec3;
  readonly size: number;
}

/** Whips that leave their root together. */
interface Plume {
  readonly root: Root;
  readonly a: number;
  readonly dir: Vec3;
  readonly bow: Bow;
  readonly long: number;
  /** How far it faces the sun. */
  readonly side: number;
  readonly isDying: boolean;
  readonly flowers: number;
}

function plumeOf(
  { draw, care }: Growing,
  root: Root,
  h: number,
  fall: number,
  [c, plumes]: readonly [c: number, of: number],
): Plume {
  const a = c * 2.4 + wobble(draw, 0.5);
  const out = Math.sqrt((c + 0.6) / plumes);
  // Nobody's broom splits and lies down on one side.
  const isDown = care.lean > 0.3 && draw() < care.lean * 0.55;
  const isDying = draw() < care.dry * (isDown ? 0.6 : 0.35);
  // The skirt hides the root.
  const isLow = out > 0.84;
  const flowers =
    draw() < 0.3 + 0.7 * care.bloom ? 0.85 * Math.min(1, care.bloom + 0.2) : 0;
  const lay = fall + wobble(draw, 1.5);
  const wide = isLow ? 1 : 0.85;
  const standing = (): Vec3 => [
    Math.cos(a) * out * wide,
    isLow ? lerp(0.5, 1.1, draw()) : 1.45,
    Math.sin(a) * out * wide,
  ];
  const dir: Vec3 = isDown
    ? [Math.cos(lay), 0.3 + 0.35 * draw(), Math.sin(lay)]
    : standing();
  const long =
    h *
    root.size *
    lerp(0.82, 1.14, draw()) *
    (isLow && !isDown ? 0.72 : lerp(0.8, 1.04, out));
  const to = dot([Math.cos(a) * out, 0.25, Math.sin(a) * out], SUNUP);
  return {
    root,
    a,
    dir: normalized(dir),
    bow: bowOf(isDown, isLow, out),
    long,
    side: smooth(-0.8, 0.9, to),
    isDying,
    flowers,
  };
}

function bowOf(isDown: boolean, isLow: boolean, out: number): Bow {
  if (isDown) return BOWS.fallen;
  if (isLow) return BOWS.skirt;
  return out < 0.42 ? BOWS.heart : BOWS.crown;
}

/** One whip of a plume, the `i`-th of so many. */
function whip(
  { planter, draw, weight }: Growing,
  plume: Plume,
  [i, each]: readonly [i: number, of: number],
  share: number,
  [row, near]: Hue,
): void {
  const { root, a, bow, side } = plume;
  const k = grownBy({ weight });
  const from = add(
    root.p,
    polar(a + wobble(draw, 1), 0.05 * k * draw(), -0.03),
  );
  const way = about(plume.dir, 0.3, draw);
  const long = plume.long * lerp(0.7, 1.12, draw());
  const isDead = plume.isDying && draw() < 0.85;
  // Of a dead plume a few bare twigs are left.
  if (isDead && i % 5 > 1) return;
  const sunny = nearest(SIDES, side + 0.3 * (i / each - 0.5));
  const few = run((bow.at * 3 + sunny) * ALIKE, ALIKE);
  const lean = Math.atan2(Math.hypot(way[0], way[2]), way[1]) - bow.lean;
  const at = {
    p: from,
    turn: yawed(Math.atan2(way[2], way[0]), clamp(lean, -0.35, 0.35)),
    size: long,
    mark: lerp(long, k / 0.72, 0.6),
    ...lit(0.4),
  };
  const stand = (key: string, flowers: number): readonly [number, Whip] => {
    const variant = planter.unlike(key, from, few, draw, 0.4, at.turn);
    return [
      variant,
      plan(key, variant, (own) => whipPlan(own, variant, flowers)),
    ];
  };
  if (isDead) {
    const [variant, { bare }] = stand("whip-bare", 0);
    planter.sow("whip-bare", variant, bare, { ...at, bag: "leaves" });
    return;
  }
  const { key, flowers } = richness(plume.flowers);
  const [variant, { leaves, bloom }] = stand(key, flowers);
  const full = Math.min(1, (share / 34) * lerp(0.85, 1.15, draw()));
  planter.sow(key, variant, leaves, { ...at, bag: "leaves", full });
  planter.sow(`${key}-bloom`, variant, bloom, {
    ...at,
    bag: "bloom",
    full,
    row,
    into: near,
    share: 0.22,
  });
}

const FLOWERS: Readonly<Record<Temper, Hue>> = {
  warm: [R.gold, R.sun],
  cool: [R.violet, R.rose],
  pale: [R.sun, R.daisy],
};
/** Plumes, whips in a plume and roots at each weight. */
const PLUMES = [11, 15, 20, 26, 36] as const;
const WHIPS = [8, 9, 9, 10, 10] as const;
const ROOTS = [1, 1, 2, 3, 4] as const;

/** Broom: a fountain of fine whips from one narrow root. They leave it in plumes, dark and close below, then arch over, droop, and flower along their outer half. */
export function broom(g: Growing): Grown {
  const { draw, w, n, weight, temper } = g;
  const h = w * lerp(0.95, 1.25, draw()) + 0.32;
  const [plumes, each] = [PLUMES[weight], WHIPS[weight]];
  const first = draw() * ROUND;
  const fall = draw() * ROUND;
  const roots = Array.from({ length: ROOTS[weight] }, (_, i): Root => {
    const o = i > 0 ? w * lerp(0.26, 0.42, draw()) : w * 0.08;
    return {
      p: polar(first + i * 2.4, o),
      size: i > 0 ? lerp(0.55, 0.82, draw()) : 1,
    };
  });
  const share = (n * 0.86) / (plumes * each);
  for (let c = 0; c < plumes; c++) {
    const root = roots[draw() < 0.45 ? 0 : c % roots.length] as Root;
    const plume = plumeOf(g, root, h, fall, [c, plumes]);
    for (let i = 0; i < each; i++) {
      whip(g, plume, [i, each], share, FLOWERS[temper]);
    }
  }
  const base = roots.map(({ p, size }): Bough => {
    const wide = w * 0.3 * size;
    return { c: p, r: [wide, 0.3, wide] };
  });
  const { radius } = finished(g, base, h, {
    canes: 0.4,
    foot: { creep: R.moss },
  });
  return { radius: Math.max(radius, w), height: h };
}
