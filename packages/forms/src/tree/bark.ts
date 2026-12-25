// What is brushed on bark. Every stroke follows the wood and is too short to
// reach past its end, or it would stand off the tip like a bristle.

import {
  type Vec3,
  add,
  along,
  cross,
  dot,
  drawsFrom,
  fbm,
  lerp,
  mix,
  noise,
  oneOf,
  smooth,
  sub,
} from "@gaia/numbers";
import { type Draw, SUN_SIDE, UP, gapOf, squareTo } from "../beds/chance.ts";
import type { Limb } from "../limb.ts";
import { type Line, pointOn, wayOn } from "../lines.ts";
import { vertexOf } from "../mesh.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import type { Paint } from "../paint/paint.ts";
import { normalized } from "../paint/turns.ts";
import type { Surface } from "../surface.ts";
import { sizeOf } from "./growth.ts";

export type Bark =
  | "furrowed"
  | "smooth"
  | "ringed"
  | "birch"
  | "plated"
  | "silver";

/** What each bark is laid in, and how far its value lies from the ramp's own. */
export const BARK: Readonly<
  Record<Bark, { readonly row: number; readonly tone: number }>
> = {
  furrowed: { row: R.bark, tone: -0.07 },
  smooth: { row: R.stone, tone: -0.17 },
  ringed: { row: R.bark, tone: -0.09 },
  birch: { row: R.white, tone: -0.02 },
  plated: { row: R.timber, tone: -0.05 },
  silver: { row: R.bone, tone: -0.135 },
};

/** Whether a bark is rough enough to show long cracks and planes on stout wood. */
export const isRough = (kind: Bark): boolean =>
  kind === "furrowed" || kind === "ringed" || kind === "plated";

type Corners = readonly [a: Vec3, b: Vec3, c: Vec3];

const cornersOf = (
  of: ArrayLike<number>,
  index: readonly number[],
  t: number,
): Corners => [
  vertexOf(of, index[t] as number),
  vertexOf(of, index[t + 1] as number),
  vertexOf(of, index[t + 2] as number),
];

/** The surface of a limb, in square meters. */
export function areaOf({ positions, index }: Surface): number {
  let sum = 0;
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = cornersOf(positions, index, t);
    sum += sizeOf(cross(sub(b, a), sub(c, a))) / 2;
  }
  return sum;
}

/** Visits even random points on a limb, about `per` to the square meter: each with the way the wood faces there, its value, and the draws that go on from it. */
export function overWood(
  { positions, normals, tone, index }: Surface,
  per: number,
  seed: number,
  visit: (p: Vec3, n: Vec3, draw: Draw, tone: number) => void,
): void {
  if (tone === undefined) throw new Error("A limb must have its values.");
  const draw = drawsFrom(seed);
  let left = 0;
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = cornersOf(positions, index, t);
    const square = cross(sub(b, a), sub(c, a));
    left += (sizeOf(square) / 2) * per;
    const face = normalized(square);
    const [i, j, k] = cornersOf(normals, index, t);
    while (left > draw()) {
      left--;
      let u = draw();
      let v = draw();
      if (u + v > 1) {
        u = 1 - u;
        v = 1 - v;
      }
      const w = 1 - u - v;
      const mixed = (x: number, y: number, z: number): number =>
        x * w + y * u + z * v;
      const three = (x: Vec3, y: Vec3, z: Vec3): Vec3 => [
        mixed(x[0], y[0], z[0]),
        mixed(x[1], y[1], z[1]),
        mixed(x[2], y[2], z[2]),
      ];
      const values = [t, t + 1, t + 2].map(
        (at) => tone[index[at] as number] as number,
      ) as [number, number, number];
      // Where a limb joins another its light is bent toward its parent. A stroke laid square to that would stand off the wood like a bristle.
      const soft = normalized(three(i, j, k));
      const flat = smooth(0.985, 0.9, dot(soft, face));
      const n = normalized(mix(soft, face, flat));
      visit(three(a, b, c), n, draw, mixed(...values));
    }
  }
}

/** A few places along a line, to find the one nearest to a point. */
interface Station {
  readonly p: Vec3;
  readonly way: Vec3;
}
export const stationsOf = (line: Line): readonly Station[] =>
  Array.from({ length: 13 }, (_, i) => ({
    p: pointOn(line, i / 12),
    way: wayOn(line, i / 12),
  }));
export function nearestOf(
  stations: readonly Station[],
  [x, y, z]: Vec3,
): Station {
  let near = stations[0] as Station;
  let best = Infinity;
  for (const station of stations) {
    const [px, py, pz] = station.p;
    const by = (px - x) * (px - x) + (py - y) * (py - y) + (pz - z) * (pz - z);
    if (by >= best) continue;
    best = by;
    near = station;
  }
  return near;
}

/** A place on bark where a stroke is laid. */
interface Spot {
  readonly draw: Draw;
  readonly p: Vec3;
  readonly n: Vec3;
  readonly seed: number;
  readonly size: number;
  /** How far up the wood it is, and round it. */
  readonly up: number;
  readonly turn: number;
  /** How much of the sun it has, and a slow drift in value. */
  readonly sun: number;
  readonly drift: number;
  /** The way along the wood there, one that strays a little from it, and the way round. */
  readonly axis: Vec3;
  readonly down: Vec3;
  readonly round: Vec3;
  /** Half the thickness of the wood. */
  readonly thick: () => number;
}

interface Stroke {
  readonly dir: Vec3;
  readonly long: number;
  readonly h: number;
  readonly mark?: number;
  readonly row?: number;
  readonly tone: number;
}

function paleRow(draw: Draw, lit: number): number {
  if (lit > 0.25 && draw() < 0.45) return R.cream;
  if (!(lit < -0.05 && draw() < 0.4)) return R.white;
  return draw() < 0.2 ? R.stone : R.cream;
}

/** Dark bands on a birch, that gather in places, and pale strokes between them. */
function birch(spot: Spot): Stroke | undefined {
  const { draw, p, n, seed, size, up, axis, down, round, thick } = spot;
  const gather =
    fbm(p[0] * 1.1 + p[2] * 1.1 + seed * 3, up * 1.25 + seed, 3) +
    0.2 * smooth(0.8, 0, up);
  const isScar = draw() < 0.55 * smooth(0.5, 0.66, gather);
  const lit = dot(n, SUN_SIDE) + (draw() - 0.5) * 0.3;
  if (isScar) {
    // A band is flat and the stem is round, so it covers no more of it than it can follow.
    const follows = 0.3 * thick();
    return {
      dir: along(round, axis, (draw() - 0.5) * 0.3),
      long: Math.min(
        (0.022 + 0.07 * draw() ** 2) * size,
        Math.max(0.02, follows),
      ),
      h: (0.006 + 0.024 * draw() ** 2) * size,
      mark: oneOf([MARK.streak, MARK.ragged, MARK.streak], draw),
      row: R.bark,
      tone: -0.13 + 0.08 * draw(),
    };
  }
  if (draw() >= 0.7) return undefined;
  return {
    dir: down,
    long: (0.05 + 0.08 * draw()) * size,
    h: (0.016 + 0.024 * draw()) * size,
    row: paleRow(draw, lit),
    tone: lerp(-0.1, 0.12, smooth(-0.55, 0.5, lit)) + (draw() - 0.5) * 0.04,
  };
}

function smoothed({ draw, size, sun, drift, down, round }: Spot): Stroke {
  const isEye = draw() < 0.12;
  if (isEye) {
    const long = (0.02 + 0.03 * draw()) * size;
    return { dir: round, long, h: 0.006 * size, tone: -0.07 };
  }
  return {
    dir: down,
    long: (0.13 + 0.16 * draw()) * size,
    h: (0.012 + 0.016 * draw()) * size,
    tone: 0.035 * sun - 0.02 + drift * 0.07,
  };
}

function ringed(spot: Spot): Stroke {
  const { draw, seed, size, up, turn, sun, drift, down, round } = spot;
  const isBand = noise((up * 5) / size + seed, turn * 0.25) > 0.6;
  if (isBand && draw() < 0.4) {
    return {
      dir: round,
      long: (0.018 + 0.03 * draw()) * size,
      h: (0.007 + 0.008 * draw()) * size,
      tone: -0.09 + 0.04 * sun + drift * 0.06,
    };
  }
  return {
    dir: down,
    long: (0.12 + 0.15 * draw()) * size,
    h: (0.012 + 0.016 * draw()) * size,
    tone: -0.025 + 0.04 * sun + drift * 0.06,
  };
}

function plated(spot: Spot): Stroke {
  const { draw, seed, size, up, turn, sun, drift, down } = spot;
  const isCrack = noise(turn * 1.3 + seed, (up * 0.9) / size) > 0.62;
  if (isCrack) {
    const long = (0.12 + 0.1 * draw()) * size;
    return { dir: down, long, h: 0.011 * size, tone: -0.075 };
  }
  return {
    dir: down,
    long: (0.06 + 0.06 * draw()) * size,
    h: (0.018 + 0.016 * draw()) * size,
    mark: MARK.flat,
    tone: 0.03 * sun + drift * 0.08,
  };
}

/** Oak bark and driftwood: long narrow strokes that follow the limb, in three close values. None is broad, because each takes the light at its middle, and where the edge of a shadow crosses the bark a broad one stands there as a dark patch. Furrows keep to lines that run up the wood, so short strokes join into long ones, and beside each lies the lit edge of its ridge. */
function furrowed(spot: Spot): Stroke {
  const { draw, n, seed, size, up, turn, drift, down } = spot;
  const facing = dot(n, SUN_SIDE);
  const bend = 0.5 * Math.sin((up * 0.9) / size);
  const line = noise(turn * 2.4 + seed + bend, (up * 0.32) / size);
  const clouds = fbm(turn * 0.35 + seed, (up * 0.4) / size + 4, 2);
  const gather = 0.35 + 0.65 * smooth(0.36, 0.62, clouds);
  if (line > 0.6 && draw() < gather) {
    return {
      dir: down,
      long: (0.13 + 0.17 * draw()) * size,
      h: (0.009 + 0.01 * draw()) * size,
      tone: -0.075 + 0.02 * draw() + drift * 0.04,
    };
  }
  const isEdge = line > 0.5 && line < 0.6;
  const hue = noise(turn * 0.6 + 40, (up * 0.3) / size + seed) - 0.5;
  return {
    dir: down,
    long: (0.13 + 0.18 * draw()) * size,
    h: (0.012 + 0.017 * draw()) * size,
    tone:
      (isEdge ? 0.03 * smooth(-0.3, 0.5, facing) : 0) +
      0.022 * (smooth(-0.55, 0.75, facing) - 0.5) +
      hue * 0.045 +
      drift * 0.04 +
      (draw() - 0.5) * 0.012,
  };
}

const BRUSHES: Readonly<Record<Bark, (spot: Spot) => Stroke | undefined>> = {
  furrowed,
  smooth: smoothed,
  ringed,
  birch,
  plated,
  silver: furrowed,
};

interface Barked {
  readonly kind: Bark;
  /** About how many strokes to spend on it. */
  readonly n: number;
  readonly seed: number;
  /** The line its grain follows. */
  readonly grain: Line;
  /** The way the limb runs as a whole. */
  readonly axis?: Vec3;
  /** How broad its strokes are. */
  readonly size: number;
  /** Meters from the first point of its grain at which the strokes thin out. */
  readonly until?: number;
  /** How deep in the crown it stands. */
  readonly dim?: number;
  /** Where nothing is painted. */
  readonly skip?: ((p: Vec3) => boolean) | undefined;
}

export function bark({ bags }: Paint, { surface }: Limb, asked: Barked): void {
  const { kind, n: many, seed, grain, axis: whole = UP, size } = asked;
  const { until = 1e9, dim = 0, skip } = asked;
  const { row, tone } = BARK[kind];
  const from = grain[0] as Vec3;
  const tip = grain.at(-1) as Vec3;
  const stations = stationsOf(grain);
  const side = normalized(cross(whole, [0.3, 0.1, 0.9]));
  const per = many / Math.max(0.05, areaOf(surface));
  overWood(surface, per, seed, (p, n, draw, here) => {
    if (gapOf(p, from) > until * (0.8 + 0.4 * draw()) || skip?.(p)) return;
    const near = nearestOf(stations, p);
    const { way: axis } = near;
    const up = dot(p, whole);
    const turn = (dot(p, side) / size) * 5 + n[0] * 1.7 + n[2] * 1.1;
    const stroke = BRUSHES[kind]({
      draw,
      p,
      n,
      seed,
      size,
      up,
      turn,
      sun: smooth(-0.3, 0.8, dot(n, SUN_SIDE)),
      drift: fbm(turn * 0.5 + 7, (up * 0.7) / size + seed, 2) - 0.5,
      axis,
      down: add(axis, [
        (draw() - 0.5) * 0.14,
        (draw() - 0.5) * 0.14,
        (draw() - 0.5) * 0.14,
      ]),
      round: normalized(cross(axis, n)),
      thick: () => sizeOf(squareTo(sub(p, near.p), axis)),
    });
    if (stroke === undefined) return;
    // Shorter where wood lies level, so no stroke stands off the back of a root.
    const level = 1 - 0.5 * smooth(0.3, 0.7, n[1]);
    bags.solids.add({
      p,
      n,
      dir: normalized(squareTo(stroke.dir, n)),
      w: Math.min(stroke.long * level, 0.03 + 0.8 * gapOf(p, tip)),
      h: stroke.h,
      mark: stroke.mark ?? MARK.streak,
      row: stroke.row ?? row,
      tone: tone + stroke.tone - dim + (kind === "birch" ? 0 : here),
      face: 0,
      lift: 0.006,
      seed: draw(),
    });
  });
}
