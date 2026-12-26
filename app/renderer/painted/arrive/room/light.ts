// The light on the wall of the painter's room and of the start room: that of the
// window at this hour, and after dark that of the lantern on the shelf.

import { lerp } from "@gaia/numbers";
import { LAMP, darknessOf } from "../../easel/wood/lamp.ts";
import { type Light, lightAt } from "./hours.ts";

/** What the wall is painted on, in meters from the middle of the room and from the floor. */
export const PAINTED = { x: -2.6, y: -0.1, width: 5.2, height: 3.9 } as const;

/** Small pictures of light, row after row from the upper left. */
export interface Shine {
  readonly width: number;
  readonly height: number;
  /** Four bytes for each spot, of which the last says nothing. */
  readonly data: ArrayLike<number>;
}
export interface Shines {
  /** What the window leaves of the full light by day, over all that is painted. */
  readonly window: Shine;
  /** The square root of how bright the lantern makes the wall, as a share of `BRIGHTEST`. */
  readonly lantern: Shine;
}
/** What the picture of the lantern's light covers, in meters from its middle and from the floor. */
const REACH = { x: -2, y: -0.1, width: 4.6, height: 3.5 } as const;
const BRIGHTEST = 2;

/** How strong its light is. */
const STRENGTH = 2.9;
/** Its light is a little wider than in truth, so that it reaches the canvas. */
const WIDER = 0.8;
/** The room is darker than its window tells once a lantern burns there. */
const DARKER = 0.8;

/** How much light a surface gives back, and the light on it by day. What hangs there is seen as brighter in the shade than the wall. */
interface Surface {
  readonly by: Light;
  readonly full: Light;
  readonly keeps: number;
}
const SURFACES = {
  wall: { by: [0.62, 0.6, 0.41], full: [0.93, 0.91, 0.78], keeps: 0 },
  picture: { by: [0.14, 0.14, 0.14], full: [0.5, 0.5, 0.5], keeps: 0.7 },
  /** What is painted with the light of the window already on it. */
  lit: { by: [0.62, 0.6, 0.41], full: [0.8, 0.8, 0.68], keeps: 1 },
} as const satisfies Readonly<Record<string, Surface>>;
export type SurfaceName = keyof typeof SURFACES;

/** How bright a painted color looks to light, and back. */
const lightOf = (color: number): number =>
  -Math.log(1 - Math.min(0.985, color ** 2.2)) / 1.15;
const colorOf = (light: number): number =>
  (1 - Math.exp(-1.15 * light)) ** (1 / 2.2);

/** The brightness at a place of the lantern's picture, between its spots. */
function lampAt({ width, height, data }: Shine, x: number, y: number): number {
  const u = ((x - REACH.x) / REACH.width) * width - 0.5;
  const v = (1 - (y - REACH.y) / REACH.height) * height - 0.5;
  const [i, j] = [Math.floor(u), Math.floor(v)];
  const at = (a: number, b: number): number => {
    const column = Math.min(width - 1, Math.max(0, a));
    const row = Math.min(height - 1, Math.max(0, b));
    return ((data[(row * width + column) * 4] as number) / 255) ** 2;
  };
  const upper = lerp(at(i, j), at(i + 1, j), u - i);
  const lower = lerp(at(i, j + 1), at(i + 1, j + 1), u - i);
  return lerp(upper, lower, v - j) * BRIGHTEST;
}

/** How much of the light comes from the lantern at an hour, 0 to 1. */
export const darkAt = (hour: number): number => darknessOf(lightAt(hour));

/** What such a picture of light has at a place of the wall, in meters. */
export function lightThere(
  { width, height, data }: Shine,
  { x, y }: { readonly x: number; readonly y: number },
): Light {
  const across = Math.floor(((x - PAINTED.x) / PAINTED.width) * width);
  const down = Math.floor((1 - (y - PAINTED.y) / PAINTED.height) * height);
  const column = Math.min(width - 1, Math.max(0, across));
  const row = Math.min(height - 1, Math.max(0, down));
  const at = (k: number): number =>
    (data[(row * width + column) * 4 + k] as number) / 255;
  return [at(0), at(1), at(2)];
}

/** By what the colors of a surface are multiplied all over the wall, as a picture as large as that of the window. `lantern` is where that stands. */
export function lightOn(
  name: SurfaceName,
  { window, lantern: lamp }: Shines,
  { hour, lantern }: { readonly hour: number; readonly lantern: number },
): Uint8ClampedArray<ArrayBuffer> {
  const { by, full, keeps }: Surface = SURFACES[name];
  const day = lightAt(hour);
  const dark = darknessOf(day);
  const { width, height, data } = window;
  const made = new Uint8ClampedArray(width * height * 4);
  const dim = lerp(1, DARKER, dark);
  for (let spot = 0; spot < width * height; spot++) {
    const x = PAINTED.x + (((spot % width) + 0.5) / width) * PAINTED.width;
    const row = Math.floor(spot / width);
    const y = PAINTED.y + (1 - (row + 0.5) / height) * PAINTED.height;
    const lit =
      dark > 0 ? dark * STRENGTH * lampAt(lamp, x - lantern, y) ** WIDER : 0;
    for (const k of [0, 1, 2] as const) {
      const share = (data[spot * 4 + k] as number) / 255;
      const own = lerp(share, 1, keeps) * day[k] * dim;
      const seen =
        lit === 0
          ? own
          : colorOf(lightOf(full[k] * own) + by[k] * lit * LAMP[k] ** 2.2) /
            full[k];
      made[spot * 4 + k] = 255 * seen;
    }
    made[spot * 4 + 3] = 255;
  }
  return made;
}
