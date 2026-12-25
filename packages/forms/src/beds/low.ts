// Low plants at the front of a bed: mats of tiny flowers, and lavender.

import { type Vec3, add, lerp, noise, oneOf } from "@gaia/numbers";
import { R } from "../paint/light.ts";
import { MARK, type Marks } from "../paint/marks.ts";
import {
  type Draw,
  UP,
  about,
  calm,
  level,
  strayed,
  wobble,
} from "./chance.ts";
import { mound } from "./mound.ts";
import type { Bed, Ground, Spot } from "./plot.ts";
import { wand } from "./spires.ts";

interface Mat extends Spot {
  /** How far it runs from its middle. */
  readonly w: number;
  readonly row: number;
  /** How many leaves and flowers it has, and how high it is. */
  readonly n?: number;
  readonly flowers?: number;
  readonly h?: number;
}

/** A mat about to be painted: how it runs out over its ground. */
interface Laid extends Mat {
  readonly ground: Ground;
  readonly h: number;
  /** Its own place in the noise. */
  readonly k: number;
}

/** Somewhere on a mat at a height from 0 to 1, and how far out that is. */
function placeOn(
  { x, z, w, h, k, ground }: Laid,
  draw: Draw,
  y: number,
): readonly [p: Vec3, out: number] {
  const a = draw() * 6.2832;
  const o =
    w *
    draw() ** 0.62 *
    (0.75 + 0.5 * noise(Math.cos(a) * 2 + k, Math.sin(a) * 2));
  const px = x + Math.cos(a) * o;
  const pz = z + Math.sin(a) * o;
  const high =
    y *
    h *
    (1.15 - (o / w) ** 2 * 0.8) *
    (0.7 + 0.8 * noise(px * 5 + k, pz * 5));
  return [[px, ground.height(px, pz) + high - 0.015, pz], o / w];
}

function leaf(bag: Marks, draw: Draw, laid: Laid): void {
  const { ground } = laid;
  const y = draw();
  const [p, out] = placeOn(laid, draw, y);
  const s = lerp(1.1, 0.6, out) * (0.7 + 0.6 * draw());
  if (ground.onPath(p[0], p[2]) > 0.25) return;
  // At its edge the mat takes the lawn's own light and color, so it melts into the grass.
  const isEdge = draw() < out * 1.25;
  bag.add({
    p,
    n: isEdge ? ground.normal(p[0], p[2]) : calm(about(UP, 0.7, draw), 0.8),
    dir: strayed(draw, 1, 0.5, 1),
    w: 0.04 * s,
    h: 0.032 * s,
    mark: oneOf([MARK.birch, MARK.leaves, MARK.birch], draw),
    row: isEdge ? R.lawn : oneOf([R.leaf, R.blue, R.deep], draw),
    tone: isEdge
      ? ground.tone(p[0], p[2]) - 0.03 + wobble(draw, 0.05)
      : lerp(-0.2, -0.05, y) + wobble(draw, 0.06),
    face: 0.55,
    seed: draw(),
    flex: 0.005,
  });
}

/** A handful of tiny flowers over a soft dab of their own color, so from a few strides off a mat of them reads as one drift. */
function handful(bag: Marks, draw: Draw, laid: Laid): void {
  const { k, row } = laid;
  const [c, out] = placeOn(laid, draw, 1.1);
  const tone = wobble(draw, 0.1) - 0.1;
  const isThin = noise(c[0] * 2.6 + k, c[2] * 2.6) < 0.46;
  if (isThin || laid.ground.onPath(c[0], c[2]) > 0.1) return;
  const s = 0.016 * lerp(1.15, 0.75, out);
  bag.add({
    p: add(c, [0, 0.02, 0]),
    n: calm(UP, 0.6),
    dir: level(draw, 1),
    w: s * 3,
    h: s * 2,
    mark: oneOf([MARK.blot, MARK.blot3], draw),
    row,
    tone: tone - 0.12,
    face: 0.4,
    lift: 0.01,
    seed: 0.5,
    flex: 0.005,
  });
  const many = Math.round(lerp(13, 6, out));
  for (let j = 0; j < many; j++) {
    const a = j * 2.4;
    const q = 0.085 * Math.sqrt((j + draw()) / many);
    bag.add({
      p: [
        c[0] + Math.cos(a) * q * 1.3,
        c[1] + 0.03 + 0.03 * draw(),
        c[2] + Math.sin(a) * q,
      ],
      n: calm(about(UP, 0.6, draw), 0.7),
      dir: level(draw, 1),
      w: s * lerp(0.7, 1.1, draw()),
      h: s * 0.8,
      mark: oneOf([MARK.petal, MARK.petal, MARK.dab], draw),
      row,
      tone: tone + wobble(draw, 0.08),
      face: 0.55,
      lift: 0.015,
      seed: 0.5,
      flex: 0.005,
    });
  }
}

/** Small leaves close to the earth, sown with drifts of tiny flowers. It thins into the grass at its edge. */
export function mat(
  { paint: { bags } }: Bed,
  draw: Draw,
  ground: Ground,
  { n = 230, flowers = 110, h = 0.1, ...where }: Mat,
): void {
  const laid = { ...where, h, ground, k: draw() * 99 };
  for (let i = 0; i < n; i++) leaf(bags.leaves, draw, laid);
  for (let i = 0; i < flowers / 11; i++) handful(bags.bloom, draw, laid);
}

interface Lavender extends Spot {
  readonly w: number;
  readonly h: number;
  readonly row?: number;
  readonly n?: number;
}

/** Lavender and catmint: a soft brush of wands. */
export function lavender(
  { paint }: Bed,
  draw: Draw,
  ground: Ground,
  { x, z, w, h, row = R.violet, n = 40 }: Lavender,
): void {
  mound(paint, draw, ground, {
    x,
    z,
    w: w * 0.8,
    h: h * 0.55,
    n: 150,
    size: 0.034,
    row: R.blue,
    marks: [MARK.streak, MARK.leaves],
  });
  for (let i = 0; i < n; i++) {
    const a = draw() * 6.2832;
    const o = w * 0.7 * Math.sqrt(draw());
    const px = x + Math.cos(a) * o;
    const pz = z + Math.sin(a) * o;
    const foot: Vec3 = [px, ground.height(px, pz), pz];
    wand(paint, draw, foot, h * (0.8 + 0.4 * draw()), { row });
  }
}
