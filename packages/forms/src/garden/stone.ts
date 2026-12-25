// Dry stone: single worn stones, the faces they show in a wall, and the
// capstones along its top.

import { type Vec3, lerp, noise, oneOf } from "@gaia/numbers";
import { type Draw, UP, wobble } from "../beds/chance.ts";
import { R } from "../paint/light.ts";
import { MARK, type Mark } from "../paint/marks.ts";
import type { Paint } from "../paint/paint.ts";
import { normalized } from "../paint/turns.ts";
import { Surface } from "../surface.ts";
import { ROUND } from "../shrub/strokes.ts";
import { COURSE } from "./parts.ts";

/** One worn stone, half its size along each axis: flat where it was split, round at every edge. The smaller `square` is, the sharper its edges are. */
export function stone(
  draw: Draw,
  [a, b, c]: Vec3,
  square = 0.5,
  rings = 7,
): Surface {
  const sides = 12;
  const k = draw() * 90;
  const flat = (v: number): number => Math.sign(v) * Math.abs(v) ** square;
  const points: Vec3[] = [];
  const index: number[] = [];
  for (let j = 0; j <= rings; j++) {
    const v = Math.PI * (j / rings);
    for (let i = 0; i < sides; i++) {
      const u = (i / sides) * ROUND;
      const x = flat(Math.cos(u)) * flat(Math.sin(v));
      const y = flat(Math.cos(v));
      const z = flat(Math.sin(u)) * flat(Math.sin(v));
      const lump = noise(x * 1.3 + k, z * 1.3 + y * 1.7 + k) - 0.5;
      const o = 1 + 0.16 * lump;
      points.push([x * a * o, y * b * o, z * c * o]);
      if (j === rings) continue;
      const p = j * sides + i;
      const q = j * sides + ((i + 1) % sides);
      index.push(p, q, p + sides, q, q + sides, p + sides);
    }
  }
  return Surface.of(points, index);
}

interface Face {
  /** A place on the face so far along it and up from the middle of the stone. */
  readonly at: (along: number, up: number) => Vec3;
  readonly n: Vec3;
  /** The way the course runs, half the length of the stone, and its value. */
  readonly dir: Vec3;
  readonly l: number;
  readonly tone: number;
}

/** The shade and the grain that draw one stone in the face of a wall. */
export function faceOf(
  draw: Draw,
  { at, n, dir, l, tone }: Face,
): readonly Mark[] {
  const lay = (
    p: Vec3,
    [w, h]: readonly [number, number],
    way: Vec3,
    value: number,
    lift: number,
  ): Mark => ({
    p,
    n,
    dir: way,
    w,
    h,
    mark: MARK.streak,
    row: R.stone,
    tone: value,
    face: 0,
    lift,
    seed: draw(),
  });
  const high = COURSE * lerp(1.05, 1.35, draw());
  const row = draw() < 0.12 ? R.lichen : R.stone;
  const body = lay(at(0, 0), [l, high], dir, tone, 0.01);
  const out: Mark[] = [{ ...body, mark: MARK.flat, row }];
  if (draw() < 0.8) {
    const p = at(0, -COURSE / 2);
    out.push(lay(p, [l * 1.05, 0.024], dir, tone - 0.17, 0.016));
  }
  if (draw() < 0.65) {
    const p = at(l * 0.98, 0);
    out.push(lay(p, [COURSE * 0.5, 0.02], UP, tone - 0.15, 0.016));
  }
  if (draw() < 0.3) {
    const p = at(0, COURSE * 0.3);
    out.push(lay(p, [l * 0.7, 0.02], dir, tone + 0.07, 0.014));
  }
  return out;
}

/** What a dab on a capstone is painted with. */
function wornRow(draw: Draw, row: number): number {
  if (draw() < 0.3) return R.lichen;
  return draw() < 0.25 ? R.moss : row;
}

/** A capstone, dabbed with lichen and worn along its edges. */
export function cope(
  { wood, bags: { solids } }: Paint,
  draw: Draw,
  size: Vec3,
): void {
  const [a, b, c] = size;
  const tone = wobble(draw, 0.09) - 0.06;
  const row = draw() < 0.25 ? R.lichen : R.stone;
  wood.add(stone(draw, size, 0.36, 6), row, tone);
  for (let i = 0; i < 6; i++) {
    const isTop = i < 4;
    const u = wobble(draw, 1.5) * a;
    const v = wobble(draw, 1.4) * c;
    const e = draw() < 0.5 ? -1 : 1;
    solids.add({
      p: isTop ? [u, b, v] : [u, wobble(draw, b), e * c],
      n: isTop ? UP : normalized([0, 0.2, e]),
      dir: [1, 0, wobble(draw, 0.7)],
      w: lerp(0.04, 0.09, draw()),
      h: lerp(0.025, 0.05, draw()),
      mark: oneOf([MARK.ragged, MARK.blot, MARK.blot3], draw),
      row: wornRow(draw, row),
      tone: tone + wobble(draw, 0.1) - (isTop ? 0 : 0.03),
      face: 0,
      lift: 0.014,
      seed: draw(),
    });
  }
}
