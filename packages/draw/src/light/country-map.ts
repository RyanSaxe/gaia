// Which countries' colors lie where, seen from above. A surface that runs through more
// than two of them has to look them up here for every pixel.

import { UNITS } from "../gl/units.ts";
import { smoothly, textureOn } from "./texture.ts";

/** A plan of the land round its middle. */
export interface CountryMap {
  /** Points along each side, and the meters they cover. */
  readonly n: number;
  readonly span: number;
  /** For each point, row by row, how much of each of the first four countries is there, 0 to 255. Then the same for the next four. */
  readonly shares: Uint8Array;
}

/** Countries in one layer of the picture. */
const IN_LAYER = 4;
export const layersOf = ({ n, shares }: CountryMap): number =>
  shares.length / (n * n * IN_LAYER);

export function countryPicture(
  gl: WebGL2RenderingContext,
  map: CountryMap,
): WebGLTexture {
  const { n, shares } = map;
  const target = gl.TEXTURE_2D_ARRAY;
  const made = textureOn(gl, UNITS.uPalMap, target, smoothly(gl));
  const layers = layersOf(map);
  gl.texStorage3D(target, 1, gl.RGBA8, n, n, layers);
  const all = [0, 0, 0, 0, n, n, layers] as const;
  gl.texSubImage3D(target, ...all, gl.RGBA, gl.UNSIGNED_BYTE, shares);
  return made;
}

/** The least and the most x and z of a piece of land. */
export interface Extent {
  readonly x: readonly [least: number, most: number];
  readonly z: readonly [least: number, most: number];
}

/** How far past its edge a piece still takes colors, because the picture is read smoothly. */
const BRIM = 2;

/** Says whether more than two countries meet in a piece of land. */
export function crossroadsIn(map: CountryMap): (extent: Extent) => boolean {
  const { n, span, shares } = map;
  const present = new Uint8Array(n * n);
  for (let i = 0; i < shares.length; i++) {
    if (shares[i] === 0) continue;
    const layer = Math.floor(i / (n * n * IN_LAYER));
    const point = Math.floor(i / IN_LAYER) % (n * n);
    const country = layer * IN_LAYER + (i % IN_LAYER);
    present[point] = (present[point] as number) | (1 << country);
  }
  const point = (meters: number): number =>
    Math.floor((meters / span + 0.5) * n);
  return ({ x, z }) => {
    const [left, right] = [point(x[0] - BRIM), point(x[1] + BRIM)];
    const [low, high] = [point(z[0] - BRIM), point(z[1] + BRIM)];
    let found = 0;
    for (let j = Math.max(0, low); j <= Math.min(n - 1, high); j++) {
      for (let i = Math.max(0, left); i <= Math.min(n - 1, right); i++) {
        found |= present[j * n + i] as number;
      }
    }
    // Two are taken away, and what is left is a third.
    found &= found - 1;
    found &= found - 1;
    return found !== 0;
  };
}
