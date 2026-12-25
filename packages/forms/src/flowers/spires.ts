// Tall spires: foxgloves, and the close columns of delphinium and lupin.

import {
  type Vec3,
  add,
  along,
  dot,
  lerp,
  oneOf,
  scale,
  smooth,
} from "@gaia/numbers";
import { type Draw, UP, level, wobble } from "../beds/chance.ts";
import type { Line } from "../lines.ts";
import { R, SUNUP } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { TINT } from "../paint/paint.ts";
import { normalized } from "../paint/turns.ts";
import { type Taker, lit, plan, sheet } from "../shrub/sow.ts";
import { TRUE, anyWay, leaf, placeOn, runOn } from "../shrub/strokes.ts";
import {
  type Flower,
  type Flowering,
  type Plan,
  Heights,
  type Stem,
  isGone,
  petal,
  ring,
  rosette,
  standAt,
  stem,
  swayAt,
} from "./stems.ts";

const STEPS = 4;
const FOXGLOVES = new Heights([0.6, 0.82, 1.06, 1.3], 12);

export function foxglove(of: Flowering, { x, z, high, row }: Flower): void {
  const { planter, draw, care } = of;
  const isDead = isGone(of);
  const key = isDead ? "foxglove-dry" : "foxglove";
  const at = standAt(of, x, z, 0.2);
  const { few, size } = FOXGLOVES.near(high);
  const variant = planter.unlike(key, at.p, few, draw, 2);
  const { leaves, bloom } = plan(key, variant, (own) =>
    foxglovePlan(own, FOXGLOVES.of(variant), isDead),
  );
  planter.sow(key, variant, leaves, {
    ...at,
    size,
    bag: "leaves",
    row: R.leaf,
    into: R.moss,
    share: care.dry * 0.5,
    ...lit(0.4),
  });
  planter.sow(`${key}-bells`, variant, bloom, {
    ...at,
    size,
    bag: "bloom",
    row: draw() < 0.2 ? R.daisy : row,
    tone: isDead ? 0 : wobble(draw, 0.14),
    ...lit(0.4),
  });
}

function foxglovePlan(draw: Draw, high: number, isDead: boolean): Plan {
  const { leaves, bloom } = sheet();
  const line = stem(leaves, draw, high, {
    ...(isDead
      ? { wide: 0.0056, row: R.bark, tone: -0.14 }
      : { wide: 0.008, tone: -0.08 }),
    k: 0.2,
    steps: STEPS,
  });
  const from = lerp(0.26, 0.36, draw());
  rosette(leaves, draw, 0.2 + 0.09 * high, 8, 0.36);
  for (let t = from, i = 0; t < 1; i++) {
    const u = (t - from) / (1 - from);
    const s = 0.05 * lerp(1, 0.3, u ** 1.3) * lerp(0.9, 1.1, draw());
    const out = ring(i * 2.4 + wobble(draw, 0.7));
    const at = { p: placeOn(line, t), out, s, u, flex: swayAt(t, STEPS) };
    const to = dot(normalized([out[0], 0.3, out[2]]), SUNUP);
    const tone = lerp(-0.17, 0.03, smooth(-0.7, 0.9, to)) + wobble(draw, 0.05);
    if (isDead) husk(bloom, draw, at);
    else bell(bloom, draw, at, tone);
    t += (s / high) * lerp(0.42, 0.6, u) * (isDead ? 1.4 : 1);
  }
  return { leaves: leaves.all, bloom: bloom.all };
}

/** Where a bell hangs: its place on the stem, the way out from it, its size, and how far up it is, 0 to 1. */
interface Hanging {
  readonly p: Vec3;
  readonly out: Vec3;
  readonly s: number;
  readonly u: number;
  readonly flex: number;
}

/** What a dead bell leaves on its stem, where it leaves anything. */
function husk(bloom: Taker, draw: Draw, { p, out, s, flex }: Hanging): void {
  if (draw() >= 0.8) return;
  petal(bloom, {
    p: along(p, out, s * 0.5),
    n: out,
    dir: [out[0], 0.6, out[2]],
    w: s * 0.42,
    h: s * 0.3,
    row: oneOf([R.bark, R.clay], draw),
    tone: -0.1 + wobble(draw, 0.1),
    face: 0.6,
    flex,
  });
}

/** One bell of a foxglove, or a bud near its tip. */
function bell(
  bloom: Taker,
  draw: Draw,
  { p, out, s, u, flex }: Hanging,
  tone: number,
): void {
  const look = { n: out, flex };
  if (u > 0.82) {
    petal(bloom, {
      ...look,
      p: along(p, out, s * 0.4),
      dir: out,
      w: s * 0.75,
      h: s * 0.6,
      row: draw() < (u - 0.75) * 4 ? R.lawn : TINT,
      tone: tone + 0.14,
    });
    return;
  }
  // The bell hangs out and down. Its lip is pale and its throat dark.
  const down = normalized([out[0] * 0.85, -0.55, out[2] * 0.85]);
  const middle = along(p, out, s * 0.35);
  const rim: Vec3 = [out[2], 0, -out[0]];
  petal(bloom, {
    ...look,
    p: along(middle, down, s * 0.35),
    dir: down,
    w: s * 0.85,
    h: s * 0.68,
    tone,
  });
  petal(bloom, {
    ...look,
    p: along(middle, down, s * 0.95),
    dir: rim,
    w: s * 0.74,
    h: s * 0.5,
    tone: tone + 0.2,
    lift: 0.005,
  });
  if (u >= 0.6) return;
  petal(bloom, {
    ...look,
    p: along(middle, down, s * 1.05),
    dir: rim,
    w: s * 0.36,
    h: s * 0.22,
    tone: tone - 0.2,
    lift: 0.009,
  });
}

const SPIRES = new Heights([0.32, 0.46, 0.64, 0.86, 1.08, 1.32], 8);

/** The columns there are in flower, how wide each is and how large its florets. */
const FULL = { key: "spire", wide: 0.052, big: 1 } as const;
const SLIM = { key: "spire-slim", wide: 0.03, big: 0.85 } as const;
/** All dead ones share one kind of part, however slim they were. */
const DRY = "spire-dry";

export interface Spire extends Flower {
  readonly near?: number;
  readonly isSlim?: boolean;
  /** Whether its florets have pale hearts. */
  readonly hasEyes: boolean;
}

/** A close column of florets, as of delphiniums and lupins. */
export function spire(
  of: Flowering,
  { x, z, high, row, near = row, isSlim = false, hasEyes }: Spire,
): void {
  const { planter, draw, care } = of;
  const isDead = isGone(of);
  const kind = isSlim ? SLIM : FULL;
  const key = isDead ? DRY : kind.key;
  const at = standAt(of, x, z);
  const { few, size } = SPIRES.near(high);
  const variant = planter.unlike(key, at.p, few, draw, 2);
  const { leaves, bloom, eyes } = plan(key, variant, (own) =>
    isDead
      ? drySpirePlan(own, SPIRES.of(variant))
      : spirePlan(own, SPIRES.of(variant), kind),
  );
  planter.sow(key, variant, leaves, {
    ...at,
    size,
    bag: "leaves",
    row: R.blue,
    into: R.moss,
    share: care.dry * 0.5,
    ...lit(0.4),
  });
  planter.sow(`${key}-bloom`, variant, bloom, {
    ...at,
    size,
    bag: "bloom",
    full: hasEyes ? 1 : 1 - eyes / bloom.length,
    row,
    into: near,
    share: near === row ? 0 : 0.2,
    tone: isDead ? 0 : wobble(draw, 0.12),
    ...lit(0.4),
  });
}

interface Spiring extends Plan {
  /** How many of its marks are pale hearts, which come last. */
  readonly eyes: number;
}

/** What a spire stands on: its stem, a rosette at its foot and a few leaves up to where its flowers begin. */
function footing(
  leaves: Taker,
  draw: Draw,
  high: number,
  look: Stem,
): { readonly line: Line; readonly from: number } {
  const line = stem(leaves, draw, high, { ...look, steps: STEPS });
  const from = lerp(0.3, 0.42, draw());
  rosette(leaves, draw, 0.17 + 0.09 * high, 8, 0.32);
  for (let i = 0; i < 6; i++) {
    leaf(leaves, {
      p: placeOn(line, lerp(0.1, from, i / 6)),
      dir: ring(i * 2.4 + draw(), 0.5),
      long: 0.13,
      wide: 0.05,
      row: i % 2 === 0 ? TINT : R.leaf,
      tone: -0.08 + wobble(draw, 0.08),
      mark: MARK.dab,
      keep: TRUE,
      flex: 0.004,
    });
  }
  return { line, from };
}

function drySpirePlan(draw: Draw, high: number): Spiring {
  const { leaves, bloom } = sheet();
  const look = { wide: 0.0056, row: R.bark, tone: -0.14 };
  const { line, from } = footing(leaves, draw, high, look);
  const count = Math.round(high * (1 - from) * 62);
  for (let i = 0; i < count * 0.4; i++) {
    const t = lerp(from, 1, draw());
    petal(bloom, {
      p: add(placeOn(line, t), level(draw, FULL.wide)),
      n: SUNUP,
      dir: UP,
      w: 0.015,
      h: 0.011,
      row: oneOf([R.bark, R.soil, R.clay], draw),
      tone: -0.08 + wobble(draw, 0.12),
      face: 0.7,
      flex: swayAt(t, STEPS),
    });
  }
  return { leaves: leaves.all, bloom: bloom.all, eyes: 0 };
}

function spirePlan(
  draw: Draw,
  high: number,
  { wide, big }: typeof FULL | typeof SLIM,
): Spiring {
  const { leaves, bloom, grass: eyes } = sheet();
  const look = { wide: 0.008, row: R.leaf, tone: -0.08 };
  const { line, from } = footing(leaves, draw, high, look);
  const long = high * (1 - from);
  const count = Math.round((long * 62) / big);
  for (let i = 0; i < long * 14; i++) {
    const t = (i + 0.5) / (long * 14);
    const up = lerp(from, 0.95, t);
    petal(bloom, {
      p: placeOn(line, up),
      n: SUNUP,
      dir: runOn(line, 0.7),
      w: 0.045,
      h: wide * lerp(0.85, 0.35, t),
      mark: MARK.blot,
      tone: -0.13 + 0.08 * t,
      face: 0.95,
      flex: swayAt(up, STEPS),
    });
  }
  for (let i = 0; i < count; i++) {
    const t = (i + draw()) / count;
    const up = lerp(from, 1, t);
    const o = wide * (1 - t) ** 0.6 * lerp(0.75, 1.15, draw());
    const n = normalized(ring(i * 2.4 + wobble(draw, 0.6), 0.35));
    const s = 0.023 * big * lerp(1.1, 0.5, t) * lerp(0.8, 1.2, draw());
    const p = add(placeOn(line, up), scale([n[0], 0, n[2]], o));
    const flex = swayAt(up, STEPS);
    petal(bloom, {
      p,
      n,
      dir: anyWay(draw),
      w: s,
      h: s * 0.85,
      mark: draw() < 0.5 ? MARK.petal : MARK.clump,
      row: t > 0.93 ? R.lawn : TINT,
      tone:
        lerp(-0.16, 0.08, smooth(-0.6, 0.9, dot(n, SUNUP))) +
        0.05 * t +
        wobble(draw, 0.05),
      lift: 0.006 * draw(),
      flex,
    });
    if (i % 4 > 0) continue;
    petal(eyes, {
      p,
      n,
      dir: anyWay(draw),
      w: s * 0.32,
      h: s * 0.3,
      row: R.daisy,
      tone: 0,
      lift: 0.016,
      flex,
    });
  }
  return {
    leaves: leaves.all,
    bloom: [...bloom.all, ...eyes.all],
    eyes: eyes.all.length,
  };
}
