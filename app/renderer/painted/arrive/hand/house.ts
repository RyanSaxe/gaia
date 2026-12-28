// What a house is made of, as the world knows it: its walls and roofs as planes, and
// on them beams, windows and the door.

import { type Material, MATERIALS, type Seen } from "../seen.ts";
import {
  type Mask,
  type Piece,
  largestFirst,
  maskOf,
  piecesOf,
  shut,
  sumOf,
  thick,
  wider,
} from "./mask.ts";
import { type Grid, blur } from "./raster.ts";
import type { Color } from "./stroke.ts";

export const PARTS = [
  "planes",
  "roof",
  "beam",
  "window",
  "frame",
  "door",
  "stone",
  "post",
  "bloom",
] as const;
export type PartName = (typeof PARTS)[number];

/** A window as one dark plane. */
export interface Pane extends Piece {
  readonly color: Color;
}

export interface House {
  /** All spots that belong to it, and those right beside them. */
  readonly own: Mask;
  /** Its planes, windows and doors. */
  readonly mask: Mask;
  /** The picture without what lies on walls and roofs. */
  readonly plain: Float32Array;
  readonly parts?: Readonly<Record<PartName, Mask>>;
  readonly panes: readonly Pane[];
}

/** A roof smaller than this share of the picture is none. */
const LEAST_ROOF = 0.003;
/** Reference spot count of a full-screen scene picture used to scale window thresholds. */
const SCENE_SPOTS = 248 * 140;

function hasWindowSize(
  { width, height, spots }: Piece,
  grid: Grid,
  confirmedGlass: boolean,
): boolean {
  const areaScale = Math.min(1, (grid.width * grid.height) / SCENE_SPOTS);
  if (confirmedGlass) {
    const minSpots = Math.max(10, Math.round(10 * areaScale));
    return spots.length >= minSpots && width >= 3 && height >= 3;
  }
  return spots.length > Math.round(30 * areaScale) && width > 5 && height > 6;
}

/** Whether a piece of glass is a window: large enough, full enough, and with a white frame round it. */
function isWindow(
  piece: Piece,
  grid: Grid,
  isWhite: (i: number) => boolean,
  isGlass: (i: number) => boolean,
): boolean {
  const { x, y, width, height, spots } = piece;
  if (!hasWindowSize(piece, grid, spots.some(isGlass))) return false;
  if (spots.length <= 0.45 * width * height) return false;
  const left = Math.max(0, x - 3);
  const right = Math.min(grid.width, x + width + 3);
  const top = Math.max(0, y - 3);
  const bottom = Math.min(grid.height, y + height + 3);
  let white = 0;
  for (let v = top; v < bottom; v++) {
    for (let u = left; u < right; u++) {
      if (isWhite(v * grid.width + u)) white++;
    }
  }
  return white > 0.5 * (width + height);
}

function* boxOf({ x, y, width, height }: Piece, grid: Grid): Generator<number> {
  for (let v = y; v < y + height; v++) {
    for (let u = x; u < x + width; u++) yield v * grid.width + u;
  }
}

/** The color in the middle of all of a piece, each part of it for itself. */
function middleColor({ spots }: Piece, colors: Float32Array): Color {
  const middle = (k: number): number =>
    spots.map((i) => colors[i * 3 + k] as number).toSorted((a, b) => a - b)[
      spots.length >> 1
    ] as number;
  return [middle(0), middle(1), middle(2)];
}

/** Gives the spots of `where` the colors of the spots of `by` round them. */
function fill(
  into: Float32Array,
  colors: Float32Array,
  grid: Grid,
  { where, by }: { where: Mask; by: Mask },
): void {
  const around = new Float32Array(colors.length);
  const weight = Float32Array.from(by);
  for (let i = 0; i < by.length; i++) {
    if (by[i] === 0) continue;
    around.set(colors.subarray(i * 3, i * 3 + 3), i * 3);
  }
  blur(around, grid, 3, grid.width / 70);
  blur(weight, grid, 1, grid.width / 70);
  for (let i = 0; i < where.length; i++) {
    const near = weight[i] as number;
    if (where[i] === 0 || near <= 0.02) continue;
    for (let k = i * 3; k < i * 3 + 3; k++) {
      into[k] = (around[k] as number) / near;
    }
  }
}

export function houseIn(seen: Seen, isHouse: (i: number) => boolean): House {
  const { colors, materials } = seen;
  const masked = (isThere: (i: number) => boolean): Mask =>
    maskOf(colors.length / 3, isThere);
  const whole = masked(isHouse);
  const own = wider(whole, seen, 5);
  if (materials === undefined) {
    return { own, mask: whole, plain: colors, panes: [] };
  }
  const of = (name: Material): ((i: number) => boolean) => {
    const number = MATERIALS.indexOf(name);
    return (i) => materials[i] === number;
  };
  const isRed = of("red");
  const isWood = of("wood");
  const isWhite = of("white");
  const isBright = of("bright");
  const isWall = of("wall");
  const isGlass = of("glass");
  const isStone = of("stone");
  const isOwn = (i: number): boolean => own[i] === 1;

  const white = masked((i) => isWhite(i) && isOwn(i));
  const ownRed = masked((i) => isRed(i) && isOwn(i));
  const hasRedRoof = sumOf(ownRed) > LEAST_ROOF * whole.length;
  const roofSource = hasRedRoof
    ? ownRed
    : masked((i) => (isRed(i) || isWood(i)) && isOwn(i));
  const roof = new Uint8Array(whole.length);
  for (const { spots } of piecesOf(thick(roofSource, seen, 7), seen)) {
    if (spots.length <= LEAST_ROOF * whole.length) continue;
    for (const i of spots) roof[i] = 1;
  }
  const nearRoof = wider(roof, seen, 3);
  const dark = masked(
    (i) => (isGlass(i) || isRed(i)) && isOwn(i) && nearRoof[i] === 0,
  );
  const panes = piecesOf(shut(dark, seen, 5), seen)
    .filter((piece) => isWindow(piece, seen, isWhite, isGlass))
    .toSorted(largestFirst)
    .map((piece) => ({ ...piece, color: middleColor(piece, colors) }));
  const window = new Uint8Array(whole.length);
  for (const pane of panes) {
    for (const i of boxOf(pane, seen)) {
      if (isOwn(i) && roof[i] === 0) window[i] = 1;
    }
  }

  const broad = thick(white, seen, 7);
  const isPlastered = sumOf(broad) > 0.1 * sumOf(own);
  const wall = masked((i) => isWall(i) || (isPlastered && broad[i] === 1));
  const bright = masked((i) => isBright(i) && isOwn(i));
  const door = thick(bright, seen, 5);
  const ownWall = masked((i) => wall[i] === 1 && isOwn(i));
  const closed = shut(ownWall, seen, 13);
  const planes = masked((i) => closed[i] === 1 && roof[i] === 0);
  const nearWindow = wider(window, seen, 5);
  const beams = thick(masked(isWood), seen, 9);
  const nearOwn = wider(own, seen, 3);
  const nearWall = wider(planes, seen, 3);

  const parts = {
    planes: masked((i) => planes[i] === 1 || window[i] === 1),
    roof,
    beam: masked(
      (i) => isWood(i) && isOwn(i) && nearRoof[i] === 0 && window[i] === 0,
    ),
    window,
    frame: masked(
      (i) => white[i] === 1 && nearWindow[i] === 1 && broad[i] === 0,
    ),
    door,
    stone: masked((i) => isStone(i) && !isOwn(i)),
    post: masked(
      (i) => (isWhite(i) || isWood(i)) && nearOwn[i] === 0 && beams[i] === 0,
    ),
    bloom: masked((i) => isBright(i) && door[i] === 0),
  };
  const plain = Float32Array.from(colors);
  fill(plain, colors, seen, { where: parts.planes, by: wall });
  const inRoof = masked((i) => roof[i] === 1 && nearWall[i] === 0);
  fill(plain, colors, seen, { where: roof, by: inRoof });
  const all = [planes, roof, window, door];
  const mask = masked((i) => all.some((part) => part[i] === 1));
  return { own, mask, plain, parts, panes };
}
