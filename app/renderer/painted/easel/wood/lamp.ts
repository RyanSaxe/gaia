// The light at the easel. After dark a lantern hangs over the picture.

import { clamp, lerp } from "@gaia/numbers";
import { type Hung, type Plank, type Spot, WOOD } from "../furniture.ts";
import type { HourLight } from "../owner.ts";

/** The color of the lantern's light. */
export const LAMP: HourLight = [1.02, 0.84, 0.58];
/** The grain of what is no wood but glass that shines. */
const GLASS = 32;

/** How much of the light comes from the lantern, from 0 by day to 1 at night. */
export const darknessOf = ([r, g, b]: HourLight): number =>
  clamp((0.8 - (0.3 * r + 0.59 * g + 0.11 * b)) / 0.22);

export function lampLight(light: HourLight): HourLight {
  const dark = darknessOf(light);
  return [LAMP[0] * dark, LAMP[1] * dark, LAMP[2] * dark];
}

/** The light on wood and paper near the lantern. */
export function nearLamp(light: HourLight): HourLight {
  const share = darknessOf(light) * 0.85;
  const part = (c: 0 | 1 | 2): number =>
    light[c] + (LAMP[c] * 0.82 - light[c]) * share;
  return [part(0), part(1), part(2)];
}

/** The light on a spot of the picture, from 0 to 1 from its upper left, as the shader lays it on what hangs there. */
export function lightOnPicture(
  light: HourLight,
  [u, v]: readonly [number, number],
): HourLight {
  const down = Math.hypot((u - 0.5) * 1.1, (v + 0.1) * 0.85);
  const share = clamp(1.15 - 0.62 * down) * darknessOf(light);
  const part = (c: 0 | 1 | 2): number =>
    lerp(light[c], (LAMP[c] / LAMP[0]) * (1.1 - 0.34 * down), share);
  return [part(0), part(1), part(2)];
}

/** Meters before the picture at which it hangs. */
const BEFORE = -0.1;

/** Where the light comes from. */
export const flameOf = ({ x, top }: Hung): Spot => [
  x,
  top + WOOD.frame - 0.022,
  BEFORE,
];

const piece = (from: Spot, to: Spot, half: number, grain: number): Plank => ({
  from,
  to,
  half,
  grain,
  stands: false,
});

/** The lantern: an arm, its hook, a cap, the lit glass and its foot. */
export function lanternOf({ x, top }: Hung): Plank[] {
  const y = top + WOOD.frame + 0.022;
  return [
    piece([x, top + 0.064, 0.02], [x, top + 0.064, BEFORE], 0.006, 8.5),
    piece([x, top + 0.067, BEFORE], [x, y - 0.012, BEFORE], 0.003, 8.5),
    piece(
      [x - 0.02, y - 0.014, BEFORE],
      [x + 0.02, y - 0.014, BEFORE],
      0.006,
      8.7,
    ),
    piece([x, y - 0.018, BEFORE], [x, y - 0.072, BEFORE], 0.018, GLASS),
    piece(
      [x - 0.021, y - 0.075, BEFORE],
      [x + 0.021, y - 0.075, BEFORE],
      0.005,
      8.9,
    ),
  ];
}
