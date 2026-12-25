// One cushion of heather. A slope of them is a low swell a hand deep and many
// strides wide, so each cushion is painted as part of a mass: a cool dark foot, a
// crown the light lies on, blossom in whole patches, and shade on the grass on
// the side away from the sun.

import { type Vec3, lerp, noise, oneOf, smooth } from "@gaia/numbers";
import { type Draw, UP, level, wobble } from "../beds/chance.ts";
import { R, SUNUP } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { normalized } from "../paint/turns.ts";
import type { Bags, Taker } from "../shrub/sow.ts";
import { ROUND } from "../shrub/strokes.ts";

const FLAT = Math.hypot(SUNUP[0], SUNUP[2]);
/** The way to the sun over the ground. */
const SUN = [SUNUP[0] / FLAT, SUNUP[2] / FLAT] as const;

export interface Heath {
  /** Half its width, and how tall it is, in meters. */
  readonly w: number;
  readonly high: number;
  /** The ramps of its leaves, of its blossom, and of the few flowers that differ. */
  readonly row: number;
  readonly bloom: number;
  readonly near: number;
}

/** A place on the dome: the way out from its middle, and how far it faces the sun, 0 to 1. */
interface Place {
  readonly p: Vec3;
  readonly out: readonly [x: number, z: number];
  readonly lit: number;
}

const moved = (at: Place, x: number, y: number, z: number): Place => ({
  ...at,
  p: [at.p[0] + x, at.p[1] + y, at.p[2] + z],
});

/** A cushion at the origin, on level ground. */
export function heath(
  bags: Pick<Bags, "grass" | "bloom">,
  draw: Draw,
  { w, high, row, bloom, near }: Heath,
): void {
  const turn = draw() * ROUND;
  const flat = lerp(0.62, 1, draw());
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  const k = draw() * 99;
  const domeAt = (a: number, t: number): Place => {
    const u = Math.cos(a) * t * w;
    const v = Math.sin(a) * t * w * flat;
    const x = u * cos - v * sin;
    const z = u * sin + v * cos;
    const puff = noise(x * 4.5 + k, z * 4.5);
    const toSun =
      (SUN[0] * x + SUN[1] * z) / w +
      0.55 * (1 - t) +
      0.5 * (puff - 0.5) -
      0.12;
    return {
      p: [x, high * (1 - t ** 2.4) * lerp(0.72, 1.18, puff), z],
      out: [x / w, z / w],
      lit: smooth(-0.75, 0.8, toSun),
    };
  };
  const anyWay = (): Vec3 => [wobble(draw, 0.7), 0.5, wobble(draw, 0.7)];
  const lay = (
    bag: Taker,
    { p, out }: Place,
    [half, tall]: readonly [half: number, tall: number],
    [mark, ramp, tone]: readonly [mark: number, ramp: number, tone: number],
    face: number,
    flex: number,
    dir = anyWay(),
  ): void =>
    bag.add({
      p,
      n: normalized([out[0] * 0.5, 1, out[1] * 0.5]),
      dir,
      w: half,
      h: tall,
      mark,
      row: ramp,
      tone,
      face,
      seed: draw(),
      flex,
    });
  for (let i = 0; i < 4; i++) {
    const o = w * lerp(0.35, 1.25, (i + draw()) / 4);
    const x = -SUN[0] * o + wobble(draw, w * 1.1);
    const z = -SUN[1] * o + wobble(draw, w * 1.1);
    const s = w * 0.36 * lerp(0.8, 1.2, draw());
    bags.grass.add({
      p: [x, 0.03, z],
      n: UP,
      dir: level(draw, 1),
      w: s * 1.3,
      h: s,
      mark: oneOf([MARK.ragged, MARK.leaves], draw),
      row,
      tone: -lerp(0.19, 0.08, smooth(0.5, 1.2, o / w)),
      face: 0,
      lift: 0.006,
      seed: draw(),
      flex: 0,
    });
  }
  // The body, from the foot up, so the light crown lies over the dark.
  for (let i = 0; i < 28; i++) {
    const a = i * 2.4 + draw();
    const at = domeAt(a, 0.98 * Math.sqrt(1 - (i + 0.3) / 28));
    const { lit } = at;
    const s = w * 0.27 * lerp(0.8, 1.2, draw());
    const ramp = lit + wobble(draw, 0.3) > 0.8 ? R.moss : row;
    const mark = oneOf([MARK.ragged, MARK.leaves, MARK.birch], draw);
    const tone =
      lerp(-0.165, -0.055, lit) +
      0.05 * smooth(0.8, 1, lit) +
      wobble(draw, 0.025);
    const low = moved(at, 0, -0.2 * s, 0);
    lay(bags.grass, low, [s, s * 0.72], [mark, ramp, tone], 0.45, 0.006);
  }
  // Blossom is soft patches of color on the crown first, then the spikes that stand along the top.
  for (let i = 0; i < 15; i++) {
    const at = domeAt(i * 2.4 + draw(), 0.74 * Math.sqrt((i + 0.5) / 15));
    const s = w * 0.14 * lerp(0.7, 1.3, draw());
    const mark = oneOf([MARK.birch, MARK.leaves, MARK.birch], draw);
    const tone = lerp(-0.21, -0.02, at.lit) + wobble(draw, 0.07);
    const above = moved(at, 0, 0.02, 0);
    lay(bags.bloom, above, [s, s * 0.62], [mark, bloom, tone], 0.5, 0.008);
  }
  for (let i = 0; i < 25; i++) {
    const at = domeAt(draw() * ROUND, 0.86 * Math.sqrt(draw()));
    const long = lerp(0.03, 0.055, draw()) * 1.35;
    const [x, z] = at.out;
    const ramp = draw() < 0.1 ? near : bloom;
    const mark = oneOf([MARK.dots, MARK.dots, MARK.birch], draw);
    const tone = lerp(-0.2, -0.01, at.lit) + wobble(draw, 0.05);
    const way: Vec3 = [
      x * 0.6 + wobble(draw, 0.3),
      1,
      z * 0.6 + wobble(draw, 0.3),
    ];
    const above = moved(at, x * long * 0.4, long * 0.75, z * long * 0.4);
    const size = [long, long * 0.6] as const;
    lay(bags.bloom, above, size, [mark, ramp, tone], 0.7, 0.012, way);
  }
}
