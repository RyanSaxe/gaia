// Bushes and small trees of the steep ground: rounded lumps of leaves, painted once
// and placed.

import { MARK, type Marks, R, normalized } from "@gaia/forms";
import {
  TAU,
  type Vec3,
  clamp,
  lerp,
  noise,
  oneOf,
  smooth,
} from "@gaia/numbers";
import { HABITS, frameOf } from "../trees.ts";
import type { Draw, Near, Site } from "./stones.ts";

/** Something that stands at a place on the ground. */
export type Standing = Omit<Site, "fine"> & { readonly fine: Near };

const LUMP = 64;
const KEY = "relief/bush";
const VARIANTS = 16;
/** A lump of a bush that reaches a meter from its middle, dark within and light above. */
function lump(marks: Marks, draw: Draw): void {
  for (let i = 0; i < LUMP; i++) {
    const a = i * 2.39996 + draw();
    const up = lerp(-0.55, 1, (i + draw()) / LUMP);
    const q = Math.sqrt(1 - up * up);
    const dx = Math.cos(a) * q;
    const dz = Math.sin(a) * q;
    const far = 0.72 + 0.28 * Math.sqrt(draw());
    const w = lerp(0.8, 1.35, draw());
    const full = noise(dx * 2.2 + 5, dz * 2.2 + up * 2);
    marks.add({
      p: [dx * far, up * 0.85 * far, dz * far],
      n: normalized([dx, up + 0.35, dz]),
      dir: normalized([draw() - 0.5, draw() - 0.5, draw() - 0.5]),
      w: w * 1.2,
      h: w,
      mark: oneOf([MARK.leaves, MARK.ragged, MARK.birch, MARK.lobed], draw),
      row: draw() < 0.25 + 0.5 * up ? R.leaf : R.deep,
      tone: 0.1 * up - 0.03 + 0.2 * (full - 0.5) + 0.05 * (draw() - 0.5),
      ao: 0.55 + 0.45 * clamp(up + 0.4 * full),
      face: 0.5,
      seed: draw(),
      flex: 0.012,
    });
  }
}

/** Places one lump that reaches `size` meters from its middle, with marks of `mark` and so much of them. */
function place(
  { canvas: { paint, unlike } }: Standing,
  draw: Draw,
  p: Vec3,
  size: number,
  mark: number,
  full: number,
): void {
  const variant = unlike.pick(KEY, p, 1.5 * size, VARIANTS, draw);
  paint.part(KEY, variant, lump, {
    bag: "leaves",
    p,
    turn: draw() * TAU,
    size,
    mark,
    full,
  });
}

/** A small tree as hazels grow: a few stems from one foot, in leaf nearly to the ground, widest above its middle, with a limb to every lump of its leaves. */
export function sapling(
  site: Standing,
  draw: Draw,
  foot: Vec3,
  tall: number,
): void {
  const { fine, canvas } = site;
  const sides = [6, 5, 4][fine] as number;
  const { wood, masses } = frameOf(draw, HABITS.hazel, foot, tall, sides);
  for (const { surface, row, tone } of wood) {
    canvas.paint.wood.add(surface, row, tone);
  }
  const mark = ([0.11, 0.15, 0.22][fine] as number) * (0.8 + 0.1 * tall);
  const full = [0.75, 0.6, 0.35][fine] as number;
  for (const { c, r } of masses) place(site, draw, c, r[0], mark, full);
}

/** The highest that a bush stands over its foot, in meters, so that nobody who walks through one has an eye in it. */
const BELOW_EYE = 1.25;

export interface Bramble {
  readonly at: Vec3;
  readonly wide: number;
  readonly high: number;
  /** Whether its lumps lie on the land, as they do on a slope, and not level with its foot. */
  readonly lies?: boolean;
}

/** Soft shade laid under a hillside bush so it sits rooted on steep turf. */
function groundShade(
  { canvas: { paint }, land }: Standing,
  draw: Draw,
  x: number,
  z: number,
  wide: number,
  n: Vec3,
): void {
  const dir = normalized([n[2], 0, -n[0] || 1]);
  paint.bags.stains.add({
    p: [x, land.height(x, z), z],
    n,
    dir,
    w: wide * 1.05,
    h: wide * 0.9,
    mark: MARK.puff,
    row: R.lawn,
    tone: -0.22,
    face: 0,
    lift: 0.03,
    seed: draw(),
  });
}

/** A low bush: a rounded clump of leaves. */
export function bramble(
  site: Standing,
  draw: Draw,
  { at: [x, y, z], wide, high, lies = false }: Bramble,
): void {
  const { fine, land } = site;
  const normal = land.normal(x, z);
  const grade = Math.hypot(normal[0], normal[2]) / Math.max(0.2, normal[1]);
  const steep = lies || grade > 0.35;
  if (lies || grade > 0.25) groundShade(site, draw, x, z, wide, normal);
  const isBroad = wide > 0.7;
  const mark =
    ([0.095, 0.13, 0.2][fine] as number) *
    (0.75 + 0.35 * wide) *
    (isBroad ? 1.08 : 1);
  const full = [1, 0.75, 0.4][fine] as number;
  const liftScale = steep ? lerp(1, 0.65, smooth(0.35, 1.1, grade)) : 1;
  const lay = (dx: number, dy: number, dz: number, size: number): void => {
    const groundHere = (): number => {
      const sink = 0.2 + Math.min(0.45, grade * 0.35) * size;
      const off = land.height(x + dx, z + dz) - sink - y;
      return y + clamp(off, -1.6 * wide, 1.6 * wide);
    };
    const foot = steep ? groundHere() : y;
    place(
      site,
      draw,
      [x + dx, foot + dy * liftScale, z + dz],
      size,
      mark,
      full,
    );
  };
  // Every lump has the same number of leaves, so one as large as the bush would be mostly air. A wide bush is a low mound of many lumps, and as closed as a small one.
  if (isBroad) {
    const top = Math.min(BELOW_EYE, 0.12 * high + 0.6 * wide);
    const size = lerp(0.44, 0.64, smooth(1, 2.4, wide));
    const out = wide - 0.6 * size;
    const up = top - 0.85 * size;
    const n = 4 + Math.round((out * (out + up)) / (0.95 * size * size));
    const turn = draw() * TAU;
    for (let i = 0; i < n; i++) {
      const e = 1 - (i + 0.2 + 0.6 * draw()) / n;
      const q = Math.sqrt(1 - e * e) * (0.9 + 0.15 * draw());
      const a = turn + i * 2.39996;
      lay(
        Math.cos(a) * out * q,
        up * e * (0.85 + 0.2 * draw()),
        Math.sin(a) * out * q,
        size * (0.85 + 0.3 * draw()),
      );
    }
    return;
  }
  lay(0, 0.12 * high, 0, 0.72 * wide);
  const n = Math.round(2 + 3 * wide);
  for (let i = 0; i < n; i++) {
    const a = ((i + 0.6 * draw()) / n) * TAU;
    const far = (0.42 + 0.2 * draw()) * wide;
    lay(
      Math.cos(a) * far,
      (0.02 + 0.3 * draw()) * high,
      Math.sin(a) * far,
      (0.36 + 0.22 * draw()) * wide,
    );
  }
}
