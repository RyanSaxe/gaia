// Plants that are a mound of leaves with flowers on its sunny side.

import {
  type Vec3,
  add,
  along,
  dot,
  lerp,
  noise,
  oneOf,
  smooth,
} from "@gaia/numbers";
import { R, SUNUP } from "../paint/light.ts";
import { MARK, type Marks } from "../paint/marks.ts";
import type { Paint } from "../paint/paint.ts";
import { normalized } from "../paint/turns.ts";
import { type Draw, UP, about, calm, strayed, wobble } from "./chance.ts";
import type { Bed, Ground, Spot } from "./plot.ts";

interface Mound extends Spot {
  /** Half its width, and its height. */
  readonly w: number;
  readonly h: number;
  /** How many leaves it has. */
  readonly n: number;
  readonly size?: number;
  readonly row?: number;
  readonly marks?: readonly number[];
}

interface Lobe {
  readonly c: Vec3;
  readonly w: number;
  readonly h: number;
  readonly tone: number;
}

const LEAVES = [MARK.birch, MARK.leaves, MARK.ragged, MARK.birch] as const;
const BROAD = [MARK.ragged, MARK.leaves, MARK.ragged] as const;
const LOBES = 6;

/** A place on a lobe at a height from -1 to 1 and an angle, `out` of the way to its skin, and the way it looks there. */
function placeOn(
  { c, w, h }: Lobe,
  y: number,
  a: number,
  out: number,
): readonly [p: Vec3, d: Vec3] {
  const q = Math.sqrt(Math.max(0, 1 - y * y));
  const d: Vec3 = [Math.cos(a) * q, y, Math.sin(a) * q];
  const p: Vec3 = [
    c[0] + d[0] * w * out,
    c[1] + d[1] * h * out,
    c[2] + d[2] * w * out,
  ];
  return [p, d];
}

const isIn = (p: Vec3, { c, w, h }: Lobe): boolean =>
  ((p[0] - c[0]) / w) ** 2 +
    ((p[1] - c[1]) / h) ** 2 +
    ((p[2] - c[2]) / w) ** 2 <
  0.55;

const lobesOf = (
  draw: Draw,
  ground: Ground,
  x: number,
  z: number,
  w: number,
  h: number,
): Lobe[] =>
  Array.from({ length: LOBES }, (_, i) => {
    const a = i * 2.4 + draw();
    const o = i > 0 ? 0.52 : 0;
    const lx = x + Math.cos(a) * o * w;
    const lz = z + Math.sin(a) * o * w;
    return {
      c: [
        lx,
        ground.height(lx, lz) + h * (i > 0 ? 0.3 + 0.16 * draw() : 0.5),
        lz,
      ],
      w: w * (0.42 + 0.16 * draw()),
      h: h * (0.36 + 0.14 * draw()),
      tone: wobble(draw, 0.08),
    };
  });

/** Where a leaf lies on a mound: how far up, from 0 to 1, and the chance of the tuft it belongs to. */
interface Lying {
  readonly p: Vec3;
  readonly d: Vec3;
  readonly rise: number;
  readonly tuft: number;
  readonly value: number;
}

/** One of the broad quiet dabs that come first, or one of the leaves over them. */
function leafOn(
  bag: Marks,
  draw: Draw,
  { p, d, rise, tuft, value }: Lying,
  { size, row, marks }: Pick<Required<Mound>, "size" | "row" | "marks">,
  isBase: boolean,
): void {
  const form = dot(d, SUNUP) * 0.8 + (rise - 0.5) * 0.7 + (tuft - 0.5) * 1.1;
  const s = size * (isBase ? 1.3 : 0.55 + 0.45 * draw());
  bag.add({
    p,
    n: calm(about(d, 0.4, draw), 0.55),
    dir: strayed(draw, 1, 1, 1),
    w: s * 1.1,
    h: s * 0.85,
    mark: oneOf<number>(isBase ? BROAD : marks, draw),
    row: form + wobble(draw, 0.3) > 0 ? row : R.deep,
    tone:
      value +
      (isBase ? -0.03 : 0) +
      lerp(-0.13, 0, smooth(-0.6, 1.1, form)) +
      wobble(draw, 0.03),
    ao: lerp(0.75, 1, smooth(0, 0.5, rise)),
    face: 0.45,
    seed: draw(),
    flex: 0.008,
  });
}

/** A mound of leaves in several lobes: deep between and beneath, light on the crown of each lobe. */
export function mound(
  { bags }: Paint,
  draw: Draw,
  ground: Ground,
  { x, z, w, h, n, size = 0.048, row = R.leaf, marks = LEAVES }: Mound,
): Lobe[] {
  const k = draw() * 99;
  const lobes = lobesOf(draw, ground, x, z, w, h);
  const isHidden = (p: Vec3, own: Lobe): boolean =>
    p[1] < ground.height(p[0], p[2]) - 0.02 ||
    lobes.some((lobe) => lobe !== own && isIn(p, lobe)) ||
    ground.onPath(p[0], p[2]) > 0.3;
  // Broad quiet dabs first, then leaves in clusters a hand wide. A cluster shares one value, so its leaves melt together and only their edges tell.
  for (let i = 0, tries = 0; i < n && tries < n * 3; tries++) {
    const lobe = lobes[tries % LOBES] as Lobe;
    const isBase = i < n * 0.36;
    const y = lerp(-0.75, 1, draw());
    const a = draw() * 6.2832;
    const [p, d] = placeOn(lobe, y, a, isBase ? 0.86 : 0.88 + 0.2 * draw());
    if (isHidden(p, lobe)) continue;
    i++;
    const rise = (p[1] - ground.height(p[0], p[2])) / h;
    const tuft = noise(p[0] * 9 + k, p[2] * 9 + p[1] * 8);
    const lying = { p, d, rise, tuft, value: lobe.tone };
    leafOn(bags.leaves, draw, lying, { size, row, marks }, isBase);
  }
  return lobes;
}

/** Calls `bloom` at places on the upper side of a mound, each with the way it looks there. */
function onCrowns(
  lobes: readonly Lobe[],
  draw: Draw,
  ground: Ground,
  count: number,
  bloom: (p: Vec3, d: Vec3) => void,
): void {
  for (let i = 0; i < count; i++) {
    const lobe = lobes[i % LOBES] as Lobe;
    const y = 0.05 + 0.9 * draw();
    const [p, d] = placeOn(lobe, y, draw() * 6.2832, 1.02);
    if (p[1] > ground.height(p[0], p[2]) + 0.05) bloom(p, d);
  }
}

interface Blossom {
  readonly p: Vec3;
  readonly n: Vec3;
  readonly size: number;
  readonly row: number;
  readonly tone: number;
  readonly hasEye: boolean;
}

/** One small open flower: a shaded petal mark, a lit one over it, and a warm eye. */
function blossom(
  bag: Marks,
  draw: Draw,
  { p, n, size: s, row, tone, hasEye }: Blossom,
): void {
  const dir = strayed(draw, 1, 1, 1);
  bag.add({
    p: add(p, [0, -s * 0.25, 0]),
    n: calm(n),
    dir,
    w: s,
    h: s * 0.9,
    mark: MARK.petal,
    row,
    tone: tone - 0.1,
    face: 0.55,
    seed: 0.5,
    flex: 0.01,
  });
  bag.add({
    p,
    n: calm(n, 0.7),
    dir,
    w: s * 0.92,
    h: s * 0.8,
    mark: MARK.petal,
    row,
    tone: tone + 0.06,
    face: 0.55,
    lift: 0.008,
    seed: 0.5,
    flex: 0.01,
  });
  if (!hasEye) return;
  bag.add({
    p,
    n,
    w: s * 0.24,
    h: s * 0.22,
    mark: MARK.dab,
    row: R.sun,
    tone: -0.12,
    face: 0.55,
    lift: 0.014,
    seed: 0.5,
    flex: 0.01,
  });
}

interface Bush extends Spot {
  readonly w: number;
  readonly h: number;
  /** The ramp of its flowers. Without one it has none. */
  readonly row: number | undefined;
  readonly leaf?: number;
  readonly n?: number;
  /** How many bunches of flowers it carries. */
  readonly bunches?: number;
}

/** How much taller or lower a bush grows than it was asked, from place to place. */
export const swell = ({ x, z }: Spot): number =>
  lerp(0.72, 1.3, smooth(0.3, 0.7, noise(x * 0.9 + 5, z * 0.9)));

const FLOWER = 0.026;

/** A shrub in flower. Its flowers sit in loose bunches on the lit crowns, so dark leaf shows between. */
export function bush(
  { paint }: Bed,
  draw: Draw,
  ground: Ground,
  { x, z, w, h, row, leaf = R.leaf, n = 430, bunches = 12 }: Bush,
): void {
  const body = { x, z, w, h: h * swell({ x, z }), n, size: 0.046, row: leaf };
  const lobes = mound(paint, draw, ground, body);
  if (row === undefined) return;
  const { bloom } = paint.bags;
  onCrowns(lobes, draw, ground, bunches, (p, d) => {
    const many = 6 + Math.trunc(draw() * 6);
    const tone = wobble(draw, 0.1) - 0.1;
    bloom.add({
      p,
      n: calm(d, 0.6),
      dir: strayed(draw, 1, 1, 1),
      w: FLOWER * 2,
      h: FLOWER * 1.4,
      mark: MARK.blot3,
      row,
      tone: tone - 0.1,
      face: 0.55,
      seed: 0.5,
      flex: 0.008,
    });
    for (let i = 0; i < many; i++) {
      blossom(bloom, draw, {
        p: add(p, strayed(draw, 0.095, 0.06, 0.095)),
        n: about(d, 0.7, draw),
        size: FLOWER * (0.75 + 0.5 * draw()),
        row,
        tone,
        hasEye: i % 3 === 0,
      });
    }
  });
}

interface Domed extends Spot {
  readonly w: number;
  readonly h: number;
  readonly row: number;
}

const HYDRANGEA = [MARK.leaves, MARK.leaves, MARK.lobed] as const;

/** Domes of close florets over broad leaves. */
export function hydrangea(
  { paint }: Bed,
  draw: Draw,
  ground: Ground,
  { x, z, w, h, row }: Domed,
): void {
  const { bloom } = paint.bags;
  const body = { x, z, w, h, n: 420, size: 0.046, marks: HYDRANGEA };
  const lobes = mound(paint, draw, ground, body);
  onCrowns(lobes, draw, ground, 11, (p, d) => {
    const s = 0.07 + 0.035 * draw();
    const tone = wobble(draw, 0.1);
    const up = normalized([d[0] * 0.6, 0.8, d[2] * 0.6]);
    for (let i = 0; i < 9; i++) {
      bloom.add({
        p: add(along(p, up, s * 0.3), strayed(draw, s * 1.5, s * 0.8, s * 1.5)),
        n: calm(up, 0.5),
        dir: [1, 0, wobble(draw, 1)],
        w: s * 0.42,
        h: s * 0.36,
        mark: MARK.clump,
        row,
        tone: tone - 0.17 + wobble(draw, 0.06),
        face: 0.8,
        seed: 0.5,
        flex: 0.008,
      });
    }
    for (let i = 0; i < 24; i++) {
      const y = lerp(-0.25, 1, (i + draw()) / 24);
      const a = i * 2.4;
      const q = Math.sqrt(1 - y * y);
      const e: Vec3 = [Math.cos(a) * q, y, Math.sin(a) * q];
      bloom.add({
        p: add(along(p, up, s * 0.4), [e[0] * s, e[1] * s * 0.8, e[2] * s]),
        n: calm(e, 0.45),
        dir: strayed(draw, 1, 1, 1),
        w: 0.025,
        h: 0.021,
        mark: MARK.petal,
        row,
        tone:
          tone -
          0.26 +
          0.18 * smooth(-0.4, 1, dot(e, SUNUP)) +
          wobble(draw, 0.05),
        face: 0.45,
        lift: 0.01 * draw(),
        seed: 0.5,
        flex: 0.008,
      });
    }
  });
}

interface Meadow extends Domed {
  /** How many flowers it has, and half the width of one. */
  readonly n?: number;
  readonly size?: number;
}

const HAZE = [MARK.leaves, MARK.streak, MARK.birch] as const;

/** Flowers on thin stems over a haze of leaves: ox-eye daisies, cosmos, poppies. */
export function meadow(
  { paint }: Bed,
  draw: Draw,
  ground: Ground,
  { x, z, w, h, row, n = 18, size = 0.032 }: Meadow,
): void {
  const first = draw() * 6.2832;
  mound(paint, draw, ground, {
    x,
    z,
    w: w * 1.05,
    h: h * 0.82,
    n: 320,
    size: 0.036,
    marks: HAZE,
  });
  for (let i = 0; i < n; i++) {
    // Seven to a handful, with leaf between the handfuls.
    const c = Math.floor(i / 7);
    const a = c * 2.4 + first + wobble(draw, 0.5);
    const o = w * Math.sqrt((c + 0.5) / (n / 7)) + wobble(draw, 0.14);
    const t = h * (0.62 + 0.36 * draw());
    const px = x + Math.cos(a) * o;
    const pz = z + Math.sin(a) * o;
    const foot = ground.height(px, pz);
    const p: Vec3 = [px, foot + t, pz];
    paint.bags.leaves.add({
      p: [px, foot + t * 0.55, pz],
      n: UP,
      dir: [wobble(draw, 0.16), 1, wobble(draw, 0.16)],
      w: t * 0.47,
      h: 0.006,
      mark: MARK.flat,
      row: R.leaf,
      tone: -0.26 + wobble(draw, 0.1),
      face: 0.9,
      flex: 0.008,
      seed: 0.5,
    });
    blossom(paint.bags.bloom, draw, {
      p,
      n: normalized([
        Math.cos(a) * 0.5 + SUNUP[0] * 0.5,
        0.75,
        Math.sin(a) * 0.5 + SUNUP[2] * 0.5,
      ]),
      size: size * (0.75 + 0.5 * draw()),
      row,
      tone: -0.1 + wobble(draw, 0.08),
      hasEye: true,
    });
  }
}
