// The line where a world runs into the sea, with its coves and headlands. Only a
// world whose lake lies near its rim opens to one.

import {
  type Stream as Chances,
  TAU,
  clamp,
  lerp,
  noise,
  smooth,
} from "@gaia/numbers";
import type { Field } from "../facing.ts";
import { DEFAULT_OUTSKIRTS, type OutskirtsChosen } from "../outskirts.ts";
import type { Point } from "../world.ts";

/** Meters past the land's edge from where the shore no longer belongs to the bay. */
const BAY = 74;

/** The width of the land, and meters past its edge. */
export interface Outline {
  readonly size: number;
  readonly edge: Field;
}

export interface Coast {
  /** The way the sea lies from the middle of the land. */
  readonly open: number;
  /** Meters to the sea's edge, below zero in the sea. */
  readonly toSea: Field;
  /** Meters past the nearer end of the bay, along the coast. Below zero in the bay. */
  readonly outside: Field;
  /** Meters along the coast from its middle. */
  readonly along: Field;
  /** Where the coast is a sandy bay, 1, and where it is a cliff, 0. */
  readonly cove: Field;
  /** The waterline as a walk along the coast, `t` meters along it from the middle. */
  readonly shoreAt: (t: number) => Point;
  /** Where the bay ends along the coast, one way and the other, which takes long to find. */
  readonly ends: ArrayLike<number>;
}

/** The side of the land that a lake lies on, as a share of a whole turn. */
function sideOf([x, z]: Point): number {
  if (Math.abs(x) > Math.abs(z)) return x > 0 ? 0.25 : 0.75;
  return z > 0 ? 0 : 0.5;
}

const bump = (t: number, at: number, wide: number, high: number): number =>
  high * Math.exp(-(((t - at) / wide) ** 2));

const COAST_SHAPES: Readonly<
  Record<
    OutskirtsChosen["exposure"],
    (size: number, cape: number, shift: number) => (t: number) => number
  >
> = {
  sheltered: (size, _, shift) => (t) =>
    44 + 0.72 * Math.max(0, Math.abs(t - shift) - 0.32 * size),
  cove: (size) => (t) =>
    30 +
    bump(t, 0.56 * size, 0.24 * size, 0.34 * size) +
    bump(t, -0.56 * size, 0.24 * size, 0.34 * size) +
    0.52 * Math.max(0, Math.abs(t) - 0.62 * size),
  "twin-bays": (size, cape, shift) => (t) =>
    36 +
    bump(t, shift, 0.16 * size, 38 + 0.08 * size) -
    bump(Math.abs(t - shift), 0.34 * size, 0.18 * size, 22) +
    bump(t, cape, 0.3 * size, 0.34 * size) +
    0.48 * Math.max(0, -t - 0.6 * size) +
    0.58 * Math.max(0, t - 1.35 * size),
  headland: (size, cape) => (t) =>
    24 +
    bump(t, cape, 0.34 * size, 0.38 * size) +
    0.24 * Math.max(0, -t - 0.68 * size) +
    0.28 * Math.max(0, t - 1.55 * size),
  "wide-bay": (size, cape) => (t) =>
    38 +
    bump(t, cape, 0.3 * size, 0.42 * size) +
    0.5 * Math.max(0, -t - 0.55 * size) +
    0.62 * Math.max(0, t - 1.4 * size),
};

/** Continuous coastal profile shaped by the exposure axis and world seed. */
function coastShape(
  exposure: OutskirtsChosen["exposure"],
  size: number,
  chances: Chances,
): (t: number) => number {
  const cape = chances.range(0.7, 1.05) * size;
  const shift = chances.range(-0.08, 0.08) * size;
  return COAST_SHAPES[exposure](size, cape, shift);
}

const COVE_BIAS: Readonly<Record<OutskirtsChosen["shore"], number>> = {
  beaches: 0.22,
  mixed: 0,
  cliffs: -0.22,
  estuary: 0.32,
};

const HEADLAND_SCALE: Readonly<Record<OutskirtsChosen["shore"], number>> = {
  beaches: 0.72,
  mixed: 1,
  cliffs: 1.3,
  estuary: 0.6,
};

export function coastOf(
  lake: Point,
  { size, edge }: Outline,
  o: number,
  chances: Chances,
  found?: ArrayLike<number>,
  outskirts: OutskirtsChosen = DEFAULT_OUTSKIRTS,
): Coast {
  const open = sideOf(lake) * TAU + chances.range(-0.12, 0.12);
  const sx = Math.sin(open);
  const sz = Math.cos(open);
  const side = chances.pick([-1, 1]);
  const along: Field = (x, z) => (x * sz - z * sx) * side;
  const waveA = chances.range(100, 165);
  const waveB = chances.range(34, 52);
  const ampA = chances.range(48, 74);
  const shape = coastShape(outskirts.exposure, size, chances);
  /** The coast is a wandering line across the seaward side, `line(t)` meters out. */
  const line = (t: number): number =>
    size * 0.5 +
    shape(t) +
    ampA * (noise(t / waveA + o, 3.5) - 0.35) +
    24 * (noise(t / waveB + o, 9.5) - 0.5) +
    7 * (noise(t / 12 + o, 21.5) - 0.5);
  // Where the line runs out toward the sea, a point is nearer to it than straight ahead. Without that every slope on the side of a cape is a wall.
  const toSea: Field = (x, z) => {
    const t = along(x, z);
    const lean = (line(t + 9) - line(t - 9)) / 18;
    return (line(t) - x * sx - z * sz) / Math.sqrt(1 + lean * lean);
  };
  const shoreAt = (t: number): Point => {
    const x = t * side * sz;
    const z = t * side * sx;
    let out = size * 0.5;
    for (let k = 0; k < 24; k++) out += toSea(out * sx + x, out * sz - z);
    return [out * sx + x, out * sz - z];
  };
  /** Where the shore has gone out too far and stays there. */
  const endOf = (way: number): number => {
    const isGone = (t: number): boolean =>
      [0, 12, 24, 36, 48].every(
        (more) => edge(...shoreAt(way * (t + more))) > BAY,
      );
    let t = 0;
    while (t < Math.max(size, 300) && !isGone(t)) t += 4;
    return t;
  };
  const ends = found ?? [endOf(-1), endOf(1)];
  const [before, after] = [ends[0] as number, ends[1] as number];
  const coveBias = COVE_BIAS[outskirts.shore];
  return {
    open,
    toSea,
    along,
    shoreAt,
    ends,
    outside: (x, z): number => {
      const t = along(x, z);
      return Math.max(-t - before, t - after);
    },
    cove: (x, z) =>
      smooth(0.3, 0.68, noise(x / 105 + o, z / 105 + 5) + coveBias),
  };
}

/** How far from the water the land begins to climb. */
export const footAt = (x: number, z: number, cove: number, o: number): number =>
  lerp(2 + 4 * noise(x / 19, z / 19 + o), 22, cove);

/** How steeply turf falls to the sea, and how gently it does in a cove. */
const FALLS = { turf: 0.6, cove: 0.2 } as const;

/**
 * The land by the sea, `d` meters from the water, where the hills would stand
 * `out` meters high: sandy coves where it runs low, and between them headlands
 * that fall to the water as steep turf, with a rounded brow.
 */
export function shoreland(
  { cove: coveAt, along }: Coast,
  size: number,
  o: number,
  shore: OutskirtsChosen["shore"] = "mixed",
): (x: number, z: number, out: number, d: number) => number {
  const headlandScale = HEADLAND_SCALE[shore];
  return (x, z, out, d) => {
    if (d < 0) {
      return 0.05 + 0.055 * Math.max(-30, d) - 5 * smooth(20, 90, -d);
    }
    const cove = coveAt(x, z);
    const headland =
      (6 +
        13 * noise(x / 120, z / 120 + o) +
        5 * smooth(0.2 * size, 0.8 * size, Math.abs(along(x, z)))) *
      headlandScale;
    const high = Math.max(out, lerp(out, headland, smooth(120, 40, d)));
    const top = lerp(
      lerp(high, Math.max(1.6, out * 0.5), cove),
      out,
      smooth(55, 150, d),
    );
    const foot = footAt(x, z, cove, o);
    const brow = 5 + 4 * noise(x / 31 + o, z / 31);
    const climbs =
      0.055 * Math.min(d, foot) +
      0.05 +
      lerp(FALLS.turf, FALLS.cove, cove) *
        Math.max(0, d - foot) *
        smooth(-2, 9, d - foot);
    const under = clamp(0.5 + (top - climbs) / (2 * brow));
    // By the shore it lies above the water. Farther in it may lie lower, and goes over to that a little at a time.
    return Math.max(
      lerp(
        0.05 + 0.055 * Math.min(d, 14),
        Math.min(out, 0.8),
        smooth(80, 150, d),
      ),
      lerp(top, climbs, under) - brow * under * (1 - under),
    );
  };
}
