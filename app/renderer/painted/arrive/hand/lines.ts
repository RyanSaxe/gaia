// The straight edges of a small picture, as a hand would draw them.

import { type Grid, blurred } from "./raster.ts";

export type Point = readonly [x: number, y: number];
export type Way = readonly Point[];

export const apart = (a: Point, b: Point): number =>
  Math.hypot(b[0] - a[0], b[1] - a[1]);
export const endOf = (way: Way): Point => way.at(-1) as Point;
export const middleOf = (way: Way): Point => way[way.length >> 1] as Point;
export function lengthOf(way: Way): number {
  let length = 0;
  for (let i = 1; i < way.length; i++) {
    length += apart(way[i - 1] as Point, way[i] as Point);
  }
  return length;
}

/** A change of light weaker than this is no edge. */
const FAINT = 0.035;
/** So far a spot's direction may differ from that of its line, as an angle. */
const ASTRAY = 0.39;
const MOST_SPOTS = 1500;

interface Edges {
  readonly grid: Grid;
  /** How strongly the light changes, and which way the edge runs there. */
  readonly strong: Float32Array;
  readonly along: Float32Array;
  readonly isUsed: Uint8Array;
}

function edgesIn(grey: Float32Array, grid: Grid, soft: number): Edges {
  const { width, height } = grid;
  const light = blurred(grey, grid, 1, soft);
  const strong = new Float32Array(light.length);
  const along = new Float32Array(light.length);
  for (let y = 0; y < height - 1; y++) {
    for (let x = 0; x < width - 1; x++) {
      const i = y * width + x;
      const down = (light[i + width + 1] as number) - (light[i] as number);
      const up = (light[i + 1] as number) - (light[i + width] as number);
      const dx = down + up;
      const dy = down - up;
      const change = Math.hypot(dx, dy);
      strong[i] = change;
      if (change > FAINT) along[i] = Math.atan2(dx, -dy);
    }
  }
  return { grid, strong, along, isUsed: new Uint8Array(light.length) };
}

/** Spots round one, row after row. */
function roundOf(i: number, { width, height }: Grid): number[] {
  const x = i % width;
  const y = Math.floor(i / width);
  const round: number[] = [];
  for (let v = Math.max(0, y - 1); v <= Math.min(height - 1, y + 1); v++) {
    for (let u = Math.max(0, x - 1); u <= Math.min(width - 1, x + 1); u++) {
      round.push(v * width + u);
    }
  }
  return round;
}

/** All spots that hang together with one and whose light changes the same way. */
function grownFrom(start: number, edges: Edges): number[] {
  const { grid, strong, along, isUsed } = edges;
  const spots = [start];
  let angle = along[start] as number;
  let x = Math.cos(angle);
  let y = Math.sin(angle);
  isUsed[start] = 1;
  const fits = (i: number): boolean => {
    if (isUsed[i] === 1 || (strong[i] as number) <= FAINT) return false;
    const off = Math.abs((along[i] as number) - angle);
    return (off > Math.PI ? 2 * Math.PI - off : off) <= ASTRAY;
  };
  for (let k = 0; k < spots.length && k < MOST_SPOTS; k++) {
    for (const i of roundOf(spots[k] as number, grid)) {
      if (!fits(i)) continue;
      isUsed[i] = 1;
      spots.push(i);
      x += Math.cos(along[i] as number);
      y += Math.sin(along[i] as number);
      angle = Math.atan2(y, x);
    }
  }
  return spots;
}

/** The line through spots, unless they are too short or too broad for one. */
function lineThrough(
  spots: readonly number[],
  { grid: { width }, strong }: Edges,
  least: number,
): Way | undefined {
  let weight = 0;
  let midX = 0;
  let midY = 0;
  for (const i of spots) {
    const w = strong[i] as number;
    weight += w;
    midX += w * (i % width);
    midY += w * Math.floor(i / width);
  }
  midX /= weight;
  midY /= weight;
  let xx = 0;
  let yy = 0;
  let xy = 0;
  for (const i of spots) {
    const w = strong[i] as number;
    const dx = (i % width) - midX;
    const dy = Math.floor(i / width) - midY;
    xx += w * dx * dx;
    yy += w * dy * dy;
    xy += w * dx * dy;
  }
  const angle = 0.5 * Math.atan2(2 * xy, xx - yy);
  const ux = Math.cos(angle);
  const uy = Math.sin(angle);
  let from = 0;
  let to = 0;
  let broad = 0;
  for (const i of spots) {
    const dx = (i % width) - midX;
    const dy = Math.floor(i / width) - midY;
    const along = dx * ux + dy * uy;
    from = Math.min(from, along);
    to = Math.max(to, along);
    broad = Math.max(broad, Math.abs(dy * ux - dx * uy));
  }
  const length = to - from;
  if (length < least || broad > Math.max(2.2, length * 0.16)) return undefined;
  return [
    [midX + ux * from + 0.5, midY + uy * from + 0.5],
    [midX + ux * to + 0.5, midY + uy * to + 0.5],
  ];
}

/** Spots whose light changes the same way grow together, and what comes out long and thin is a line. `least` is the shortest that counts. */
export function straightIn(
  grey: Float32Array,
  grid: Grid,
  least: number,
  soft = 0.8,
): Way[] {
  const edges = edgesIn(grey, grid, soft);
  const { strong, isUsed } = edges;
  const strongest: number[] = [];
  for (let i = 0; i < strong.length; i++) {
    if ((strong[i] as number) > FAINT) strongest.push(i);
  }
  strongest.sort((a, b) => (strong[b] as number) - (strong[a] as number));
  const lines: Way[] = [];
  for (const start of strongest) {
    if (isUsed[start] === 1) continue;
    const spots = grownFrom(start, edges);
    if (spots.length < least) continue;
    const line = lineThrough(spots, edges, least);
    if (line !== undefined) lines.push(line);
  }
  return lines;
}

/** The same in a mask. Its thin bars need twice as many spots to have two sides. */
export function barsIn(mask: Uint8Array, { width, height }: Grid): Way[] {
  const twice = { width: width * 2, height: height * 2 };
  const grey = new Float32Array(twice.width * twice.height);
  const at = (x: number, y: number): number => mask[y * width + x] as number;
  for (let y = 0; y < twice.height; y++) {
    const fy = Math.max(0, y / 2 - 0.25);
    const top = Math.floor(fy);
    const below = Math.min(height - 1, top + 1);
    const v = fy - top;
    for (let x = 0; x < twice.width; x++) {
      const fx = Math.max(0, x / 2 - 0.25);
      const left = Math.floor(fx);
      const right = Math.min(width - 1, left + 1);
      const u = fx - left;
      grey[y * twice.width + x] =
        (at(left, top) * (1 - u) + at(right, top) * u) * (1 - v) +
        (at(left, below) * (1 - u) + at(right, below) * u) * v;
    }
  }
  return straightIn(grey, twice, 9, 1).map((line) =>
    line.map(([x, y]) => [x / 2, y / 2]),
  );
}
