// Tall spires in a clump, foxgloves or close columns of florets, and the thin
// wands of lavender.

import {
  type Vec3,
  add,
  along,
  dot,
  drawsFrom,
  lerp,
  noise,
  oneOf,
  smooth,
} from "@gaia/numbers";
import { R, SUNUP } from "../paint/light.ts";
import { MARK, type Marks } from "../paint/marks.ts";
import type { Paint } from "../paint/paint.ts";
import { normalized } from "../paint/turns.ts";
import { type Draw, UP, calm, level, strayed, wobble } from "./chance.ts";
import { mound } from "./mound.ts";
import type { Bed, Ground, Spot } from "./plot.ts";

/** A stem that stands at `foot` and leans more the higher it is. */
interface Stem {
  readonly foot: Vec3;
  readonly high: number;
  readonly lean: Vec3;
}

/** The place a share `t` of the way up a stem. */
const upOn = ({ foot, high, lean }: Stem, t: number): Vec3 => [
  foot[0] + lean[0] * t * t * high,
  foot[1] + t * high,
  foot[2] + lean[2] * t * t * high,
];

function stalk(bag: Marks, stem: Stem): void {
  const { high, lean } = stem;
  for (let k = 0; k < 3; k++) {
    const t = (k + 0.5) / 3;
    bag.add({
      p: upOn(stem, t),
      n: SUNUP,
      dir: [lean[0] * t * 2, 1, lean[2] * t * 2],
      w: high * 0.19,
      h: 0.007 * (1.2 - 0.5 * t),
      mark: MARK.flat,
      row: R.leaf,
      tone: -0.22 + 0.12 * t,
      face: 0.9,
      seed: 0.5,
    });
  }
}

/** The leaves at the foot of a spire: a loose skirt of long dabs, dark at the ground. */
function skirt(
  bag: Marks,
  draw: Draw,
  { foot, high }: Stem,
  row: number,
): void {
  for (let k = 0; k < 14; k++) {
    const a = draw() * 6.2832;
    const t = draw() * draw();
    const o = 0.05 + 0.12 * (1 - t) * draw() * (high / 0.9);
    bag.add({
      p: [
        foot[0] + Math.cos(a) * o,
        foot[1] + 0.02 + high * 0.42 * t,
        foot[2] + Math.sin(a) * o,
      ],
      n: normalized([Math.cos(a) * 0.5, 0.8, Math.sin(a) * 0.5]),
      dir: [Math.cos(a), 0.7 - t, Math.sin(a)],
      w: 0.075 * (1 - 0.4 * t) * (0.7 + 0.6 * draw()),
      h: 0.024,
      mark: oneOf([MARK.streak, MARK.streak, MARK.leaves], draw),
      row: oneOf([row, row, R.deep], draw),
      tone: -0.32 + 0.4 * t + wobble(draw, 0.08),
      face: 0.45,
      seed: draw(),
      flex: 0.01,
    });
  }
}

/** A foxglove. Its bells hang down and outward and overlap by half. Each is three close dabs, a body, a pale lip and a dark throat, and they shrink to pale green buds. */
function foxglove(
  { bags }: Paint,
  foot: Vec3,
  high: number,
  row: number,
  seed: number,
): void {
  const draw = drawsFrom(seed);
  const stem = { foot, high, lean: level(draw, 0.34) };
  const hue = lerp(-0.08, 0.34, draw());
  const from = 0.3 + 0.12 * draw();
  stalk(bags.bloom, stem);
  skirt(bags.leaves, draw, stem, R.leaf);
  for (let y = from, i = 0; y < 1.04; i++) {
    const t = (y - from) / (1.04 - from);
    const s = 0.047 * lerp(1, 0.34, t ** 1.4) * (0.88 + 0.24 * draw());
    const a = i * 2.4 + wobble(draw, 0.8);
    const out: Vec3 = [Math.cos(a), 0, Math.sin(a)];
    const down = normalized([
      out[0] * 0.8,
      lerp(-0.62, 0.5, smooth(0.45, 1, t)),
      out[2] * 0.8,
    ]);
    const c = along(upOn(stem, y), out, s * 0.25);
    const n = calm([out[0], 0.35, out[2]], 0.5);
    const value = hue - 0.16 + 0.12 * t + wobble(draw, 0.07);
    const flex = 0.015 * y;
    const put = (
      far: number,
      [w, h]: readonly [number, number],
      tone: number,
      lift: number,
      dir = down,
      ramp = row,
    ): void =>
      bags.bloom.add({
        p: along(c, down, far * s),
        n,
        dir,
        w: w * s,
        h: h * s,
        mark: MARK.dab,
        row: ramp,
        tone: value + tone,
        face: 0.55,
        lift,
        seed: 0.5,
        flex,
      });
    if (t > 0.8) {
      const isGreen = draw() < (t - 0.76) * 5;
      const pale = 0.3 + 0.4 * (t - 0.8);
      put(0.3, [0.8, 0.62], pale, 0.002, down, isGreen ? R.lawn : row);
    } else {
      const rim: Vec3 = [out[2], 0, -out[0]];
      put(0.3, [0.78, 0.68], -0.01, 0);
      put(0.8, [0.68, 0.46], 0.21, 0.004, rim);
      put(0.9, [0.38, 0.24], -0.14, 0.008, rim);
    }
    y += (s / high) * lerp(0.36, 0.55, t);
  }
}

/** A close column of florets, as of delphiniums and lupins. A few broad dabs make one soft body, then florets overlap on it, loose at the edge and small at the tip. */
function column(
  { bags }: Paint,
  foot: Vec3,
  high: number,
  row: number,
  seed: number,
): void {
  const from = 0.3;
  const draw = drawsFrom(seed);
  const stem = { foot, high, lean: level(draw, 0.24) };
  const span = high * (1 - from);
  const hue = wobble(draw, 0.1);
  stalk(bags.bloom, stem);
  skirt(bags.leaves, draw, stem, R.blue);
  const body = Math.round(span * 26);
  for (let i = 0; i < body; i++) {
    const t = (i + 0.5) / body;
    const o = 0.05 * (1 - t) ** 0.7;
    bags.bloom.add({
      p: add(upOn(stem, lerp(from, 0.95, t)), level(draw, o)),
      n: calm(SUNUP),
      dir: [wobble(draw, 0.7), 1, wobble(draw, 0.7)],
      w: 0.01 + o * 0.8,
      h: 0.006 + o * 0.52,
      mark: MARK.blot,
      row,
      tone: hue - 0.15 + 0.1 * t,
      face: 0.9,
      seed: 0.5,
      flex: 0.01,
    });
  }
  const florets = Math.round(span * 165);
  for (let i = 0; i < florets; i++) {
    const t = (i + draw()) / florets;
    const a = i * 2.4 + wobble(draw, 0.8);
    const tier = noise(t * 8 + seed, a * 0.5);
    const o =
      0.05 * (1 - t) ** 0.62 * (0.55 + 0.75 * tier) * (0.7 + 0.4 * draw());
    const n = normalized([Math.cos(a), 0.45, Math.sin(a)]);
    const p = add(upOn(stem, lerp(from, 1, t)), [
      Math.cos(a) * o,
      wobble(draw, 0.02),
      Math.sin(a) * o,
    ]);
    const s = 0.021 * lerp(1.15, 0.6, t) * (0.75 + 0.5 * draw());
    bags.bloom.add({
      p,
      n: calm(n),
      dir: strayed(draw, 1, 1, 1),
      w: s,
      h: s * 0.82,
      mark: MARK.petal,
      row,
      tone:
        hue -
        0.13 +
        0.09 * dot(n, SUNUP) +
        0.12 * t +
        0.08 * (tier - 0.5) +
        wobble(draw, 0.04),
      face: 0.6,
      lift: 0.01 * draw(),
      seed: 0.5,
      flex: 0.01,
    });
    if (i % 5 > 0) continue;
    bags.bloom.add({
      p,
      n,
      w: s * 0.26,
      h: s * 0.26,
      mark: MARK.dab,
      row: R.daisy,
      tone: -0.05,
      face: 0.6,
      lift: 0.02,
      seed: 0.5,
      flex: 0.01,
    });
  }
}

interface Drift extends Spot {
  /** How many stand in it. */
  readonly n: number;
  readonly h: number;
  readonly row: number;
}

/** A clump of spires, tallest in the middle, each at its own height. */
export function drift(
  { paint }: Bed,
  draw: Draw,
  ground: Ground,
  { x, z, n, h, row }: Drift,
): void {
  const low = {
    x,
    z,
    w: 0.17 * Math.sqrt(n) * 1.15,
    h: 0.3 * h,
    n: 200,
    row: R.blue,
  };
  mound(paint, draw, ground, low);
  const isClose = row === R.violet || row === R.sky;
  for (let i = 0; i < n; i++) {
    const a = i * 2.4 + draw();
    const o = 0.17 * Math.sqrt(i) * (0.8 + 0.5 * draw());
    const px = x + Math.cos(a) * o * 1.25;
    const pz = z + Math.sin(a) * o;
    const high = h * lerp(1, 0.7, Math.sqrt(i / n)) * (0.72 + 0.42 * draw());
    const foot: Vec3 = [px, ground.height(px, pz), pz];
    const seed = Math.trunc(draw() * 1e6);
    if (isClose) column(paint, foot, high * 0.9, row, seed);
    else foxglove(paint, foot, high, row, seed);
  }
}

interface Wand {
  readonly row: number;
  readonly wide?: number;
  /** How far up its flowers begin. */
  readonly from?: number;
}

const FLECKS = 11;

/** A thin wand with a few flecks of flower: lavender, catmint, the flowers of hostas. */
export function wand(
  { bags }: Paint,
  draw: Draw,
  foot: Vec3,
  high: number,
  { row, wide = 0.011, from = 0.42 }: Wand,
): void {
  const stem = { foot, high, lean: level(draw, 0.7) };
  const { lean } = stem;
  bags.leaves.add({
    p: upOn(stem, 0.4),
    n: UP,
    dir: [lean[0] * 0.7, 1, lean[2] * 0.7],
    w: high * 0.42,
    h: 0.008,
    mark: MARK.streak,
    row: R.leaf,
    tone: -0.14 + wobble(draw, 0.1),
    face: 0.8,
    seed: draw(),
    flex: 0.01,
  });
  for (let i = 0; i < FLECKS; i++) {
    const t = lerp(from, 1, (i + draw()) / FLECKS);
    bags.bloom.add({
      p: add(upOn(stem, t), level(draw, wide * 2)),
      n: calm(SUNUP),
      dir: [wobble(draw, 1), 1, wobble(draw, 1)],
      w: wide * 1.5 * (1.3 - 0.6 * t),
      h: wide,
      mark: MARK.dab,
      row,
      tone: -0.24 + 0.16 * t + wobble(draw, 0.08),
      face: 0.7,
      seed: 0.5,
      flex: 0.012,
    });
  }
}
