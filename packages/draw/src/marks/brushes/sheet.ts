// The sheet of brushes as the chip reads it. Its alpha says where a brush paints, and
// its red how light: hairs that run along it, or the light and dark of a petal and of
// a bell.

import { MARK } from "@gaia/forms";
import { clamp, fbm, lerp, smooth } from "@gaia/numbers";
import { bindApart } from "../chip/strip.ts";
import { SHEET, SIDE, silhouettes } from "./shapes.ts";

/** Numbers for each pixel. */
const PER = 4;
const ALPHA = 3;

/** How light a bell is at a place from its middle: its mouth has a pale rim and is dark inside. */
function bell(x: number, y: number): number {
  const rim = Math.hypot(x / 78, (y - 66) / 38);
  const mouth = Math.hypot(x / 46, (y - 62) / 21);
  const side = 0.5 + 0.1 * (-y / 128) - 0.12 * (x / 80);
  const lit =
    y > 20
      ? lerp(side, 0.92, smooth(0.55, 0.95, rim) * smooth(20, 48, y))
      : side;
  return lerp(lit, 0.12, smooth(1.15, 0.7, mouth));
}

/** A petal is dark in the middle of its flower. */
function petal(x: number, y: number): number {
  const out = Math.hypot(x, y) / 100;
  const light = lerp(0.2, 0.52, smooth(0.1, 0.32, out));
  return light + 0.3 * smooth(0.5, 0.95, out);
}

const LIGHT = new Map([
  [MARK.blot2 as number, bell],
  [MARK.petal, petal],
]);

function lightAt(x: number, y: number): number {
  const own = LIGHT.get(Math.floor(x / SIDE) + 4 * Math.floor(y / SIDE));
  if (own === undefined) return 128 + 90 * (fbm(x / 60, y / 9, 3) - 0.5);
  return clamp(own((x % SIDE) - SIDE / 2, (y % SIDE) - SIDE / 2)) * 255;
}

/** Rows that are painted in one go, in about three milliseconds. */
const AT_ONCE = 32;

function* painted(): Generator<void, Uint8Array> {
  const pixels = new Uint8Array(SHEET * SHEET * PER);
  const shapes = yield* silhouettes();
  for (let y = 0; y < SHEET; y++) {
    if (y % AT_ONCE === 0) yield;
    for (let x = 0; x < SHEET; x++) {
      const i = y * SHEET + x;
      pixels[i * PER] = lightAt(x, y);
      pixels[i * PER + ALPHA] = shapes[i * PER + ALPHA] as number;
    }
  }
  return pixels;
}

/** Four pixels become one. */
function halved(from: Uint8Array, wide: number): Uint8Array {
  const side = wide / 2;
  const pixels = new Uint8Array(side * side * PER);
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      for (let k = 0; k < PER; k++) {
        const o = (y * 2 * wide + x * 2) * PER + k;
        const below = o + wide * PER;
        const sum =
          (from[o] as number) +
          (from[o + PER] as number) +
          (from[below] as number) +
          (from[below + PER] as number);
        pixels[(y * side + x) * PER + k] = sum / 4;
      }
    }
  }
  return pixels;
}

/** The share of the sheet that is painted, if all alpha were so many times as much. */
function covered(pixels: Uint8Array, times = 1): number {
  let count = 0;
  for (let i = ALPHA; i < pixels.length; i += PER) {
    if ((pixels[i] as number) * times > 127) count++;
  }
  return count / (pixels.length / PER);
}

/** Levels finer than this keep the brushes apart. */
const APART = 16;

/** Makes a small level paint as large a share as the first does. Otherwise leaves would grow thin with distance. */
function keeping(pixels: Uint8Array, share: number): Uint8Array {
  let [low, high] = [0.4, 5];
  for (let i = 0; i < 9; i++) {
    const times = (low + high) / 2;
    if (covered(pixels, times) < share) low = times;
    else high = times;
  }
  const kept = pixels.slice();
  for (let i = ALPHA; i < kept.length; i += PER) {
    kept[i] = Math.min(255, (kept[i] as number) * low);
  }
  return kept;
}

/** The whole sheet, and every smaller level of it down to one pixel. It takes a tenth of a second, so it stops now and then for whoever has something else to do. */
export function* sheetOfBrushes(): Generator<void, readonly Uint8Array[]> {
  let pixels = yield* painted();
  yield;
  const share = covered(pixels);
  const levels = [pixels];
  for (let wide = SHEET; wide > 1; wide /= 2) {
    yield;
    pixels = halved(pixels, wide);
    yield;
    levels.push(wide / 2 >= APART ? keeping(pixels, share) : pixels);
  }
  return levels;
}

const pause = (): Promise<void> =>
  new Promise((go) => {
    setTimeout(go);
  });

/** Paints the sheet without holding up the page, and puts it on the chip. */
export async function brushesOn(
  gl: WebGL2RenderingContext,
): Promise<WebGLTexture> {
  const painting = sheetOfBrushes();
  let step = painting.next();
  while (step.done !== true) {
    await pause();
    step = painting.next();
  }
  return uploaded(gl, step.value);
}

function uploaded(
  gl: WebGL2RenderingContext,
  levels: readonly Uint8Array[],
): WebGLTexture {
  const texture = gl.createTexture();
  bindApart(gl, texture);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texStorage2D(gl.TEXTURE_2D, levels.length, gl.RGBA8, SHEET, SHEET);
  for (const [i, pixels] of levels.entries()) {
    const side = SHEET >> i;
    gl.texSubImage2D(
      gl.TEXTURE_2D,
      i,
      0,
      0,
      side,
      side,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      pixels,
    );
  }
  for (const [what, value] of [
    [gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR],
    [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
    [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
    [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
  ] as const) {
    gl.texParameteri(gl.TEXTURE_2D, what, value);
  }
  const sharper = gl.getExtension("EXT_texture_filter_anisotropic");
  if (sharper) {
    gl.texParameteri(gl.TEXTURE_2D, sharper.TEXTURE_MAX_ANISOTROPY_EXT, 2);
  }
  return texture;
}
