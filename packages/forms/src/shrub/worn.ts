// Round things that have stood in a garden for long: turned out of stone or
// wood, a little out of true, and mossy toward the ground.

import { type Vec3, dot, fbm, lerp, oneOf, smooth } from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import { turnedOf } from "../bodies.ts";
import { R, SUNUP } from "../paint/light.ts";
import { MARK, type Marks } from "../paint/marks.ts";
import type { Paint } from "../paint/paint.ts";
import { Surface } from "../surface.ts";
import { ROUND, anyWay } from "./strokes.ts";

export interface Turned {
  /** Its outline from its foot up, as radius and height. */
  readonly outline: readonly (readonly [radius: number, height: number])[];
  readonly row: number;
  readonly tone?: number;
  readonly sides?: number;
  /** How rough it is, and how deep its ribs are. */
  readonly rough?: number;
  readonly ribs?: number;
  /** Where it stands, and how far it leans, in radians. */
  readonly x?: number;
  readonly z?: number;
  readonly tilt?: number;
}
const TURNED = {
  tone: -0.1,
  sides: 22,
  rough: 0.03,
  ribs: 0,
  x: 0,
  z: 0,
  tilt: 0,
} as const;

export function lathed({ wood }: Paint, draw: Draw, asked: Turned): void {
  const { outline, row, tone, sides, rough, ribs, x, z, tilt } = {
    ...TURNED,
    ...asked,
  };
  const body = turnedOf(outline, sides);
  const k = draw() * 50;
  const places = Array.from({ length: body.count }, (_, i) => body.place(i));
  const points = places.map(([px, py, pz]): Vec3 => {
    const a = Math.atan2(pz, px);
    const wide =
      1 +
      rough * (fbm(px * 6 + k, pz * 6 + py * 5, 2) - 0.5) * 2 +
      ribs * Math.sin(a * 5 + k + 2 * Math.sin(a * 2));
    return [px * wide, py, pz * wide];
  });
  const tones = places.map(
    ([px, py, pz]) =>
      tone -
      0.16 * smooth(0.4, 0, py) +
      0.2 * (fbm(px * 3 + k, py * 2.4 + pz * 3, 2) - 0.5) +
      0.12 * (fbm(px * 11 + k, py * 5 + pz * 11, 2) - 0.5),
  );
  const worn = Surface.of(points, body.index, tones);
  wood.add(worn.turnedZ(tilt).shifted(x, 0, z).relit(), row);
}

/** Moss and stains over a round post, thickest low and on the shaded side. */
export function weathered(
  bag: Marks,
  draw: Draw,
  radius: (y: number) => number,
  high: number,
  n: number,
): void {
  for (let i = 0; i < n; i++) {
    const y = high * draw() ** 1.5;
    const a = draw() * ROUND;
    const out: Vec3 = [Math.cos(a), 0, Math.sin(a)];
    const o = radius(y) * 1.02;
    const s = lerp(0.02, 0.045, draw());
    const to = dot(out, SUNUP);
    const damp = fbm(out[0] * 2 + y * 4, out[2] * 2 + y * 3, 2);
    if (damp < 0.37 + 0.25 * (y / high) + 0.12 * to) continue;
    bag.add({
      p: [out[0] * o, y, out[2] * o],
      n: out,
      dir: anyWay(draw),
      w: s,
      h: s * 0.7,
      mark: oneOf([MARK.blot, MARK.ragged, MARK.blot3], draw),
      row: oneOf([R.moss, R.moss, R.lichen], draw),
      tone: -0.2 + 0.12 * to + wobble(draw, 0.05),
      face: 0,
      lift: 0.008,
      flex: 0,
      seed: 0.5,
    });
  }
}
