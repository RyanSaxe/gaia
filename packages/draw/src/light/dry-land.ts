// How dry the land is, seen from above. A change of health changes this picture and
// nothing else.

import { clamp } from "@gaia/numbers";
import { UNITS } from "../gl/units.ts";
import { smoothly, textureOn } from "./texture.ts";

/** A plan of the land round its middle. */
export interface DryMap {
  /** Points along each side, and the meters they cover. */
  readonly n: number;
  readonly span: number;
  /** For each point, row by row, 0 where it is green, 127 in a dry summer and 255 where the land has failed. */
  readonly data: Uint8Array;
}

export function dryPicture(
  gl: WebGL2RenderingContext,
  { n, data }: DryMap,
): WebGLTexture {
  const made = textureOn(gl, UNITS.uDry, gl.TEXTURE_2D, smoothly(gl));
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, n, n);
  const all = [0, 0, 0, n, n] as const;
  gl.texSubImage2D(gl.TEXTURE_2D, ...all, gl.RED, gl.UNSIGNED_BYTE, data);
  return made;
}

/** Meters along the side of a cell that the air is worked out for. */
const CELL = 20;
/** So many cells about a place count, the nearer the more. */
const REACH = 2.5;

/** Says how far the land round a place has failed, 0 to 1. It has no edges, because air has none: it changes over the length of a walk. */
export function failureRound({
  n,
  span,
  data,
}: DryMap): (x: number, z: number) => number {
  const cells = Math.max(1, Math.round(span / CELL));
  const share = new Float32Array(cells * cells);
  const points = new Uint32Array(cells * cells);
  const cellOf = (i: number): number => Math.floor((i * cells) / n);
  for (let k = 0; k < n * n; k++) {
    const cell = cellOf(Math.floor(k / n)) * cells + cellOf(k % n);
    const failed = Math.max(0, (data[k] as number) / 127.5 - 1);
    share[cell] = (share[cell] as number) + failed;
    points[cell] = (points[cell] as number) + 1;
  }
  for (let k = 0; k < share.length; k++) {
    share[k] = (share[k] as number) / Math.max(1, points[k] as number);
  }
  const at = (i: number, j: number): number =>
    i === clamp(i, 0, cells - 1) && j === clamp(j, 0, cells - 1)
      ? (share[j * cells + i] as number)
      : 0;
  return (x, z) => {
    const u = (x / span + 0.5) * cells - 0.5;
    const v = (z / span + 0.5) * cells - 0.5;
    let sum = 0;
    let all = 0;
    for (let j = Math.floor(v) - 2; j <= Math.floor(v) + 3; j++) {
      for (let i = Math.floor(u) - 2; i <= Math.floor(u) + 3; i++) {
        const off = (i - u) ** 2 + (j - v) ** 2;
        const w = Math.max(0, 1 - off / (REACH * REACH)) ** 2;
        all += w;
        sum += w * at(i, j);
      }
    }
    return all === 0 ? 0 : sum / all;
  };
}
