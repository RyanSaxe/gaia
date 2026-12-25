// The stems and boughs of a crown, and the bark, moss and scars brushed on them.

import {
  TAU,
  type Vec3,
  add,
  cross,
  dot,
  fbm,
  lerp,
  mix,
  noise,
  oneOf,
  scale,
  smooth,
  sub,
} from "@gaia/numbers";
import { gapOf } from "../beds/chance.ts";
import { type Line, curve, pointOn } from "../lines.ts";
import { R, SUN } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import type { Paint } from "../paint/paint.ts";
import { normalized } from "../paint/turns.ts";
import { skinned } from "../rings.ts";
import { scatter } from "../scatter.ts";
import { Surface } from "../surface.ts";

/** The way to the sun over the ground. */
const SUN_SIDE = normalized([SUN[0], 0, SUN[2]]);

interface Bough {
  /** Where a finished point goes instead, to fit a stem to the land. */
  readonly settle?: (p: Vec3, t: number) => Vec3;
  /** How much darker it grows toward its end, where it goes in among the leaves. */
  readonly inside?: number;
}

/** A round limb along a line. `radius` lets a stem swell into roots. */
export function boughOf(
  line: Line,
  radius: (t: number, turn: number) => number,
  sides: number,
  { settle = (p): Vec3 => p, inside = 0 }: Bough = {},
): Surface {
  const tone: number[] = [];
  const { points, index } = skinned(
    line,
    sides,
    [0.31, 0.12, 0.94],
    (t, { at, a, b }) =>
      (s): Vec3 => {
        const turn = (s / sides) * TAU;
        const k = radius(t, turn);
        const { x, y, z } = at
          .clone()
          .addScaledVector(a, Math.cos(turn) * k)
          .addScaledVector(b, Math.sin(turn) * k);
        tone.push(-inside * smooth(0.3, 0.7, t));
        return settle([x, y, z], t);
      },
  );
  return Surface.of(points, index, tone);
}

interface Leaving {
  /** How far it rises and strays on its way, against its length. */
  readonly lift?: number;
  readonly sway?: number;
  readonly steps: number;
}

/** A bough that leaves its parent from inside the wood, runs with it for a moment, then bends away toward its end. */
export function leaving(
  draw: () => number,
  parent: Line,
  t: number,
  end: Vec3,
  { lift = 0.16, sway = 0.07, steps }: Leaving,
): Vec3[] {
  const from = pointOn(parent, t - 0.05);
  const at = pointOn(parent, t);
  const long = gapOf(at, end);
  const off = (): number => (draw() - 0.5) * 2 * sway * long;
  const strayed = (share: number, up: number): Vec3 =>
    add(mix(at, end, share), [off(), lift * long * up + off() * 0.6, off()]);
  const run = scale(scale(normalized(sub(at, from)), long * 0.16), 0.55);
  return curve(
    [
      from,
      mix(add(at, run), end, 0.07),
      strayed(0.4, 0.8),
      strayed(0.72, 0.6),
      end,
    ],
    steps,
  );
}

interface Bark {
  /** Strokes to the square meter. */
  readonly per: number;
  readonly seed: number;
  /** The way the limb runs. */
  readonly axis?: Vec3;
  readonly size?: number;
  /** Whether a place is painted at all. */
  readonly shows: (p: Vec3) => boolean;
}

/** Bark is brushed along the limb: long quiet strokes, lighter where it turns to the sun. */
export function bark(
  { bags }: Paint,
  limb: Surface,
  { per, seed, axis = [0, 1, 0], size = 1, shows }: Bark,
): void {
  const side = normalized(cross(axis, [0.3, 0.1, 0.9]));
  scatter(limb, per, seed, (p, n, draw) => {
    const turn = dot(p, side) * 5 + n[0] * 1.7 + n[2] * 1.1;
    const up = dot(p, axis);
    const ridge = noise(turn * 2.4 + seed, up * 0.7);
    if (!shows(p) || (ridge > 0.42 && ridge < 0.58)) return;
    const b = fbm(turn * 0.5 + 7, up * 0.8 + seed, 2);
    const lit = 0.02 + 0.045 * smooth(-0.2, 0.7, dot(n, SUN_SIDE));
    bags.solids.add({
      p,
      n,
      dir: [
        axis[0] + (draw() - 0.5) * 0.16,
        axis[1] + (draw() - 0.5) * 0.16,
        axis[2] + (draw() - 0.5) * 0.16,
      ],
      w: (0.06 + 0.08 * draw()) * size,
      h: (0.014 + 0.02 * draw()) * size,
      mark: oneOf([MARK.streak, MARK.streak, MARK.ragged], draw),
      row: R.bark,
      tone:
        (ridge > 0.5 ? lit : -0.05) + (b - 0.5) * 0.12 + (draw() - 0.5) * 0.03,
      face: 0,
      lift: 0.008,
      seed: draw(),
    });
  });
}

/** Moss is one broad soft stain on the side the sun never reaches, thick on the roots and gone a little above the head. `s` is the scale of the tree. */
export function moss(
  { bags }: Paint,
  limb: Surface,
  seed: number,
  foot: number,
  s: number,
): void {
  const away = scale(SUN_SIDE, -1);
  scatter(limb, 26, seed + 9, (p, n, draw) => {
    const up = (p[1] - foot) / s;
    const grown =
      smooth(-0.35, 0.7, dot(n, away)) * smooth(3.2, 0.2, up) +
      0.5 * smooth(0.5, 0, up) +
      (fbm(p[0] * 0.9 + seed, p[1] * 0.7 + p[2], 2) - 0.5) * 0.7;
    if (grown < 0.42) return;
    bags.stains.add({
      p,
      n,
      dir: [0.2 * (draw() - 0.5), 1, 0.2 * (draw() - 0.5)],
      w: s * (0.26 + 0.2 * draw()),
      h: s * (0.17 + 0.12 * draw()),
      mark: MARK.puff,
      row: R.moss,
      tone: -0.1 + 0.08 * (draw() - 0.5),
      face: 0,
      lift: 0.05,
      seed: draw(),
    });
  });
}

interface Birch {
  readonly per: number;
  readonly seed: number;
  readonly foot: number;
  /** The heights at which its limbs leave it. */
  readonly forks: readonly number[];
  readonly size: number;
}

/** Birch bark: warm cream toward the sun, blue-green away from it, with dark bands that gather under the forks and round the foot. */
export function birchBark(
  { bags }: Paint,
  limb: Surface,
  { per, seed, foot, forks, size }: Birch,
): void {
  scatter(limb, per, seed, (p, n, draw) => {
    const up = p[1] - foot;
    const fork = forks.reduce(
      (most, y) =>
        Math.max(most, smooth(0.34, 0.04, Math.abs(p[1] - y + 0.08))),
      0,
    );
    const gather =
      fbm(p[0] * 1.1 + p[2] * 1.1 + seed * 3, up * 1.25 + seed, 3) +
      0.16 * smooth(0.8, 0, up) +
      0.13 * fork;
    const isScar = draw() < 0.7 * smooth(0.53, 0.68, gather);
    const turn = dot(n, SUN_SIDE) + (draw() - 0.5) * 0.3;
    if (isScar) {
      const long = 0.022 + 0.07 * draw() ** 2;
      bags.solids.add({
        p,
        n,
        dir: [-n[2], (draw() - 0.5) * 0.3, n[0]],
        w: long * size,
        h: size * (0.006 + 0.026 * draw() ** 2),
        mark: oneOf([MARK.streak, MARK.ragged, MARK.streak], draw),
        row: R.slate,
        tone: -0.2 + 0.1 * draw(),
        face: 0,
        lift: 0.008,
        seed: draw(),
      });
      return;
    }
    if (draw() < 0.3) return;
    const long = 0.05 + 0.08 * draw();
    bags.solids.add({
      p,
      n,
      dir: [(draw() - 0.5) * 0.3, 1, (draw() - 0.5) * 0.3],
      w: long * size,
      h: size * (0.016 + 0.024 * draw()),
      mark: oneOf([MARK.ragged, MARK.streak], draw),
      row: birchRow(turn, draw),
      tone: lerp(-0.2, 0.09, smooth(-0.55, 0.5, turn)) + (draw() - 0.5) * 0.05,
      face: 0,
      lift: 0.004,
      seed: draw(),
    });
  });
}

function birchRow(turn: number, draw: () => number): number {
  if (turn > 0.25 && draw() < 0.45) return R.cream;
  return turn < -0.05 && draw() < 0.6 ? R.stone : R.white;
}

/** Darkens the side of a pale stem that is turned away from the sun, so it is round before any bark is drawn on it. */
export function shadedAway(limb: Surface): Surface {
  const tone = limb.tone?.map((t, i) => {
    const n = limb.normal(i);
    const to = n[0] * SUN_SIDE[0] + n[2] * SUN_SIDE[2];
    return t + lerp(-0.2, 0.05, smooth(-0.45, 0.6, to));
  });
  return new Surface(limb.positions, limb.normals, limb.index, tone);
}
