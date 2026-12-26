// From meters round the easel to corners on the screen.

import { AHEAD, type Corners, type Plank, type Spot } from "../furniture.ts";

/** What the easel is drawn on, in real pixels, and the slope of the upper edge of the view (the tangent of half its angle). */
export interface Screen {
  readonly width: number;
  readonly height: number;
  readonly lens: number;
}

/** Numbers of one corner: every list of corners has two vectors of four. */
export const PER_CORNER = 8;
/** Nothing nearer to the eye than this is drawn, in meters. */
const NEAREST = 0.06;

/** Where a spot lies on the screen, from -1 to 1, to the right and up. */
export function onScreen(
  [x, y, z]: Spot,
  { width, height, lens }: Screen,
): readonly [x: number, y: number] {
  const deep = AHEAD + z;
  return [x / (deep * lens * (width / height)), y / (deep * lens)];
}

/** Meters at a distance as real pixels. */
export const pixelsOf = (
  meters: number,
  deep: number,
  { height, lens }: Screen,
): number => (meters / (deep * lens)) * (height / 2);

/** The corners of straight pieces of wood, the farthest first. A corner says how far along the wood it is, how far across from -1 to 1, half its width in pixels, the length of wood that ends in the grass, and its grain. */
export function plankCorners(
  planks: readonly Plank[],
  screen: Screen,
): Float32Array {
  const { width, height } = screen;
  const corners = planks.flatMap(({ from, to, half, grain, stands }) => {
    if (Math.max(from[2], to[2]) + AHEAD < NEAREST) return [];
    const [a, b] = [from, to].map((end) => {
      const z = Math.max(end[2], NEAREST - AHEAD);
      const [x, y] = onScreen([end[0], end[1], z], screen);
      const wide = pixelsOf(half, AHEAD + z, screen);
      return { x: (x * width) / 2, y: (y * height) / 2, wide };
    }) as [End, End];
    const [across, up] = lightSide(a, b);
    const long = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
    const at = ({ x, y, wide }: End, side: -1 | 1, along: number): number[] => {
      const out = side * (wide + 1);
      return [
        ((x + across * out) * 2) / width,
        ((y + up * out) * 2) / height,
        along,
        (side * (wide + 1)) / wide,
        wide,
        stands ? long : 0,
        grain,
        0,
      ];
    };
    const [p, q, r, s] = [
      at(a, 1, 0),
      at(a, -1, 0),
      at(b, 1, long),
      at(b, -1, long),
    ];
    return [...p, ...q, ...r, ...r, ...q, ...s];
  });
  return new Float32Array(corners);
}

/** An end of a piece of wood in pixels from the middle of the screen. */
interface End {
  readonly x: number;
  readonly y: number;
  readonly wide: number;
}
/** The way across a piece of wood toward the side that the light falls on: up, and to the left where it stands upright. */
function lightSide(a: End, b: End): readonly [across: number, up: number] {
  const long = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const across = -(b.y - a.y) / long;
  const up = (b.x - a.x) / long;
  const isTurned = up < 0 || (Math.abs(up) < 0.2 && across > 0);
  return isTurned ? [-across, -up] : [across, up];
}

/** Two triangles for a flat thing, with the place on its picture. They keep their distance, so the picture is seen in true perspective. */
export function flatCorners(corners: Corners, screen: Screen): Float32Array {
  const { width, height, lens } = screen;
  const places = [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ] as const;
  const numbers = ([0, 3, 1, 1, 3, 2] as const).flatMap((i) => {
    const [x, y, z] = corners[i];
    const deep = Math.max(0.05, AHEAD + z);
    const across = x / (lens * (width / height));
    return [across, y / lens, 0, deep, ...places[i], 0, 0];
  });
  return new Float32Array(numbers);
}
