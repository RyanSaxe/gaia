// The outline of a thing as a hand sees it: long, simple, and broken at the corners.

import { type Point, type Way, endOf, lengthOf } from "./lines.ts";
import { type Mask, type Piece, maskOf, piecesOf } from "./mask.ts";
import { type Grid, blurred } from "./raster.ts";

/** The eight neighbors of a spot, going round it. */
const ROUND = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
] as const;
const MOST_STEPS = 6000;
/** A turn sharper than this angle is a corner, and a line has at most so many points. */
const CORNER = 0.55;
const MOST_POINTS = 9;

/** Goes once round a piece, along its border. */
function ringOf(piece: Piece, mask: Mask, { width, height }: Grid): Point[] {
  const isOn = (x: number, y: number): boolean =>
    x >= 0 && y >= 0 && x < width && y < height && mask[y * width + x] === 1;
  const start = Math.min(...firstRow(piece, width));
  const x0 = start % width;
  const y0 = Math.floor(start / width);
  const ring: Point[] = [];
  let x = x0;
  let y = y0;
  let heading = 0;
  for (let k = 0; k < MOST_STEPS; k++) {
    ring.push([x, y]);
    const from = heading;
    const turn = ROUND.findIndex((_, q) => {
      const [dx, dy] = ROUND[(from + 6 + q) % 8] as Point;
      return isOn(x + dx, y + dy);
    });
    if (turn < 0) break;
    heading = (from + 6 + turn) % 8;
    const [dx, dy] = ROUND[heading] as Point;
    x += dx;
    y += dy;
    if (x === x0 && y === y0) break;
  }
  return ring;
}
const firstRow = ({ y, spots }: Piece, width: number): number[] =>
  spots.filter((i) => Math.floor(i / width) === y);

/** Leaves out every point that lies within `slack` of the line between its neighbors. */
function simpler(ring: readonly Point[], slack: number): Point[] {
  const isKept = new Uint8Array(ring.length);
  const cut = (from: number, to: number): void => {
    const [ax, ay] = ring[from] as Point;
    const [bx, by] = ring[to] as Point;
    const length = Math.hypot(bx - ax, by - ay) + 1e-6;
    let farthest = slack;
    let at = -1;
    for (let i = from + 1; i < to; i++) {
      const [x, y] = ring[i] as Point;
      const off =
        length < 1
          ? Math.hypot(x - ax, y - ay)
          : Math.abs((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / length;
      if (off <= farthest) continue;
      farthest = off;
      at = i;
    }
    if (at < 0) return;
    isKept[at] = 1;
    cut(from, at);
    cut(at, to);
  };
  const half = ring.length >> 1;
  for (const i of [0, half, ring.length - 1]) isKept[i] = 1;
  cut(0, half);
  cut(half, ring.length - 1);
  return ring.filter((_, i) => isKept[i] === 1);
}

function isCorner([ax, ay]: Point, [x, y]: Point, [bx, by]: Point): boolean {
  const u = [x - ax, y - ay] as const;
  const v = [bx - x, by - y] as const;
  const turn = Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]);
  return Math.abs(turn) > CORNER;
}

/** Breaks a ring at its corners, and where it runs along the edge of the picture. */
function brokenUp(ring: readonly Point[], grid: Grid, least: number): Way[] {
  const { width, height } = grid;
  const isAtEdge = ([x, y]: Point): boolean =>
    x < 2 || y < 2 || x > width - 3 || y > height - 3;
  const lines: Way[] = [];
  let line = ring.slice(0, 1);
  for (let i = 1; i < ring.length; i++) {
    const before = ring[i - 1] as Point;
    const point = ring[i] as Point;
    const after = ring[i + 1];
    line.push(point);
    if (isAtEdge(point) && isAtEdge(before)) {
      line = [point];
      continue;
    }
    const isEnd = after === undefined || line.length > MOST_POINTS;
    if (!isEnd && !isCorner(before, point, after)) continue;
    if (lengthOf(line) > least) lines.push(line);
    line = [endOf(line)];
  }
  return lines;
}

/** Where a thing is once it is seen so softly. */
function softly(mask: Mask, grid: Grid, soft: number): Mask {
  const seen = blurred(mask, grid, 1, soft);
  return maskOf(seen.length, (i) => (seen[i] as number) > 0.5);
}
/** The outlines of all pieces of a mask as closed rings with straight sides. What bends less than `slack` spots is one side. */
export function ringsOf(
  mask: Mask,
  grid: Grid,
  { soft, slack }: { soft: number; slack: number },
): Way[] {
  const isOn = softly(mask, grid, soft);
  return piecesOf(isOn, grid)
    .map((piece) => simpler(ringOf(piece, isOn, grid), slack))
    .filter((ring) => ring.length > 2);
}

/** All in spots: how softly the thing is seen, how much of its outline is left out, and the shortest line that counts. */
export function outlineOf(
  mask: Mask,
  grid: Grid,
  { soft, slack, least }: { soft: number; slack: number; least: number },
): Way[] {
  const isOn = softly(mask, grid, soft);
  return piecesOf(isOn, grid).flatMap((piece) => {
    if (piece.spots.length < least * 2) return [];
    const ring = ringOf(piece, isOn, grid);
    if (ring.length < least * 2) return [];
    return brokenUp(simpler(ring, slack), grid, least);
  });
}
