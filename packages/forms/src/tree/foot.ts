// What gathers at the foot of a tree: grass, flowers, ferns, and leaves that
// have come down.

import { TAU, type Vec3, fbm, oneOf } from "@gaia/numbers";
import { type Draw, UP } from "../beds/chance.ts";
import { lavender, mat } from "../beds/low.ts";
import { meadow } from "../beds/mound.ts";
import type { Ground } from "../beds/plot.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { footFern } from "./bole.ts";
import type { Growth } from "./growth.ts";

const LAWN = -0.09;

/** One tuft of the lawn whose middle is at `p`. */
function tuft(
  { planter }: Growth,
  draw: Draw,
  p: Vec3,
  h: number,
  wide: () => number,
): void {
  planter.paint.bags.grass.add({
    p,
    n: UP,
    dir: [0, 0, 0],
    w: h * wide(),
    h,
    mark: MARK.tuft,
    row: R.lawn,
    tone: LAWN + 0.03 * (draw() - 0.5),
    face: 1,
    seed: draw(),
    flex: 0.12 * h,
  });
}

/** Grass all round the trunk, from just inside `ring`. */
export function tufts(
  of: Growth,
  draw: Draw,
  ring: number,
  n: number,
  size: number,
): void {
  for (let i = 0; i < n; i++) {
    const a = draw() * TAU;
    const o = ring * (0.86 + 0.75 * draw() ** 2);
    const h = (0.03 + 0.035 * draw() ** 2) * size;
    const p: Vec3 = [Math.cos(a) * o, h * 0.5, Math.sin(a) * o];
    const wide = (): number => (1 + 0.6 * draw()) * (draw() < 0.5 ? -1 : 1);
    tuft(of, draw, p, h, wide);
  }
}

/** Longer grass where a root goes under the turf. */
export function tuftsAt(
  of: Growth,
  draw: Draw,
  at: readonly Vec3[],
  size: number,
): void {
  const wide = (): number => (draw() < 0.5 ? -1.2 : 1.2);
  for (const [x, , z] of at) {
    for (let i = 0; i < 9; i++) {
      const h = (0.035 + 0.035 * draw()) * size;
      const a = draw() * TAU;
      const o = 0.16 * size * Math.sqrt(draw());
      const p: Vec3 = [x + Math.cos(a) * o, h * 0.6, z + Math.sin(a) * o];
      tuft(of, draw, p, h, wide);
    }
  }
}

/** The ramps of a clump of flowers: the tall ones, and the mat before them. */
const POSIES = [
  [R.violet, R.sky],
  [R.sky, R.daisy],
  [R.gold, R.daisy],
  [R.violet, R.rose],
  [R.daisy, R.violet],
] as const;

/** The turf at the foot of a tree. The page leans the whole tree with the hill. */
const TURF: Ground = {
  height: () => 0,
  normal: () => UP,
  tone: () => -0.07,
  onPath: () => 0,
};

/** One clump of flowers on one side of the foot, as if it had seeded there: tall plants against the bark, lower ones before them, and a mat of leaves that thins into the grass. The rest of the foot is left to moss and turf. */
export function posy(
  { planter }: Growth,
  draw: Draw,
  ring: number,
  size: number,
  plants: number,
): void {
  const [main, near] = oneOf(POSIES, draw);
  const first = draw() * TAU;
  const tall = draw();
  const spread = Math.min(1.1, 0.75 * size);
  for (let i = 0; i < plants; i++) {
    // The first stands in the middle of the clump against the bark. The others gather to its sides and in front of it.
    const isBack = i % 3 === 0;
    const side = i % 2 === 0 ? -1 : 1;
    const off = (i > 0 ? side : 0) * (0.27 * Math.ceil(i / 2) + 0.1 * draw());
    const a = first + (off * spread) / Math.max(0.5, ring);
    const o = ring * 0.96 + (isBack ? 0.1 : 0.34 + 0.24 * draw()) * size;
    const at = { x: Math.cos(a) * o, z: Math.sin(a) * o };
    mat(planter, draw, TURF, {
      ...at,
      w: 0.4 * size,
      n: 120,
      flowers: isBack ? 0 : 90,
      row: near,
      h: 0.1 * size,
    });
    if (!isBack) continue;
    const w = 0.3 * size;
    if (main === R.violet && tall < 0.5) {
      lavender(planter, draw, TURF, {
        ...at,
        w,
        h: 0.34 * size,
        row: main,
        n: 26,
      });
      continue;
    }
    meadow(planter, draw, TURF, {
      ...at,
      w,
      h: (0.26 + 0.16 * tall) * size,
      n: 24,
      row: main,
      size: 0.025 * Math.sqrt(size),
    });
  }
}

export function ferns(
  { planter }: Growth,
  draw: Draw,
  ring: number,
  n: number,
  size: number,
): void {
  for (let i = 0; i < n; i++) {
    const a = i * 2.4 + draw();
    const o = ring * (0.86 + 0.24 * draw());
    footFern(planter, draw, {
      p: [Math.cos(a) * o, -0.03, Math.sin(a) * o],
      size: size * (0.7 + 0.6 * draw()),
    });
  }
}

/** Petals that have come down, lying flat and thinning outward. */
export function petals(
  { planter }: Growth,
  draw: Draw,
  reach: number,
  n: number,
): void {
  const { leaves } = planter.paint.bags;
  for (let i = 0; i < n; i++) {
    const a = draw() * TAU;
    const o = reach * Math.sqrt(draw()) * (0.7 + 0.5 * draw());
    const x = Math.cos(a) * o;
    const z = Math.sin(a) * o;
    if (fbm(x * 0.6 + 3, z * 0.6, 2) < 0.42) continue;
    leaves.add({
      p: [x, 0.02, z],
      n: UP,
      dir: [draw() - 0.5, 0, draw() - 0.5],
      w: 0.028 * (0.6 + 0.7 * draw()),
      h: 0.028 * (0.5 + 0.4 * draw()),
      mark: oneOf([MARK.dab, MARK.dots, MARK.birch], draw),
      row: R.blossom,
      tone: 0.12 + 0.05 * (draw() - 0.5),
      face: 0.15,
      lift: 0.01,
      seed: draw(),
    });
  }
}
