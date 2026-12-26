// A house as a painter sees it from afar: a few planes, this side of the roof, that wall.
// A plane is what is one part of the house and faces one way, so its border is a real
// edge of the house. What is smaller than a brush belongs to its neighbor.

import { type HousePart as Part, PARTS } from "@gaia/draw";
import { clamp } from "@gaia/numbers";
import {
  type Mask,
  largestFirst,
  maskOf,
  piecesOf,
  thick,
} from "../hand/mask.ts";
import type { Grid } from "../hand/raster.ts";
import type { Color } from "../hand/stroke.ts";

/** A picture of a house, and what is to be seen on it. */
export interface Look extends Grid {
  /** Red, green and blue from 0 to 1 for every spot. */
  readonly colors: Float32Array;
  /** For every spot the number of its part, and the way it faces in the world: x, y and z from 0 for -1 to 255 for 1. */
  readonly faces: Uint8Array;
}
/** A side of a house whose color is one. */
export interface Plane {
  readonly part: Part;
  readonly spots: readonly number[];
  readonly color: Color;
}

/** Spots side by side belong to one plane unless they face ways farther apart than this, as a cosine. Round a dome they turn slowly, over a ridge at once. */
const ONE_WAY = 0.975;
/** A plane whose spots face ways that differ by this much on average is round, and has a side in the light and one in the shade. */
const ROUND = 0.05;
/** A border between spots of one part counts so many times as much as one between two. So a gable joins its roof and no wall. */
const ALIKE = 3;
/** Vines are one soft patch or none: they lie at least so many spots dense, and need so many times the room of a plane. */
const DENSE = 7;
const VINES = 2;
/** How much farther apart the colors of the planes are than in the picture, so that roof and wall are told apart from afar. */
const APART = 1.35;
const BRIGHT = 1.06;
/** Colors get richer, and those of painted tiles more than those of a wall. */
const RICH = { least: 1.15, more: 0.9 } as const;
/** Light is warm and shade is cool, by so much of the way from the middle. Shade never gets deeper than such a share of it, or it looks like a hole. */
const WARM = { light: 0.2, shade: 0.1 } as const;
const DEEPEST = 0.76;
/** The lighter part of a plane says its color. Joints and beams only make it dull. */
const LIGHTER = 0.6;

const colorAt = (colors: Float32Array, i: number): Color => [
  colors[i * 3] as number,
  colors[i * 3 + 1] as number,
  colors[i * 3 + 2] as number,
];
const lightOf = ([r, g, b]: Color): number => 0.3 * r + 0.59 * g + 0.11 * b;
function meanOf(colors: readonly Color[]): Color {
  const mean = (k: 0 | 1 | 2): number =>
    colors.reduce((sum, color) => sum + color[k], 0) / colors.length;
  return [mean(0), mean(1), mean(2)];
}

export const partAt = ({ faces }: Look, i: number): Part =>
  PARTS[faces[i * 4] as number] ?? "none";
type Way = readonly [x: number, y: number, z: number];
const wayAt = ({ faces }: Look, i: number): Way => {
  const at = (k: number): number => (faces[i * 4 + k] as number) / 127.5 - 1;
  return [at(1), at(2), at(3)];
};
const dot = (a: Way, b: Way): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** The largest thing that hangs together. What lies loose beside it is no house. */
export function shapeIn(isThere: Mask, grid: Grid): Mask {
  const [largest] = piecesOf(isThere, grid).toSorted(largestFirst);
  const shape = new Uint8Array(isThere.length);
  for (const i of largest?.spots ?? []) shape[i] = 1;
  return shape;
}

/** Doors and windows lie in their wall. They are painted on it later. */
const PLACED: Partial<Record<Part, Part>> = { door: "wall", window: "wall" };
const placed = (part: Part): Part => PLACED[part] ?? part;
/** What faces up by more than the first of these is a slope, and what faces up by more than the other is a bush that stands free. */
const SLOPE = { least: 0.2, most: 0.98 } as const;
/** What the house has at a spot. Ivy faces like that on which it hangs, so a roof all grown over is still a roof. */
function builtAt(look: Look, i: number): Part {
  const part = placed(partAt(look, i));
  if (part !== "leaves") return part;
  const [, up] = wayAt(look, i);
  if (up > SLOPE.most) return "leaves";
  return up > SLOPE.least ? "roof" : "wall";
}
/** So many spots to each side say what a spot is. Lines thinner than this many, like beams, ropes and the ribs of a dome, are what lies round them. */
const NEAR = 2;
/** Every spot as most of those round it. */
function calmed(parts: readonly Part[], { width }: Grid): Part[] {
  return parts.map((own, i) => {
    if (own === "none") return own;
    const votes = new Map<Part, number>();
    for (let v = -NEAR; v <= NEAR; v++) {
      for (const part of parts.slice(
        Math.max(0, i + v * width - NEAR),
        Math.max(0, i + v * width + NEAR + 1),
      )) {
        votes.set(part, (votes.get(part) ?? 0) + 1);
      }
    }
    votes.delete("none");
    return [...votes].toSorted((a, b) => b[1] - a[1])[0]?.[0] ?? own;
  });
}

interface Side {
  readonly part: Part;
  readonly spots: number[];
  /** Of what round thing it is the side in the shade. */
  readonly behind?: Side;
}
/** The parts of a shape as one sees them from afar. What is smaller than a brush is what lies round it. */
function partsOf(look: Look, shape: Mask, least: number): Part[] {
  const parts = calmed(
    Array.from(shape.keys(), (i) =>
      shape[i] === 1 ? builtAt(look, i) : "none",
    ),
    look,
  );
  const smallFirst = PARTS.slice(1)
    .flatMap((part) => {
      const isPart = maskOf(shape.length, (i) => parts[i] === part);
      return piecesOf(isPart, look).filter(({ spots }) => spots.length < least);
    })
    .toSorted((a, b) => a.spots.length - b.spots.length);
  for (const { spots } of smallFirst) {
    const own = parts[spots[0] as number];
    const borders = new Map<Part, number>();
    for (const j of spots.flatMap((i) => besideOf(i, look))) {
      const part = parts[j] as Part;
      if (part === "none" || part === own) continue;
      borders.set(part, (borders.get(part) ?? 0) + 1);
    }
    const [host] = [...borders].toSorted((a, b) => b[1] - a[1]);
    if (host !== undefined) for (const i of spots) parts[i] = host[0];
  }
  return parts;
}
/** The spots of a shape that are one part and face one way, or turn slowly. */
function sidesOf(look: Look, parts: readonly Part[]): Side[] {
  const isSeen = new Uint8Array(parts.length);
  const ways = parts.map((_, i) => wayAt(look, i));
  const goesOn = (i: number, j: number): boolean =>
    isSeen[j] === 0 &&
    parts[j] === parts[i] &&
    dot(ways[i] as Way, ways[j] as Way) > ONE_WAY;
  const sideFrom = (start: number): Side => {
    isSeen[start] = 1;
    const spots = [start];
    // The list grows while it is gone through.
    for (const i of spots) {
      for (const j of besideOf(i, look)) {
        if (!goesOn(i, j)) continue;
        isSeen[j] = 1;
        spots.push(j);
      }
    }
    return { part: parts[start] as Part, spots };
  };
  const sides: Side[] = [];
  parts.forEach((part, i) => {
    if (part !== "none" && isSeen[i] === 0) sides.push(sideFrom(i));
  });
  return sides;
}
function besideOf(i: number, { width, height }: Grid): number[] {
  const x = i % width;
  const beside: number[] = [];
  if (x > 0) beside.push(i - 1);
  if (x < width - 1) beside.push(i + 1);
  if (i >= width) beside.push(i - width);
  if (i < width * (height - 1)) beside.push(i + width);
  return beside;
}

/** A round side in two: where it is lighter than its middle, and where darker. The light on it says from where the sun comes, and how the side turns where the border runs. */
function lightAndShade(look: Look, { part, spots }: Side): Side[] {
  const ways = spots.map((i) => wayAt(look, i));
  const middle = meanOf(ways);
  // The mean of ways that all agree is as long as each of them.
  if (1 - Math.hypot(...middle) < ROUND) return [{ part, spots }];
  const lights = spots.map((i) => lightOf(colorAt(look.colors, i)));
  const usual = lights.reduce((sum, light) => sum + light, 0) / lights.length;
  const towards = [0, 1, 2].map((k) =>
    ways.reduce(
      (sum, way, n) =>
        sum +
        ((lights[n] as number) - usual) *
          ((way[k] as number) - (middle[k] as number)),
      0,
    ),
  ) as [number, number, number];
  const edge = dot(middle, towards);
  const isLit = ways.map((way) => dot(way, towards) > edge);
  const lit: Side = { part, spots: spots.filter((_, n) => isLit[n]) };
  const dark = spots.filter((_, n) => !isLit[n]);
  return [lit, { part, spots: dark, behind: lit }].filter(
    (side) => side.spots.length > 0,
  );
}

/** Gives small sides to the neighbor they have most in common with, the smallest first. */
function joined(sides: readonly Side[], look: Look, least: number): Side[] {
  const of = new Int32Array(look.faces.length / 4).fill(-1);
  sides.forEach(({ spots }, s) => {
    for (const i of spots) of[i] = s;
  });
  const smallFirst = sides
    .map((side, own) => ({ side, own, size: side.spots.length }))
    .filter(({ size }) => size < least)
    .toSorted((a, b) => a.size - b.size);
  for (const { side, own } of smallFirst) {
    if (side.spots.length >= least) continue;
    const host = hostOf(own, sides, of, look);
    if (host === undefined) continue;
    for (const i of side.spots) {
      of[i] = host;
      sides[host]?.spots.push(i);
    }
    side.spots.length = 0;
  }
  return sides.filter(({ spots }) => spots.length > 0);
}
function hostOf(
  own: number,
  sides: readonly Side[],
  of: Int32Array,
  grid: Grid,
): number | undefined {
  const { part, spots } = sides[own] as Side;
  const borders = new Map<number, number>();
  for (const i of spots) {
    for (const j of besideOf(i, grid)) {
      const other = of[j] as number;
      if (other < 0 || other === own) continue;
      const counts = sides[other]?.part === part ? ALIKE : 1;
      borders.set(other, (borders.get(other) ?? 0) + counts);
    }
  }
  return [...borders].toSorted((a, b) => b[1] - a[1])[0]?.[0];
}

/** The side of something round that lies in the shade is so much darker than the other one at least. Else it would look flat from afar. */
const TURNED = 0.8;
/** From so much ivy on a plane is green all over. A little plaster between the leaves already says that there is a wall, and a roof has its shape for that. */
const GROWN = { wall: 0.85, other: 0.5 } as const;
function isGreen(
  look: Look,
  { part, spots }: Pick<Plane, "part" | "spots">,
): boolean {
  const leaves = spots.filter((i) => partAt(look, i) === "leaves").length;
  const most = part === "wall" ? GROWN.wall : GROWN.other;
  return leaves > spots.length * most;
}
/** The color of a plane as one sees it from afar: that of its lighter part, without what was laid into it. */
function seenColor(look: Look, side: Side): Color {
  const { spots } = side;
  const part = isGreen(look, side) ? "leaves" : side.part;
  const own = spots.filter((i) => partAt(look, i) === part);
  const colors = (own.length === 0 ? spots : own)
    .map((i) => colorAt(look.colors, i))
    .toSorted((a, b) => lightOf(b) - lightOf(a));
  return meanOf(colors.slice(0, Math.ceil(colors.length * LIGHTER)));
}
function colorOf(look: Look, side: Side): Color {
  const own = seenColor(look, side);
  const { behind } = side;
  if (behind === undefined || behind.spots.length === 0) return own;
  const most = lightOf(seenColor(look, behind)) * TURNED;
  const share = Math.min(1, most / Math.max(0.01, lightOf(own)));
  return [own[0] * share, own[1] * share, own[2] * share];
}
/** So much of the blue that air and shade lay over a whole house is taken off. Small on a map, it would look as if it were painted blue. */
const UNTINTED = 0.65;
/** Leaves have at most so much blue beside their green. */
const LEAFY = 0.7;
type Tint = Color;
const PLAIN: Tint = [1, 1, 1];
/** By what its colors have to be multiplied for that. The walls tell, since they are nearly white. */
function untintedBy(planes: readonly Plane[]): Tint {
  const walls = planes.filter(({ part }) => part === "wall");
  const size = walls.reduce((sum, { spots }) => sum + spots.length, 0);
  if (size === 0) return PLAIN;
  const mean = (k: 0 | 1 | 2): number =>
    walls.reduce((sum, p) => sum + p.color[k] * p.spots.length, 0) / size;
  const wall: Color = [mean(0), mean(1), mean(2)];
  if (wall[2] <= wall[0]) return PLAIN;
  const of = (v: number): number =>
    1 + (lightOf(wall) / Math.max(0.01, v) - 1) * UNTINTED;
  return [of(wall[0]), of(wall[1]), of(wall[2])];
}
function untinted(
  [red, green, blue]: Color,
  by: Tint,
  isLeafy: boolean,
): Color {
  const most = isLeafy ? green * LEAFY : 1;
  return [red * by[0], green * by[1], Math.min(most, blue * by[2])];
}
/** Moves a color away from the light of its whole house, and makes it richer. */
function clearer(color: Color, middle: number): Color {
  const light = lightOf(color);
  const goal =
    Math.max(middle * DEEPEST, middle + (light - middle) * APART) * BRIGHT;
  const warm = (goal - middle) * (goal > middle ? WARM.light : WARM.shade);
  const most = Math.max(...color);
  const full = (most - Math.min(...color)) / Math.max(0.01, most);
  const rich = RICH.least + RICH.more * full;
  const of = (v: number): number => clamp(goal + (v - light) * rich);
  return [of(color[0] + warm), of(color[1]), of(color[2] - warm)];
}

/** The planes of a shape, the largest first. None has less than `least` spots, unless the whole shape does. */
export function planesIn(look: Look, shape: Mask, least: number): Plane[] {
  const parts = partsOf(look, shape, least);
  const sides = sidesOf(look, parts).flatMap((side) =>
    lightAndShade(look, side),
  );
  const seen = joined(sides, look, least).map((side) => ({
    part: side.part,
    spots: side.spots,
    color: colorOf(look, side),
  }));
  const tint = untintedBy(seen);
  const planes = seen.map((plane) => ({
    ...plane,
    color: untinted(plane.color, tint, isGreen(look, plane)),
  }));
  const size = planes.reduce((sum, { spots }) => sum + spots.length, 0);
  const middle =
    planes.reduce((sum, p) => sum + lightOf(p.color) * p.spots.length, 0) /
    size;
  return planes
    .map((plane) => ({ ...plane, color: clearer(plane.color, middle) }))
    .toSorted((a, b) => b.spots.length - a.spots.length);
}

/** The ivy on planes that are not green all over, as patches that lie on them. */
export function vinesIn(
  look: Look,
  planes: readonly Plane[],
  least: number,
): Plane[] {
  const isVine = new Uint8Array(look.faces.length / 4);
  for (const plane of planes) {
    if (isGreen(look, plane)) continue;
    for (const i of plane.spots) {
      if (partAt(look, i) === "leaves") isVine[i] = 1;
    }
  }
  return piecesOf(thick(isVine, look, DENSE), look)
    .filter(({ spots }) => spots.length >= least * VINES)
    .map(({ spots }) => {
      const side: Side = { part: "leaves", spots: [...spots] };
      const color = untinted(seenColor(look, side), PLAIN, true);
      return { ...side, color };
    });
}

/** A house shows at least so much of its walls and roofs, however overgrown it is. */
const HOUSED = 0.05;
/** The color of a crown, if most of what is to be seen is leaves, and no house beneath them. */
export function crownIn(look: Look, shape: Mask): Color | undefined {
  const own = Array.from(shape.keys()).filter((i) => shape[i] === 1);
  const leaves = own.filter((i) => partAt(look, i) === "leaves");
  const house = own.filter((i) =>
    ["wall", "roof"].includes(placed(partAt(look, i))),
  );
  const isTree = leaves.length > own.length / 2;
  if (!isTree || house.length > own.length * HOUSED) return undefined;
  const color = meanOf(leaves.map((i) => colorAt(look.colors, i)));
  return untinted(color, PLAIN, true);
}

/** The openings that lie in a shape, the largest first. */
export function openingsIn(look: Look, shape: Mask): (readonly number[])[] {
  const isOpening = maskOf(
    shape.length,
    (i) => shape[i] === 1 && PLACED[partAt(look, i)] !== undefined,
  );
  return piecesOf(isOpening, look)
    .toSorted(largestFirst)
    .map(({ spots }) => spots);
}
