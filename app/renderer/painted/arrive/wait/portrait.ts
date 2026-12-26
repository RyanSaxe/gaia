// A large house or landmark as it really looks, painted from a picture of the finished
// thing. From a few sure strokes it would look like a toy, and with all its details
// like rubble. So he looks for its shape and its planes, and leaves out the rest.

import type { MapThing } from "../../easel/first/map.ts";
import type { Point } from "../hand/lines.ts";
import { type Mask, sumOf, wider } from "../hand/mask.ts";
import type { Grid } from "../hand/raster.ts";
import type { Color } from "../hand/stroke.ts";
import {
  type Look,
  crownIn,
  openingsIn,
  partAt,
  planesIn,
  shapeIn,
  vinesIn,
} from "./planes.ts";
import { TREE } from "./things.ts";
import { type Sweep, firstOver, holesIn, sweepsOver } from "./sweeps.ts";

/** A thing by itself, seen from where the map is seen. All in spots of its own. */
export interface Portrait extends Picture {
  /** How many of them there are for one of the map, across and down. */
  readonly fine: number;
  /** What every spot is and which way it faces, as `Look` has it. */
  readonly faces: Uint8Array;
  /** The same with all that stands in its yard, if it has one. */
  readonly yard?: Picture;
}
interface Picture extends Grid {
  /** Its upper left spot in the map. It may lie outside. */
  readonly x: number;
  readonly y: number;
  /** Red, green, blue and how much of the spot it covers, from 0 to 255, row after row. */
  readonly colors: Uint8Array;
}

/** Meters that things are high, before their own scale. */
export const HIGH = { home: 11, landmark: 27, tree: 8 } as const;
/** From so many spots of height on something is painted from its picture. */
const LARGE = 13;
/** Empty spots round a thing, so that no brush for it ends at the edge of its box. */
const MARGIN = 12;
/** A spot belongs to a thing if so much of it is covered. */
const COVERED = 0.35;
/** A plane takes at least this share of its house, and at least so many spots. */
const LEAST = { share: 0.012, spots: 30 } as const;

/** What is large enough on a map of this height to be painted as it really looks. */
export const isLarge = ({ is, meter }: MapThing, height: number): boolean =>
  is !== "tree" && HIGH[is] * meter * height >= LARGE;

/** The map as far as a house has to know it. */
export interface Setting extends Grid {
  /** The side on which shadows fall, from -1 for the left to 1 for the right. */
  readonly away: number;
}
interface Box extends Grid {
  readonly left: number;
  readonly top: number;
}

/** A stroke that takes its color from the land where it lies. */
export type Bare = Omit<Sweep, "color">;
/** How he paints a large thing. It is thought out beside him, since a brush must not wait for it. */
export type Posed =
  | ({ readonly is: "tree" } & Pick<MapThing, "dark" | "light" | "meter">)
  | Sitting;
/** How he paints a house, one after the other. All in spots of the map. */
export interface Sitting {
  readonly is: "house";
  /** What it takes of the picture. */
  readonly spots: readonly number[];
  /** On the grass at its foot, to the side away from the sun. */
  readonly shadow: Bare;
  /** The hedge or the wall of its yard, as a thin quiet line. */
  readonly hedge: readonly Sweep[];
  /** The whole house in one color, and where there is a lawn in it, that again. */
  readonly first: readonly Sweep[];
  readonly lawns: readonly Bare[];
  readonly planes: readonly Sweep[];
  readonly windows: readonly Sweep[];
}

/** The part of the map that a portrait takes, with an empty margin round it. */
function boxOf({ yard, fine, ...own }: Portrait, map: Grid): Box {
  const portrait = yard ?? own;
  const left = Math.max(0, portrait.x - MARGIN);
  const top = Math.max(0, portrait.y - MARGIN);
  const right = Math.min(
    Math.ceil(map.width * fine),
    portrait.x + portrait.width + MARGIN,
  );
  const bottom = Math.min(
    Math.ceil(map.height * fine),
    portrait.y + portrait.height + MARGIN,
  );
  const width = Math.max(0, right - left);
  return { left, top, width, height: Math.max(0, bottom - top) };
}
/** The picture of a thing in its box, and where there is any of it. Where there is none it is black. */
function picked(
  portrait: Picture,
  { left, top, width, height }: Box,
): { colors: Float32Array; isThere: Mask } {
  const colors = new Float32Array(width * height * 3);
  const isThere = new Uint8Array(width * height);
  for (let i = 0; i < isThere.length; i++) {
    const u = left + (i % width) - portrait.x;
    const v = top + Math.floor(i / width) - portrait.y;
    const isIn = u >= 0 && v >= 0 && u < portrait.width && v < portrait.height;
    if (!isIn) continue;
    const at = (v * portrait.width + u) * 4;
    for (let k = 0; k < 3; k++) {
      colors[i * 3 + k] = (portrait.colors[at + k] as number) / 255;
    }
    const share = (portrait.colors[at + 3] as number) / 255;
    if (share >= COVERED) isThere[i] = 1;
  }
  return { colors, isThere };
}
/** What the spots of a thing are, in its box. */
function facesIn(
  { faces, x, y, width, height }: Portrait,
  { left, top, ...grid }: Box,
): Uint8Array {
  const own = new Uint8Array(grid.width * grid.height * 4);
  for (let v = Math.max(0, top - y); v < height; v++) {
    const row = v + y - top;
    if (row >= grid.height) break;
    const from = Math.max(0, left - x);
    const to = Math.min(width, left + grid.width - x);
    if (to <= from) break;
    const some = faces.subarray((v * width + from) * 4, (v * width + to) * 4);
    own.set(some, (row * grid.width + from + x - left) * 4);
  }
  return own;
}

/** The light and the shaded leaves of a crown beside its mean color. */
const LEAVES = { dark: [0.6, 0.72, 0.8], light: [1.75, 1.5, 1.1] } as const;
/** A landmark that is a giant tree, to be painted like all trees. Nothing if it is a building. */
function treeIn(portrait: Portrait, map: Grid): Posed | undefined {
  const box = {
    left: portrait.x,
    top: portrait.y,
    width: portrait.width,
    height: portrait.height,
  };
  const { colors, isThere } = picked(portrait, box);
  const look: Look = { ...box, colors, faces: portrait.faces };
  const crown = crownIn(look, shapeIn(isThere, box));
  if (crown === undefined) return undefined;
  const [red, green, blue] = crown;
  const by = ([r, g, b]: readonly [number, number, number]): Color => [
    Math.min(1, red * r),
    Math.min(1, green * g),
    Math.min(1, blue * b),
  ];
  const meter = highOf(isThere, box) / portrait.fine / map.height / TREE.high;
  return { is: "tree", dark: by(LEAVES.dark), light: by(LEAVES.light), meter };
}
/** From the uppermost to the lowest row with something in it. */
function highOf(isThere: Mask, { width }: Grid): number {
  const rowOf = (i: number): number => Math.floor(i / width);
  return rowOf(isThere.lastIndexOf(1)) - rowOf(isThere.indexOf(1)) + 1;
}

/** Nothing if none of it lies in the map. */
export const posedAs = (
  portrait: Portrait,
  setting: Setting,
): Posed | undefined =>
  treeIn(portrait, setting) ?? sittingFor(portrait, setting);
function sittingFor(portrait: Portrait, setting: Setting): Sitting | undefined {
  const { fine } = portrait;
  const box = boxOf(portrait, setting);
  if (box.width < 4 || box.height < 4) return undefined;
  const { colors, isThere } = picked(portrait, box);
  const faces = facesIn(portrait, box);
  const look = { width: box.width, height: box.height, colors, faces };
  // The green round a house is land like all other, and only its rim is painted.
  const isHouse = isThere.map((v, i) => {
    const part = partAt(look, i);
    return part === "none" || part === "ground" ? 0 : v;
  });
  const shape = shapeIn(isHouse, box);
  if (!shape.includes(1)) return undefined;
  const yard = portrait.yard && picked(portrait.yard, box);
  // What stands round the house beyond its green: the rim of that, a hedge, a fence.
  const isRound = (yard?.isThere ?? isThere).map((v, i) =>
    partAt(look, i) === "ground" ? 0 : v,
  );
  const round = { colors: yard?.colors ?? colors, isThere: isRound, shape };
  const size = sumOf(shape);
  const least = Math.max(LEAST.spots, size * LEAST.share);
  const planes = planesIn(look, shape, least);
  const moved = (sweeps: readonly Sweep[]): Sweep[] =>
    sweeps.map(({ way, width, color }) => ({
      color,
      width: width / fine,
      way: way.map(([x, y]): Point => [
        (x + box.left + 0.5) / fine - 0.5,
        (y + box.top + 0.5) / fine - 0.5,
      ]),
    }));
  const own = Array.from(shape.keys()).filter((i) => shape[i] === 1);
  const green = holesIn(shape, box).flatMap((spots) =>
    sweepsOver({ spots, color: NO_COLOR }, box),
  );
  const spots = spotsOf(shape, { box, fine, map: setting });
  if (spots.length === 0) return undefined;
  return {
    is: "house",
    spots,
    shadow: footOf(spots, setting),
    hedge: moved(hedgeOf({ ...round, own }, box)),
    first: moved(firstOver(planes, box)),
    lawns: moved(green).map(({ way, width }) => ({ way, width })),
    planes: moved(
      [...planes, ...vinesIn(look, planes, least)].flatMap((plane) =>
        sweepsOver(plane, box),
      ),
    ),
    windows: moved(windowsIn(look, shape)),
  };
}
const NO_COLOR: Color = [0, 0, 0];
/** The spots of the map that a shape takes. */
function spotsOf(
  shape: Mask,
  { box, fine, map }: { box: Box; fine: number; map: Grid },
): number[] {
  const spots: number[] = [];
  const last = (from: number, long: number, most: number): number =>
    Math.min(most, Math.ceil((from + long) / fine));
  const right = last(box.left, box.width, map.width);
  const bottom = last(box.top, box.height, map.height);
  for (let y = Math.floor(box.top / fine); y < bottom; y++) {
    for (let x = Math.floor(box.left / fine); x < right; x++) {
      const column = Math.floor((x + 0.5) * fine) - box.left;
      const row = Math.floor((y + 0.5) * fine) - box.top;
      const isIn = column >= 0 && row >= 0 && column < box.width;
      if (isIn && shape[row * box.width + column] === 1) {
        spots.push(y * map.width + x);
      }
    }
  }
  return spots;
}

/** The shadow as one soft stroke along the foot of a shape. */
function footOf(own: readonly number[], { away, ...map }: Setting): Bare {
  let [left, right] = [map.width, 0];
  for (const i of own) {
    left = Math.min(left, i % map.width);
    right = Math.max(right, i % map.width);
  }
  const bottom = Math.floor((own.at(-1) as number) / map.width);
  const width = right - left;
  const y = bottom - width * 0.08;
  const x = (left + right) / 2 + away * width * 0.2;
  return {
    way: [
      [x - width * 0.44, y],
      [x, y + 1],
      [x + width * 0.44, y],
    ],
    width: Math.max(4, width * 0.24),
  };
}

/** Directions from the house in which he looks for its hedge, how many of them it may be missing in, and in how many it has to be. */
const DIRECTIONS = 40;
const MISSING = 3;
const LEAST_HEDGE = 6;
const HEDGE = 3.2;
/** What lies round a shape as lines that go about it, however broken it is in the picture. */
function hedgeOf(
  {
    colors,
    isThere,
    shape,
    own,
  }: {
    colors: Float32Array;
    isThere: Mask;
    shape: Mask;
    /** The spots of the shape. */
    own: readonly number[];
  },
  grid: Grid,
): Sweep[] {
  const near = wider(shape, grid, 9);
  const yard = Array.from(isThere.keys()).filter(
    (i) => isThere[i] === 1 && near[i] === 0,
  );
  const placeOf = (i: number): Point => [
    i % grid.width,
    Math.floor(i / grid.width),
  ];
  const [x, y] = meanOf(own.map(placeOf));
  const found = Array.from({ length: DIRECTIONS }, (): number[] => []);
  for (const i of yard) {
    const [u, v] = placeOf(i);
    // Seen from above a yard is about twice as wide as deep.
    const angle = Math.atan2((v - y) * 2, u - x) / (2 * Math.PI) + 0.5;
    found[Math.floor(angle * DIRECTIONS) % DIRECTIONS]?.push(i);
  }
  const points = found.map((some) =>
    some.length < 2 ? undefined : meanOf(some.map(placeOf)),
  );
  const color = colorOf(yard, colors);
  return runsOf(points)
    .filter((run) => run.length >= LEAST_HEDGE)
    .map((run) => ({ way: calmed(run), width: HEDGE, color }));
}
function meanOf(points: readonly Point[]): Point {
  let [x, y] = [0, 0];
  for (const [u, v] of points) {
    x += u / points.length;
    y += v / points.length;
  }
  return [x, y];
}
function colorOf(spots: readonly number[], colors: Float32Array): Color {
  const mean = (k: number): number =>
    spots.reduce((sum, i) => sum + (colors[i * 3 + k] as number), 0) /
    Math.max(1, spots.length);
  return [mean(0), mean(1), mean(2)];
}
/** Neighbors in a ring that belong together, although some between them are missing. */
function runsOf(ring: readonly (Point | undefined)[]): Point[][] {
  const runs: Point[][] = [[]];
  let missing = 0;
  for (const point of ring) {
    if (point === undefined) {
      missing++;
      continue;
    }
    if (missing > MISSING) runs.push([]);
    missing = 0;
    runs.at(-1)?.push(point);
  }
  return runs;
}
/** A line without its small bends. */
const calmed = (line: readonly Point[]): Point[] =>
  line.map((_, i) => meanOf(line.slice(Math.max(0, i - 2), i + 3)));

/** No house has more windows than so many, and what is smaller than so many spots is none. */
const MOST_WINDOWS = 3;
const LEAST_WINDOW = 7;
const WINDOW = { width: 3.6, half: 2.6 } as const;
/** One stroke for each of the largest windows and doors. */
function windowsIn(look: Look, shape: Mask): Sweep[] {
  const { colors, width } = look;
  return openingsIn(look, shape)
    .filter((spots) => spots.length >= LEAST_WINDOW)
    .slice(0, MOST_WINDOWS)
    .map((spots) => {
      const [x, y] = meanOf(
        spots.map((i): Point => [i % width, Math.floor(i / width)]),
      );
      return {
        way: [
          [x, y - WINDOW.half],
          [x, y + WINDOW.half],
        ],
        width: WINDOW.width,
        color: colorOf(spots, colors),
      };
    });
}
