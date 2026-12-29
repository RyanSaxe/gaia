// Plants of smooth broad leaves: daylilies and hostas.

import {
  type Vec3,
  add,
  along,
  cross,
  lerp,
  oneOf,
  scale,
  smooth,
  sub,
} from "@gaia/numbers";
import { curve } from "../lines.ts";
import { R, SUNUP } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { normalized } from "../paint/turns.ts";
import { Vector3 } from "../three.ts";
import { type Draw, UP, about, calm, gapOf, wobble } from "./chance.ts";
import type { Ground, Plot, Spot } from "./plot.ts";
import { steps } from "./sheets.ts";
import { wand } from "./spires.ts";

/** Places across a leaf. A narrow one has only its rib and its edges. */
const ACROSS_LEAF = [-1, -0.9, -0.5, -0.07, 0, 0.07, 0.5, 0.9, 1] as const;
const NARROW = [-1, 0, 1] as const;

const turnedAbout = (a: Vec3, axis: Vec3, angle: number): Vec3 =>
  new Vector3(...a).applyAxisAngle(new Vector3(...axis), angle).toArray();

interface Leaf {
  readonly from: Vec3;
  readonly way: Vec3;
  readonly long: number;
  readonly wide: number;
  readonly row: number;
  readonly tone: number;
  /** How far its tip hangs, and how far its sides fold up along the rib, against its length and width. */
  readonly droop: number;
  readonly fold: number;
  /** How far along it is widest. */
  readonly full: number;
  readonly rows: number;
}

/** One broad leaf, folded along a pale rib, with faint side veins. */
function broad(plot: Plot, draw: Draw, leaf: Leaf): void {
  const { from, long, wide, row, tone, droop, fold, full, rows } = leaf;
  const way = normalized(leaf.way);
  const beside = (): Vec3 =>
    Math.abs(way[1]) > 0.97
      ? [Math.cos(draw() * 6.2832), 0, Math.sin(draw() * 6.2832)]
      : UP;
  const flat = normalized(cross(way, beside()));
  const k = draw() * 9;
  const twist = wobble(draw, 0.9);
  const side = turnedAbout(flat, way, twist);
  const up = turnedAbout(normalized(cross(flat, way)), way, twist);
  const at = (t: number, s: number): Vec3 => {
    const swell =
      Math.sin(Math.PI * Math.min(1, 0.03 + 0.97 * t ** (0.5 / full))) ** 0.8;
    const w = wide * (swell + 0.02);
    const rise =
      fold * w * Math.abs(s) + 0.05 * w * Math.sin(t * 11 + k + s * 2);
    const p = along(along(along(from, way, long * t), side, s * w), up, rise);
    return [p[0], p[1] + -droop * long * t * t, p[2]];
  };
  const tipFlex = wide < 0.03 ? 0.032 : 0.02;
  const above = up[1] > 0 ? up : scale(up, -1);
  plot.green.add(at, steps(rows), wide < 0.03 ? NARROW : ACROSS_LEAF, {
    row,
    toward: above,
    soft: 0.2,
    flex: (t) => t ** 1.4 * tipFlex,
    tone: (t, s) =>
      tone +
      (s === 0 ? 0.13 * (1 - t * 0.6) : 0) +
      0.035 * s +
      0.03 * Math.sin(t * 24 - Math.abs(s) * 5) -
      0.09 * (1 - t) +
      0.05 * t,
  });
  if (wide < 0.03) return;
  for (let i = 0; i < 6; i++) {
    const t = lerp(0.2, 0.66, draw());
    const s = (i % 2 === 0 ? -1 : 1) * lerp(0.2, 0.55, draw());
    const p = at(t, s);
    const across = gapOf(p, at(t, 0)) / Math.abs(s);
    plot.paint.bags.leaves.add({
      p,
      n: calm(above, 0.8),
      dir: normalized(sub(at(t + 0.07, s * 1.04), p)),
      w: long * lerp(0.09, 0.15, draw()),
      h: across * lerp(0.1, 0.22, draw()),
      mark: oneOf([MARK.streak, MARK.dab], draw),
      row,
      tone: tone + 0.035 * s + lerp(-0.04, 0.02, draw()),
      face: 0,
      lift: 0.006,
      flex: t ** 1.4 * tipFlex * 0.28,
      seed: 0.5,
    });
  }
}

interface Petal {
  /** The throat of the flower, the way the petal leaves it and the way the flower faces. */
  readonly from: Vec3;
  readonly way: Vec3;
  readonly faces: Vec3;
  readonly long: number;
  readonly wide: number;
  readonly row: number;
  readonly tone: number;
  readonly flex?: number;
}

/** One narrow petal from throat to rim: a smooth sheet, then fine dabs drawn along it. */
function petal(plot: Plot, draw: Draw, asked: Petal): void {
  const { from, faces, long, wide, row, tone, flex = 0.028 } = asked;
  const way = normalized(asked.way);
  const flat = normalized(cross(faces, way));
  const k = draw() * 9;
  const side = turnedAbout(flat, way, wobble(draw, 0.5));
  const at = (t: number, s: number): Vec3 => {
    const round = Math.sqrt(Math.max(0, 1 - t ** lerp(4.5, 2, 0.8)));
    const w = wide * (0.14 + 0.98 * t ** 0.8 * round);
    const l = long * t * (1 - 0.06 * s * s + 0.02 * Math.sin(s * 5 + k));
    const cup =
      long * (0.1 * Math.sin(t * 2.4) * 0.6 - 0.4 * t ** 3) +
      w * 0.34 * s * s * (1 - t * 0.5) +
      long * 0.025 * Math.sin(s * 6 + k) * t * t;
    return along(along(along(from, way, l), side, s * w), faces, cup);
  };
  const value = (t: number, s: number): number =>
    tone +
    0.09 * way[1] +
    lerp(-0.2, 0.05, smooth(0, 0.55, t)) +
    0.05 * smooth(0.6, 0.85, t) -
    0.07 * smooth(0.9, 1, t) * (s > 0 ? 1 : 0.2) -
    0.05 * (1 - Math.abs(s)) * (1 - t) +
    0.03 * Math.sin(k + s * 4);
  plot.petals.add(at, [0, 0.3, 0.6, 0.85, 1], NARROW, {
    row,
    toward: faces,
    soft: 0.5,
    keep: 0.7,
    flex: (t) => flex + t * 0.008,
    tone: value,
  });
  for (let i = 0; i < 3; i++) {
    const t = lerp(0.16, 0.72, Math.sqrt(draw()));
    const s = wobble(draw, 1.1);
    const p = at(t, s);
    const isDeep = draw() < 0.45;
    plot.paint.bags.bloom.add({
      p,
      n: calm(about([faces[0], faces[1] + 0.4, faces[2]], 0.3, draw), 0.7),
      dir: normalized(sub(at(t + 0.06, s), p)),
      w: long * lerp(0.08, 0.15, draw()),
      h: wide * lerp(0.08, 0.2, draw()) * lerp(0.4, 1, t),
      mark: oneOf([MARK.streak, MARK.streak, MARK.dab], draw),
      row,
      tone: value(t, s) + (isDeep ? -0.09 : 0.02) + afterOne(draw, 0.04),
      face: 0,
      lift: 0.006,
      flex: (flex + t * 0.008) * 0.28,
      seed: 0.5,
    });
  }
}

/** Strays as `wobble` does, but lets one number go by first: the chance that a petal blushes, which no daylily takes. */
function afterOne(draw: Draw, k: number): number {
  draw();
  return wobble(draw, k);
}

interface Bud {
  readonly at: Vec3;
  readonly way: Vec3;
  readonly long: number;
  readonly row: number;
  readonly tone: number;
  readonly flex?: number;
}

/** A closed bud on its stalk, pointed, with a green foot. */
function bud(
  plot: Plot,
  draw: Draw,
  { at, way: to, long, row, tone, flex = 0.028 }: Bud,
): void {
  const way = normalized(to);
  plot.petals.round(
    steps(7).map((t) => along(at, way, long * t)),
    (t) =>
      long *
        0.2 *
        Math.sin(Math.PI * Math.min(1, 0.12 + 0.88 * t ** 0.8)) ** 0.9 +
      0.001,
    {
      row,
      tone: (t, s) => tone + 0.045 * Math.sin(s * 6.28) + 0.07 * t,
      toward: SUNUP,
      soft: 0.2,
      flex: (t) => flex + t * 0.008,
    },
  );
  for (let i = 0; i < 7; i++) {
    const a = draw() * 6.2832;
    const d: Vec3 = [Math.cos(a), 0.2, Math.sin(a)];
    plot.paint.bags.bloom.add({
      p: along(along(at, way, long * lerp(0.35, 0.72, draw())), d, long * 0.17),
      n: calm(d, 0.7),
      dir: way,
      w: long * lerp(0.1, 0.2, draw()),
      h: long * 0.025,
      mark: MARK.streak,
      row: oneOf([R.rose, row, R.lily], draw),
      tone: tone + wobble(draw, 0.12),
      face: 0.3,
      lift: 0.004,
      flex: flex * 0.28,
      seed: 0.5,
    });
  }
  plot.green.round(
    steps(3).map((t) => along(at, way, long * (0.26 * t - 0.06))),
    (t) => long * 0.17 * (0.6 + 0.42 * t),
    {
      row: R.moss,
      tone: (t, s) => -0.18 + 0.1 * t + 0.05 * Math.sin(s * 9),
      toward: SUNUP,
      soft: 0.1,
      flex: () => flex,
    },
  );
}

interface Daylily extends Spot {
  readonly size: number;
}

const FLOWERS = 6;

/** A fountain of strap leaves, and star flowers of six narrow petals held above it. */
export function daylily(
  plot: Plot,
  draw: Draw,
  ground: Ground,
  { x, z, size }: Daylily,
): void {
  const row = R.coral;
  const y = ground.height(x, z);
  for (let i = 0; i < 30; i++) {
    const a = i * 2.4 + draw();
    const long = (0.4 + 0.3 * draw()) * size;
    const o = 0.07 * draw();
    broad(plot, draw, {
      from: [x + Math.cos(a) * o, y - 0.02, z + Math.sin(a) * o],
      way: [Math.cos(a), 0.9 + 1.5 * draw(), Math.sin(a)],
      long,
      wide: 0.013 * size,
      row: R.leaf,
      tone: -0.24 + 0.16 * draw(),
      droop: 0.45 + 0.5 * draw(),
      fold: 0.35,
      full: 0.6,
      rows: 6,
    });
  }
  for (let i = 0; i < FLOWERS; i++) {
    const a = i * 2.4 + draw();
    const o = 0.24 * size * Math.sqrt((i + 0.4) / FLOWERS);
    const top: Vec3 = [
      x + Math.cos(a) * o,
      y + (0.5 + 0.24 * draw()) * size,
      z + Math.sin(a) * o,
    ];
    const faces = normalized([Math.cos(a), 0.7 + 0.5 * draw(), Math.sin(a)]);
    const u = normalized(cross(faces, UP));
    const w = cross(u, faces);
    const bend: Vec3 = [
      lerp(x, top[0], 0.4),
      lerp(y, top[1], 0.6),
      lerp(z, top[2], 0.4),
    ];
    const stalkTipFlex = 0.028;
    plot.green.round(
      curve([[x, y, z], bend, top], 9),
      (t) => lerp(0.0042, 0.003, t),
      {
        row: R.leaf,
        tone: (t) => -0.2 + 0.12 * t,
        toward: SUNUP,
        soft: 0.3,
        flex: (t) => t ** 1.4 * stalkTipFlex,
      },
    );
    for (let k = 0; k < 6; k++) {
      const t = k * 1.047 + wobble(draw, 0.2);
      petal(plot, draw, {
        from: top,
        way: along(along(scale(u, Math.cos(t)), w, Math.sin(t)), faces, 0.45),
        faces,
        long: 0.066 * size,
        wide: 0.017 * size,
        row,
        tone: -0.2 + wobble(draw, 0.1),
        flex: stalkTipFlex,
      });
    }
    if (i % 2 === 0) continue;
    bud(plot, draw, {
      at: add(top, [0.02, 0.01, 0]),
      way: [Math.cos(a) * 0.3, 1, 0.2],
      long: 0.05 * size,
      row,
      tone: -0.18,
      flex: stalkTipFlex,
    });
  }
}

interface Hosta extends Spot {
  /** How many leaves it has. */
  readonly n?: number;
  readonly size: number;
}

/** Broad low leaves with a pale rib, and thin wands of violet bells. */
export function hosta(
  plot: Plot,
  draw: Draw,
  ground: Ground,
  { x, z, n = 22, size }: Hosta,
): void {
  for (let i = 0; i < n; i++) {
    const a = i * 2.4 + wobble(draw, 0.6);
    const f = i / n;
    const long = (0.2 + 0.12 * draw()) * size * lerp(1.15, 0.75, f);
    const o = 0.16 * size * (1 - f);
    const px = x + Math.cos(a) * o;
    const pz = z + Math.sin(a) * o;
    broad(plot, draw, {
      from: [px, ground.height(px, pz) + (0.05 + 0.2 * f) * size, pz],
      way: [Math.cos(a), 0.35 + 1.1 * f, Math.sin(a)],
      long,
      wide: long * 0.3,
      row: draw() < 0.6 ? R.leaf : R.blue,
      tone: -0.2 + 0.12 * f + wobble(draw, 0.08),
      droop: 0.55,
      fold: 0.22,
      full: 0.62,
      rows: 11,
    });
  }
  for (let i = 0; i < 3; i++) {
    const at: Vec3 = [
      x + wobble(draw, 0.2),
      ground.height(x, z),
      z + wobble(draw, 0.2),
    ];
    wand(plot.paint, draw, at, 0.55 * size * (0.8 + 0.4 * draw()), {
      row: R.violet,
      wide: 0.013,
      from: 0.62,
    });
  }
}
