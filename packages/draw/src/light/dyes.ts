// Ramps that have one flat dye each instead of their colors. A picture drawn with them
// tells which ramp every spot of it was painted from, whatever its light and shade.

import { COUNTRIES, RAMPS, type Ramp, STATES } from "@gaia/palettes";
import { UNITS } from "../gl/units.ts";
import { smoothly, textureOn } from "./texture.ts";

/** A number from 1 to 7 for some ramps. All others have 0. */
export type Dyes = Partial<Record<Ramp, number>>;

/** Each dye has every color in full or not at all, so it is told apart even where a light has tinged it. */
const FULL = 255;
const colorOf = (dye: number): number[] => [
  ...[1, 2, 4].map((bit) => ((dye & bit) === 0 ? 0 : FULL)),
  FULL,
];

/** The dye of a color that was read back from a picture, each part of it from 0 to 1. */
export const dyeIn = (red: number, green: number, blue: number): number =>
  [red, green, blue].reduce(
    (dye, color, i) => dye + (color > 0.5 ? 2 ** i : 0),
    0,
  );

/** The ramps of all countries with these dyes, bound where shaders look for them. */
export function dyedRamps(
  gl: WebGL2RenderingContext,
  dyes: Dyes,
): WebGLTexture {
  const target = gl.TEXTURE_3D;
  const picture = textureOn(gl, UNITS.uPalettes, target, smoothly(gl));
  const layers = COUNTRIES.length * STATES.length;
  const layer = RAMPS.flatMap((ramp) => colorOf(dyes[ramp] ?? 0));
  const all = Array.from({ length: layers }, () => layer).flat();
  const size = [1, RAMPS.length, layers] as const;
  const kind = [gl.RGBA, gl.UNSIGNED_BYTE] as const;
  gl.texStorage3D(target, 1, gl.RGBA8, ...size);
  const paint = Uint8Array.from(all);
  gl.texSubImage3D(target, 0, 0, 0, 0, ...size, ...kind, paint);
  return picture;
}
