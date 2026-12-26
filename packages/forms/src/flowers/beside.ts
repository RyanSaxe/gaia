// Flowers of water, wood and kitchen garden: lavender, irises, bluebells and the
// great lilies.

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
import { type Draw, UP, calm, level, wobble } from "../beds/chance.ts";
import type { Line } from "../lines.ts";
import { R, SUNUP } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { TINT } from "../paint/paint.ts";
import { normalized } from "../paint/turns.ts";
import { straps } from "../shrub/low.ts";
import {
  type Stroke,
  type Taker,
  facing,
  lit,
  placedAt,
  plan,
  run,
  shareOf,
  sheet,
  yawed,
} from "../shrub/sow.ts";
import { ROUND, TRUE, leaf, placeOn } from "../shrub/strokes.ts";
import {
  type Flower,
  type Flowering,
  type Plan,
  Heights,
  SWAY,
  dab,
  deadRow,
  isGone,
  lengths,
  petal,
  ring,
  standAt,
  stem,
  swayAt,
} from "./stems.ts";

/** How far gone a cushion of lavender is: the share of its wands that are dead and that are open, and how far it has fallen open. */
const GONE = [
  { seed: 0, open: 1, lean: 0.1 },
  { seed: 0.35, open: 0.62, lean: 0.35 },
  { seed: 0.7, open: 0.45, lean: 0.8 },
] as const;
const WANDS = 38;
const CUSHIONS = run(0, 20);

/** A cushion a meter tall. */
function wandsPlan(
  draw: Draw,
  { seed, open, lean }: (typeof GONE)[number],
): Plan {
  const { leaves, bloom } = sheet();
  const wide = 0.62 + 0.4 * lean;
  for (let i = 0; i < WANDS; i++) {
    const a = i * 2.4 + draw();
    const o = Math.sqrt((i + 0.5) / WANDS);
    const isDead = draw() < seed;
    const long = lerp(0.85, 1.2, draw()) * lerp(1.05, 0.85, o);
    const [x, z] = [Math.cos(a) * o, Math.sin(a) * o];
    const way = normalized([x * wide, 1, z * wide]);
    const p: Vec3 = [x * 0.3, 0, z * 0.3];
    const sun = smooth(-0.7, 0.9, dot([x, 0.4, z], SUNUP));
    const sere = (): number => (draw() < 0.5 ? R.straw : R.bark);
    leaves.add({
      p: along(p, way, long * 0.45),
      n: UP,
      dir: way,
      w: long * 0.42,
      h: 0.018,
      mark: MARK.flat,
      row: isDead ? sere() : R.blue,
      tone: (isDead ? -0.12 : -0.04) + wobble(draw, 0.1),
      face: 0.95,
      seed: 0.5,
      flex: SWAY,
    });
    if (i % 5 > 0) cushionLeaf(leaves, draw, seed);
    if (!isDead && draw() > open + 0.25) continue;
    for (let j = 0; j < 5; j++) {
      const up = along(p, way, long * lerp(0.66, 1.03, j / 4));
      petal(bloom, {
        p: add(up, level(draw, 0.024)),
        n: SUNUP,
        dir: way,
        w: 0.055,
        h: 0.034 * lerp(1.15, 0.7, j / 4),
        mark: MARK.blot,
        row: isDead ? R.bark : TINT,
        tone:
          (isDead ? lerp(-0.12, 0.02, sun) : lerp(-0.23, -0.02, sun)) +
          0.05 * (j / 4) +
          wobble(draw, 0.05),
        face: 0.85,
      });
    }
  }
  return { leaves: leaves.all, bloom: bloom.all };
}

function cushionLeaf(leaves: Taker, draw: Draw, seed: number): void {
  const a = draw() * ROUND;
  const e = 0.42 * Math.sqrt(draw());
  const green = (): number => (draw() < 0.7 ? R.blue : R.deep);
  leaf(leaves, {
    p: [Math.cos(a) * e, 0.04, Math.sin(a) * e],
    dir: ring(a, lerp(0.8, 2.4, draw())),
    long: lerp(0.3, 0.55, draw()),
    wide: 0.034,
    row: draw() < seed * 0.5 ? R.straw : green(),
    tone: lerp(-0.13, 0.08, draw()),
    face: 0.6,
    keep: TRUE,
  });
}

/** Lavender and catmint: gray-green cushions under a brush of wands. */
export function wands(
  { planter, draw, care }: Flowering,
  { x, z, high, row }: Flower,
  n = WANDS,
): void {
  const old = Number(care.seed >= 0.2) + Number(care.seed >= 0.5);
  const key = `wands:${old}`;
  const p: Vec3 = [x, 0, z];
  const variant = planter.unlike(key, p, CUSHIONS, draw, 2);
  const { leaves, bloom } = plan(key, variant, (own) =>
    wandsPlan(own, GONE[old] as (typeof GONE)[number]),
  );
  const at = {
    p,
    turn: yawed(wobble(draw, 0.8)),
    size: high,
    full: Math.min(1, n / WANDS),
  };
  planter.sow(key, variant, leaves, { ...at, bag: "leaves", ...lit(0.38) });
  planter.sow(`${key}-bloom`, variant, bloom, {
    ...at,
    bag: "bloom",
    row,
    ...lit(0.5),
  });
}

const STEMS = run(0, 32);
const STEM = 0.7;
const IRISES = run(0, 48);

/** Three petals up and three hanging. */
function irisPlan(draw: Draw): readonly Stroke[] {
  const { bloom } = sheet();
  const first = draw() * ROUND;
  for (let k = 0; k < 3; k++) {
    const o = ring(first + k * 2.094);
    const e = ring(first + 1.05 + k * 2.094);
    const sun = smooth(-0.8, 0.9, dot([o[0], 0.3, o[2]], SUNUP));
    // Falls: broad tongues that curl out and down, with a gold beard.
    petal(bloom, {
      p: add(scale(o, 0.62), [0, -0.05, 0]),
      n: normalized([o[0], 0.8, o[2]]),
      dir: [o[0], 0.1, o[2]],
      w: 0.6,
      h: 0.44,
      tone: lerp(-0.12, 0.05, sun),
      face: 0.4,
    });
    petal(bloom, {
      p: add(scale(o, 1.05), [0, -0.5, 0]),
      n: normalized([o[0], 0.3, o[2]]),
      dir: [o[0] * 0.5, -1, o[2] * 0.5],
      w: 0.62,
      h: 0.52,
      tone: lerp(-0.2, -0.03, sun),
      face: 0.45,
      lift: 0.08,
    });
    petal(bloom, {
      p: add(scale(o, 0.55), [0, 0.1, 0]),
      n: UP,
      dir: o,
      w: 0.24,
      h: 0.09,
      row: R.gold,
      tone: 0.02,
      face: 0.4,
      lift: 0.27,
    });
    petal(bloom, {
      p: add(scale(e, 0.24), [0, 0.6, 0]),
      n: normalized([e[0], 0.4, e[2]]),
      dir: [e[0] * 0.35, 1, e[2] * 0.35],
      w: 0.72,
      h: 0.48,
      tone: lerp(-0.05, 0.13, smooth(-0.8, 0.9, dot(e, SUNUP))),
      face: 0.5,
      near: true,
    });
  }
  return bloom.all;
}

/** A bearded iris: a fan of swords and one or two stems. */
export function iris(
  of: Flowering,
  { x, z, high, row, near = row }: Flower & { readonly near?: number },
): void {
  const { planter, draw, care } = of;
  straps(planter, draw, {
    x,
    z,
    long: high * 0.86,
    n: 9,
    isStiff: true,
    wide: 0.022,
    row: R.blue,
    dry: care.dry * 0.5,
  });
  const count = draw() < 0.5 ? 2 : 1;
  for (let i = 0; i < count; i++) {
    const isDead = isGone(of);
    const px = x + wobble(draw, 0.08);
    const pz = z + wobble(draw, 0.08);
    const size = (high * lerp(0.86, 1.12, draw())) / STEM;
    const at = { ...standAt(of, px, pz, 0.14, true), size };
    const variant = planter.unlike("stem", at.p, STEMS, draw, 1);
    const { strokes, line } = plan("stem", variant, (own) => {
      const { leaves } = sheet();
      const grown = stem(leaves, own, STEM, { k: 0.14 });
      return { strokes: leaves.all, line: grown };
    });
    planter.sow("stem", variant, strokes, {
      ...at,
      bag: "leaves",
      row: isDead ? deadRow(draw) : R.leaf,
      tone: isDead ? -0.14 : -0.08,
      ...lit(0.5),
    });
    const top = placedAt(placeOn(line, 1), at);
    if (isDead) {
      dab(of, {
        p: top,
        n: calm(SUNUP),
        dir: UP,
        w: 0.034,
        h: 0.018,
        row: R.bark,
        tone: -0.08,
        face: 0.8,
      });
      continue;
    }
    irisHead(of, top, 1, [row, near]);
    const off = scale(ring(draw() * ROUND), 0.04);
    const second = add(placedAt(placeOn(line, 1 - 0.2), at), off);
    if (draw() >= 0.45) {
      irisHead(of, second, 0.8, [row, near]);
      continue;
    }
    // A bud.
    dab(of, {
      p: add(second, [0, 0.03, 0]),
      n: calm(SUNUP),
      dir: UP,
      w: 0.042,
      h: 0.017,
      mark: MARK.streak,
      row,
      tone: wobble(draw, 0.1) - 0.12,
      face: 0.9,
    });
  }
}

function irisHead(
  { planter, draw }: Flowering,
  p: Vec3,
  large: number,
  [row, near]: readonly [row: number, near: number],
): void {
  const variant = planter.unlike("iris", p, IRISES, draw, 1);
  planter.sow("iris", variant, plan("iris", variant, irisPlan), {
    bag: "bloom",
    p,
    turn: yawed(wobble(draw, 0.6)),
    size: 0.052 * lerp(0.85, 1.15, draw()) * large,
    row,
    into: near,
    share: shareOf(3, 12),
    tone: wobble(draw, 0.1),
    ...lit(0.4),
  });
}

const BELLS = new Heights([0.2, 0.3, 0.43, 0.6], 12);
/** Too short to turn a mark, so a bell stands upright on the picture. */
const HANG: Vec3 = [0, 0.01, 0];

/** The stem rises, then bows over at its tip. */
function bluebellPlan(draw: Draw, high: number): Plan {
  const { leaves, bloom } = sheet();
  const bow = lerp(0.24, 0.36, draw());
  const steps = 6;
  const line = Array.from({ length: steps + 1 }, (_, i): Vec3 => {
    const t = i / steps;
    return [high * bow * t ** 3, high * (t - 0.42 * t ** 4), 0];
  });
  lengths(leaves, line, {
    thick: (share) => 0.0176 * share,
    row: TINT,
    tone: -0.1,
  });
  // Bells hang clear of each other along the bow, each from its own side of the stem, so the stem shows between them.
  for (let i = 0; i < 9; i++) {
    const t = lerp(0.5, 1, i / 8);
    const s = 0.0205 * lerp(1.12, 0.68, i / 8) * lerp(0.9, 1.1, draw());
    const side = i % 2 === 0 ? -1 : 1;
    petal(bloom, {
      p: add(placeOn(line, t), [0.008, -s * 0.95, 0.017 * side]),
      n: normalized([1, 0.3, 0]),
      dir: HANG,
      w: s * 0.8,
      h: s,
      mark: MARK.blot2,
      tone:
        lerp(-0.14, 0.03, i / 8) +
        (side > 0 ? 0.05 : -0.03) +
        wobble(draw, 0.05),
      face: 0.9,
      flex: swayAt(t, steps),
    });
  }
  return { leaves: leaves.all, bloom: bloom.all };
}

/** Every head of a drift of bluebells nods about the same way. */
export function bluebell(of: Flowering, { x, z, high, row }: Flower): void {
  const { planter, draw, care } = of;
  const fan = { x, z, long: high * 0.95, n: 6, wide: 0.013, dry: care.dry };
  straps(planter, draw, fan);
  const isDead = isGone(of);
  const p: Vec3 = [x, -0.02, z];
  const { few, size } = BELLS.near(high * lerp(1.05, 1.45, draw()));
  const variant = planter.unlike("bluebell", p, few, draw, 1);
  const { leaves, bloom } = plan("bluebell", variant, (own) =>
    bluebellPlan(own, BELLS.of(variant)),
  );
  const at = { p, turn: yawed(0.9 + wobble(draw, 1.4)), size };
  planter.sow("bluebell", variant, leaves, {
    ...at,
    bag: "leaves",
    row: isDead ? R.moss : R.leaf,
    ...lit(0.5),
  });
  planter.sow("bluebell-bells", variant, bloom, {
    ...at,
    bag: "bloom",
    mark: size * (isDead ? 0.55 : 1),
    row: isDead ? R.bark : row,
    ...lit(0.4),
  });
}

const LILIES = new Heights([0.62, 0.86, 1.1, 1.35], 10);
/** The ways a trumpet can look. */
const WAYS = Array.from({ length: 48 }, (_, i) =>
  normalized([
    Math.cos(i * 2.4),
    lerp(0, 0.6, (i * 0.618) % 1),
    Math.sin(i * 2.4),
  ]),
);

/** Long dark arching leaves up a strong stem, and pointed buds at its tip. */
function lilyPlan(
  draw: Draw,
  high: number,
  isDead: boolean,
): Plan & { readonly line: Line } {
  const { leaves, bloom } = sheet();
  const line = stem(leaves, draw, high, {
    ...(isDead
      ? { wide: 0.0077, row: R.bark, tone: -0.14 }
      : { wide: 0.011, row: R.leaf, tone: -0.08 }),
    k: 0.22,
    steps: 5,
  });
  const count = Math.round(11 + 5 * high);
  for (let i = 0; i < count; i++) {
    const t = lerp(0.04, 0.74, i / count);
    const out = ring(i * 2.4 + wobble(draw, 0.5));
    const long =
      lerp(0.36, 0.2, t) *
      lerp(0.85, 1.2, draw()) *
      Math.min(1.25, high + 0.25);
    const p = placeOn(line, t);
    const to = dot(normalized([out[0], 0.5, out[2]]), SUNUP);
    const sun = smooth(-0.8, 0.9, to);
    const row = sun > 0.55 ? R.leaf : TINT;
    const tone = lerp(-0.13, 0.03, sun) + wobble(draw, 0.05);
    const way = normalized([out[0], lerp(0.55, 1.1, t), out[2]]);
    const look = { row, face: 0.4, keep: TRUE };
    leaf(leaves, {
      ...look,
      p,
      dir: way,
      long: long * 0.62,
      wide: long * 0.24,
      tone: tone - 0.05,
      mark: MARK.dab,
    });
    leaf(leaves, {
      ...look,
      p: along(p, way, long * 0.45),
      dir: normalized([out[0], 0.05 - 0.4 * draw(), out[2]]),
      long: long * 0.7,
      wide: long * 0.24,
      tone: tone + 0.04,
      lift: 0.006,
    });
    leaf(leaves, {
      ...look,
      p: along(p, way, long * 0.12),
      dir: way,
      long: long * 0.5,
      wide: long * 0.05,
      tone: tone + 0.06,
      lift: 0.01,
    });
  }
  for (let i = 0; i < (isDead ? 2 : 4); i++) {
    const a = i * 2.4 + draw();
    const way = normalized([Math.cos(a) * 0.45, 1, Math.sin(a) * 0.45]);
    const s = isDead ? 0.03 : lerp(0.06, 0.1, draw());
    const p = placeOn(line, 1 - 0.05 * i);
    const look = { n: SUNUP, dir: way, mark: MARK.streak, face: 0.85 };
    petal(bloom, {
      ...look,
      p: along(p, way, s * 0.8),
      w: s * 0.9,
      h: s * 0.56,
      row: isDead ? R.straw : R.rose,
      tone: -0.14 + wobble(draw, 0.06),
    });
    if (isDead) continue;
    petal(bloom, {
      ...look,
      p: add(along(p, way, s * 0.75), [
        SUNUP[0] * s * 0.12,
        0,
        SUNUP[2] * s * 0.12,
      ]),
      w: s * 0.6,
      h: s * 0.16,
      row: R.rose,
      tone: 0.04,
      lift: 0.006,
    });
  }
  return { leaves: leaves.all, bloom: bloom.all, line };
}

/** A trumpet a meter long: a dusky tube, then six broad petals that overlap, darkest in the throat, with rims that roll back into the light. */
function trumpetPlan(draw: Draw, d: Vec3): readonly Stroke[] {
  const { bloom } = sheet();
  const u = normalized(cross(d, UP));
  const w = cross(u, d);
  petal(bloom, {
    p: scale(d, 0.28),
    n: UP,
    dir: d,
    w: 0.46,
    h: 0.22,
    tone: -0.12,
    near: true,
  });
  const throat = scale(d, 0.42);
  for (const back of [1, 0]) {
    for (let k = 0; k < 3; k++) {
      const a = k * 2.094 + back * 1.047 + wobble(draw, 0.3);
      const e = along(scale(u, Math.cos(a)), w, Math.sin(a));
      const out = normalized(along(scale(d, 0.55), e, 0.9));
      const n = normalized(along(d, e, -0.3));
      const big = back > 0 ? 1.05 : 1;
      const tone =
        lerp(-0.13, 0.02, smooth(-0.8, 0.9, dot(e, SUNUP))) -
        0.05 * back +
        wobble(draw, 0.03);
      const [low, rim, rib] = back > 0 ? [0, 0.02, 0.028] : [0.04, 0.07, 0.09];
      petal(bloom, {
        p: along(throat, out, 0.42),
        n,
        dir: out,
        w: 0.54 * big,
        h: 0.47 * big,
        tone: tone - 0.06,
        face: 0.35,
        lift: low,
      });
      petal(bloom, {
        p: along(along(throat, out, 0.6), d, -0.03),
        n,
        dir: along(out, [-e[2], e[0], e[1]], 0.3),
        w: 0.36 * big,
        h: 0.37 * big,
        tone: tone + 0.05,
        face: 0.35,
        lift: rim,
      });
      petal(bloom, {
        p: along(throat, out, 0.3),
        n,
        dir: out,
        w: 0.3,
        h: 0.07,
        mark: MARK.streak,
        tone: tone - 0.13,
        face: 0.35,
        lift: rib,
        near: true,
      });
    }
  }
  petal(bloom, {
    p: scale(d, 0.52),
    n: UP,
    dir: u,
    w: 0.19,
    h: 0.16,
    tone: -0.2,
    face: 0.35,
    lift: 0.1,
    near: true,
  });
  return bloom.all;
}

/** A great lily: one to three dusky trumpets seen from the side, and pointed buds above them. */
export function lily(of: Flowering, { x, z, high, row }: Flower): void {
  const { planter, draw, care } = of;
  const isDead = isGone(of);
  const key = isDead ? "lily-dry" : "lily";
  const standing = standAt(of, x, z, 0.22);
  const { few, size } = LILIES.near(high);
  const at = { ...standing, size };
  const variant = planter.unlike(key, at.p, few, draw, 2);
  const { leaves, bloom, line } = plan(key, variant, (own) =>
    lilyPlan(own, LILIES.of(variant), isDead),
  );
  planter.sow(key, variant, leaves, {
    ...at,
    bag: "leaves",
    row: R.canna,
    into: oneOf([R.moss, R.moss, R.bark], draw),
    share: 0.03 + care.dry * 0.6,
    ...lit(0.35),
  });
  planter.sow(`${key}-buds`, variant, bloom, {
    ...at,
    bag: "bloom",
    full: isDead ? 1 : 0.5 + 0.5 * care.bloom,
    ...lit(0.5),
  });
  // The petals pale toward rose, and the throat stays dusky.
  const outer = row === R.lily ? R.rose : row;
  const count = isDead ? 0 : 1 + Math.round(1.7 * draw() * care.bloom);
  for (let i = 0; i < count; i++) {
    const a = draw() * ROUND;
    const d = normalized([
      Math.cos(a) + SUNUP[0] * 0.4,
      lerp(0.05, 0.5, draw()),
      Math.sin(a) + SUNUP[2] * 0.4,
    ]);
    const p = along(placedAt(placeOn(line, 0.97 - 0.13 * i), at), d, 0.03);
    const own = planter.unlike("trumpet", p, facing(WAYS, d, 4), draw, 2);
    const way = WAYS[own] as Vec3;
    const strokes = plan("trumpet", own, (each) => trumpetPlan(each, way));
    planter.sow("trumpet", own, strokes, {
      bag: "bloom",
      p,
      turn: yawed(a - Math.atan2(way[2], way[0])),
      size: 0.145 * lerp(0.85, 1.15, draw()),
      row: outer,
      into: row,
      share: shareOf(8, 20),
      ...lit(0.5),
    });
  }
}
