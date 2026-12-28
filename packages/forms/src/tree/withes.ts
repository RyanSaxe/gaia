// Withes: the long shoots of a willow, that hang almost to the grass.

import {
  TAU,
  type Vec3,
  add,
  along,
  drawsFrom,
  lerp,
  mix,
  oneOf,
  scale,
  sub,
} from "@gaia/numbers";
import { type Draw, UP } from "../beds/chance.ts";
import { R, SUN } from "../paint/light.ts";
import { MARK, type Mark } from "../paint/marks.ts";
import { TINT } from "../paint/paint.ts";
import { normalized } from "../paint/turns.ts";
import { anyVariant, laidAlong } from "./faces.ts";
import type { Growth } from "./growth.ts";
import { strand } from "./twigs.ts";

const WITHE = 48;
const CURTAIN = 18;
/** How many marks of a curtain are the long strokes before its shade. */
const FRONT = 11;

/** The line of a withe one unit long that hangs from the origin and swings out along x. */
const hang = (t: number): Vec3 => {
  const a = Math.min(1, t * 1.25);
  return [0.16 * a * (2 - a), -t, 0];
};

interface Hanging {
  readonly p: Vec3;
  /** The way it swings out. */
  readonly out: Vec3;
  readonly long: number;
  readonly size: number;
  readonly light: Vec3;
  readonly row: number;
  readonly tone: number;
}

/** Where a hanging part goes, and how it takes the light. */
const hung = ({ out, size, long, ...at }: Hanging) =>
  ({
    ...at,
    bag: "canopy",
    turn: laidAlong(out, UP),
    size: long,
    mark: size,
    own: 0,
  }) as const;

function leafOf(draw: Draw, i: number): Mark {
  const t = 0.99 * ((i + draw()) / WITHE) ** 0.95;
  const e = i % 2 === 0 ? -1 : 1;
  const q = (0.066 + 0.034 * draw()) * (1 - 0.45 * t);
  const way = normalized(
    sub(hang(Math.min(1, t + 0.05)), hang(Math.max(0, t - 0.05))),
  );
  const p = along(hang(t), way, 0.3 * q);
  const off = (): number => (e * 0.35 + 0.5 * (draw() - 0.5)) * q * 0.4;
  return {
    p: [p[0] + off(), p[1], off()],
    n: [0, 0, 0],
    dir: [
      way[0] + e * 0.3 + (draw() - 0.5) * 0.3,
      way[1],
      e * 0.3 + (draw() - 0.5) * 0.3,
    ],
    w: q * 1.65,
    h: q * 0.58,
    mark: oneOf([MARK.leaves, MARK.streak, MARK.leaves, MARK.birch], draw),
    row: TINT,
    tone: 0.05 * (0.5 - t) + (draw() - 0.5) * 0.02,
    face: 0.65,
    seed: draw(),
    flex: 0.02 + 0.09 * t,
  };
}

/** The leaves of one long withe. They hang by turns from both sides of it and touch it, down to its very tip. */
function withe(
  { planter }: Growth,
  draw: Draw,
  count: number,
  at: Hanging,
): void {
  planter.paint.part(
    "withe",
    anyVariant(draw),
    (marks, own) => {
      for (let i = 0; i < WITHE; i++) marks.add(leafOf(own, i));
    },
    { ...hung(at), full: Math.min(1, count / WITHE) },
  );
}

/** A broad ragged dab of the shade behind a curtain. */
function behind(draw: Draw, i: number): Mark {
  const t = 0.1 + (0.8 * (i - FRONT + draw())) / 7;
  const wide = 1 - 0.18 * t;
  return {
    p: add(hang(t), [-0.018 - 0.018 * draw(), 0, (draw() - 0.5) * 0.036]),
    n: [0, 0, 0],
    dir: [0.2 * (draw() - 0.5), -1, 0.2 * (draw() - 0.5)],
    w: 0.3 * wide * (0.8 + 0.4 * draw()),
    h: 0.13 * wide,
    mark: oneOf([MARK.ragged, MARK.leaves, MARK.birch], draw),
    row: TINT,
    tone: -0.06 + 0.05 * (0.5 - t),
    face: 0.7,
    seed: draw(),
    flex: 0.02 + 0.07 * t,
  };
}

/** A long quiet stroke down the middle of a curtain. */
function before(draw: Draw, i: number): Mark {
  const t = 0.16 + (0.72 * (i + draw())) / FRONT;
  const q = 1 - 0.35 * t;
  return {
    p: add(hang(t), [(draw() - 0.5) * 0.024, 0, (draw() - 0.5) * 0.024]),
    n: [0, 0, 0],
    dir: [0.12, -1, 0],
    w: 0.2 * q * 1.25,
    h: 0.082 * q,
    mark: oneOf([MARK.ragged, MARK.streak, MARK.birch], draw),
    row: TINT,
    tone: -0.035 + 0.05 * (0.5 - t),
    face: 0.7,
    seed: draw(),
    flex: 0.02 + 0.07 * t,
  };
}

/** Quiet strokes and the shade behind them, so a lock of withes hangs whole from far away. */
function curtain({ planter }: Growth, draw: Draw, at: Hanging): void {
  planter.paint.part(
    "curtain",
    anyVariant(draw),
    (marks, own) => {
      for (let i = 0; i < CURTAIN; i++) {
        marks.add(i < FRONT ? before(own, i) : behind(own, i));
      }
    },
    hung(at),
  );
}

interface Lock {
  /** Where it hangs from, the way it swings out, and how long it is. */
  readonly top: Vec3;
  readonly out: Vec3;
  readonly long: number;
  /** About how many leaves it has. */
  readonly n: number;
  readonly seed: number;
  /** The ramp of its shaded leaves. */
  readonly under: number;
  readonly tone: number;
  /** How much of the sun it has, 0 to 1. */
  readonly sun: number;
  readonly size: number;
  readonly wide: number;
}

/** Withes that hang from about one place and share one light. */
export function lock(
  of: Growth,
  { top, out, long, n, seed, under, tone, sun, size, wide }: Lock,
): void {
  const draw = drawsFrom(seed);
  const withes = Math.max(3, Math.round(n / 42));
  const value = tone + lerp(-0.18, 0.12, sun) + (draw() - 0.5) * 0.03;
  const light = normalized([
    out[0] * 0.6 + SUN[0] * 0.4,
    0.5,
    out[2] * 0.6 + SUN[2] * 0.4,
  ]);
  const k = Math.sqrt(size);
  const side: Vec3 = [-out[2], 0, out[0]];
  const spread = Math.min(wide, 0.12);
  for (let w = 0; w < withes; w++) {
    const a = draw() * TAU;
    const ring: Vec3 = [Math.cos(a), 0, Math.sin(a)];
    const p = w === 0 ? top : add(top, scale(ring, spread * Math.sqrt(draw())));
    const l = long * (0.7 + 0.32 * draw());
    const line = [0, 0.2, 0.48, 0.75, 1].map((t) => {
      const [x, y] = hang(t);
      const base = t === 0 ? top : mix(top, p, Math.min(1, t * 4));
      return add(along(base, out, x * l), [0, y * l, 0]);
    });
    strand(of, "canopy", line, {
      half: (t) => 0.011 * (1 - 0.5 * t),
      row: R.moss,
      tone: -0.08,
      stem: 0,
    });
    const both = { p, long: l, light, tone: value };
    if (w === 0) {
      const mark = Math.min(k, 0.25 * long);
      curtain(of, draw, { ...both, out, size: mark, row: under });
    }
    withe(of, draw, n / withes, {
      ...both,
      out: normalized(along(out, side, 0.35 * (draw() - 0.5))),
      size: k,
      row: sun > 0.45 ? R.oak : under,
    });
  }
}
