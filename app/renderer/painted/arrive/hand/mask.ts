// Where something is and where not, as 1 and 0 for every spot of a small picture.

import type { Grid } from "./raster.ts";

export type Mask = Uint8Array;

export function maskOf(count: number, isThere: (i: number) => boolean): Mask {
  const mask = new Uint8Array(count);
  for (let i = 0; i < count; i++) mask[i] = isThere(i) ? 1 : 0;
  return mask;
}

/** Gives every spot `value` that has one with it within `reach` along the run. */
function spreadAlong(
  from: Mask,
  to: Mask,
  start: number,
  step: number,
  count: number,
  reach: number,
  value: 0 | 1,
): void {
  let near = 0;
  for (let i = -reach; i < count; i++) {
    const comes = i + reach;
    const goes = i - reach - 1;
    if (comes < count && from[start + comes * step] === value) near++;
    if (goes >= 0 && from[start + goes * step] === value) near--;
    if (i >= 0) to[start + i * step] = near > 0 ? value : 1 - value;
  }
}

function spread(
  mask: Mask,
  { width, height }: Grid,
  size: number,
  value: 0 | 1,
): Mask {
  const reach = size >> 1;
  const across = new Uint8Array(mask.length);
  const both = new Uint8Array(mask.length);
  for (let y = 0; y < height; y++) {
    spreadAlong(mask, across, y * width, 1, width, reach, value);
  }
  for (let x = 0; x < width; x++) {
    spreadAlong(across, both, x, width, height, reach, value);
  }
  return both;
}

export const wider = (mask: Mask, grid: Grid, size: number): Mask =>
  spread(mask, grid, size, 1);
const thinner = (mask: Mask, grid: Grid, size: number): Mask =>
  spread(mask, grid, size, 0);
/** Only what is at least so thick. */
export const thick = (mask: Mask, grid: Grid, size: number): Mask =>
  wider(thinner(mask, grid, size), grid, size);
/** With its small gaps closed. */
export const shut = (mask: Mask, grid: Grid, size: number): Mask =>
  thinner(wider(mask, grid, size), grid, size);

export const sumOf = (mask: Mask): number => mask.reduce((a, b) => a + b, 0);

/** Spots that hang together, and the box round them. */
export interface Piece {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly spots: readonly number[];
}

/** The spots of a mask round one of them, that one not. */
function* roundIn(mask: Mask, grid: Grid, i: number): Generator<number> {
  const { width, height } = grid;
  const x = i % width;
  const y = Math.floor(i / width);
  for (let v = Math.max(0, y - 1); v <= Math.min(height - 1, y + 1); v++) {
    for (let u = Math.max(0, x - 1); u <= Math.min(width - 1, x + 1); u++) {
      const j = v * width + u;
      if (j !== i && mask[j] === 1) yield j;
    }
  }
}

function pieceFrom(
  start: number,
  mask: Mask,
  grid: Grid,
  seen: Uint8Array,
): Piece {
  const spots: number[] = [];
  const open = [start];
  let left = grid.width;
  let top = grid.height;
  let right = 0;
  let bottom = 0;
  seen[start] = 1;
  for (let i = open.pop(); i !== undefined; i = open.pop()) {
    const x = i % grid.width;
    const y = Math.floor(i / grid.width);
    spots.push(i);
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
    for (const j of roundIn(mask, grid, i)) {
      if (seen[j] === 1) continue;
      seen[j] = 1;
      open.push(j);
    }
  }
  const width = right - left + 1;
  const height = bottom - top + 1;
  return { x: left, y: top, width, height, spots };
}

/** Everything that hangs together, the upper ones first. */
export function piecesOf(mask: Mask, grid: Grid): Piece[] {
  const seen = new Uint8Array(mask.length);
  const pieces: Piece[] = [];
  for (let i = 0; i < mask.length; i++) {
    if (mask[i] === 1 && seen[i] === 0) {
      pieces.push(pieceFrom(i, mask, grid, seen));
    }
  }
  return pieces;
}
export const largestFirst = (a: Piece, b: Piece): number =>
  b.spots.length - a.spots.length;
