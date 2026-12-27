// From where a world is painted for its map: the side, tilt and distance at which
// its places fill the picture. The same world always gives the same view, and
// nothing is placed by hand.

import type { Plan } from "@gaia/plan";
import { type Eye, type HeightAt, groundUnder, projection } from "./eye.ts";

/** The clock at which every map is painted. */
export const HOUR = 10;
/** How thick the air over a small land is when it is painted for its map, and the size in meters up to which a land is small. */
const AIR = 0.00085;
const SMALL = 300;
/** How thick the air is over a land of a size. A large one is seen from farther off, and is to lie in no more haze than a small one. */
export const airOver = (size: number): number =>
  AIR * Math.min(1, SMALL / size);
const LENS = (40 * Math.PI) / 180;
const TILTS = [-0.44, -0.52, -0.68];
/** In a slim picture the land takes little of the height, unless one looks at it from higher up. */
const SLIM = { form: 0.8, tilts: [-0.68, -0.85, -1.05], usual: -0.95 } as const;
const USUAL = -0.52;
/** How a map looks at the land. */
export type Side = Pick<Eye, "pitch" | "yaw">;
export const isSameSide = (a: Side, b: Side): boolean =>
  a.yaw === b.yaw && a.pitch === b.pitch;
/** How much better another side has to be before a map leaves the one from which somebody knows it. In real worlds one village more made up to 0.28, and a side taken by chance is about as far behind the best as this. To come back the old side would have to be better by as much, so a map never goes to and fro. */
const CLEARLY = 0.35;
/** Ways round the land that are tried. */
const SIDES = 24;
/** Past so many widths of the world the land dissolves into the sky. */
const HORIZON = 3.5;
/** The way toward the morning sun, in x and z. */
const SUN = [-0.744, 0.668] as const;
/** Meters that each building family takes, upward and to each side, and its weight. */
const SIZES = {
  home: { tall: 11, wide: 9, weight: 1 },
  landmark: { tall: 27, wide: 12, weight: 3 },
  working: { tall: 14, wide: 10, weight: 1.5 },
  civic: { tall: 7, wide: 7, weight: 1 },
} as const;
/** The part of the picture that all places fill, in a wide, an upright and a slim one. */
const FRAMES = {
  wide: { left: 0.05, right: 0.95, top: 0.2, bottom: 0.95 },
  tall: { left: 0.05, right: 0.95, top: 0.16, bottom: 0.95 },
  slim: { left: 0.01, right: 0.99, top: 0.08, bottom: 0.86 },
} as const;
type Frame = (typeof FRAMES)[keyof typeof FRAMES];
function frameFor(form: number): Frame {
  if (form < SLIM.form) return FRAMES.slim;
  return FRAMES[form > 1 ? "wide" : "tall"];
}
/** Steps back and closer until all places just fill it. */
const PASSES = 14;

/** What of a world the view depends on. */
export interface Viewed {
  readonly size: number;
  readonly placed: readonly Pick<
    Plan["placed"][number],
    "kind" | "x" | "z" | "scale" | "entity"
  >[];
}

/** A home or a landmark. */
interface Thing {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly tall: number;
  readonly wide: number;
  readonly quality: number;
  /** A landmark counts for three homes. */
  readonly weight: number;
}

function thingsIn({ placed }: Viewed, height: HeightAt): Thing[] {
  return placed.flatMap(({ kind, x, z, scale, entity }): Thing[] => {
    if (
      kind !== "home" &&
      kind !== "landmark" &&
      kind !== "working" &&
      kind !== "civic"
    ) {
      return [];
    }
    const { tall, wide, weight } = SIZES[kind];
    return [
      {
        x,
        z,
        y: height(x, z),
        tall: tall * scale,
        wide: wide * scale,
        quality: entity.quality,
        weight,
      },
    ];
  });
}

const mean = (of: readonly number[]): number =>
  of.reduce((sum, v) => sum + v / of.length, 0);

type Bounds = { -readonly [K in keyof Frame]: number };
/** The part of the picture that the things take, or a much too wide one where not all are before the eye. */
function boundsOf(
  things: readonly Thing[],
  see: ReturnType<typeof projection>,
  form: number,
): Bounds {
  const bounds = { left: 9, right: -9, top: 9, bottom: -9 };
  let isBefore = true;
  for (const { x, y, z, tall, wide } of things) {
    const foot = see(x, y, z);
    const head = see(x, y + tall, z);
    const aside = (wide * foot.meter) / form;
    if (foot.deep < 10) isBefore = false;
    bounds.left = Math.min(bounds.left, foot.u - aside);
    bounds.right = Math.max(bounds.right, foot.u + aside);
    bounds.top = Math.min(bounds.top, head.v);
    bounds.bottom = Math.max(bounds.bottom, foot.v + 0.4 * wide * foot.meter);
  }
  return isBefore ? bounds : { ...bounds, left: -9, right: 9 };
}

/** Steps back or closer, and to the side, until all places just fill the frame. */
function filling(
  things: readonly Thing[],
  { yaw, pitch }: Pick<Eye, "yaw" | "pitch">,
  { size, form, frame }: { size: number; form: number; frame: Frame },
): Eye {
  const forward = [
    -Math.sin(yaw) * Math.cos(pitch),
    Math.sin(pitch),
    -Math.cos(yaw) * Math.cos(pitch),
  ] as const;
  const y = mean(things.map((t) => t.y));
  let x = mean(things.map((t) => t.x));
  let z = mean(things.map((t) => t.z));
  let far = size;
  let stride = 0.8;
  let last = 1;
  const eyeNow = (): Eye => ({
    x: x - forward[0] * far,
    y: y - forward[1] * far,
    z: z - forward[2] * far,
    yaw,
    pitch,
    lens: LENS,
  });
  let eye = eyeNow();
  for (let pass = 0; pass < PASSES; pass++) {
    eye = eyeNow();
    const see = projection(eye, form);
    const b = boundsOf(things, see, form);
    const tall = b.bottom - b.top;
    const grow = Math.max(
      (b.right - b.left) / (frame.right - frame.left),
      tall / (frame.bottom - frame.top),
    );
    if (!Number.isFinite(grow) || grow > 8) {
      far *= 1.6;
      continue;
    }
    // In a small world the eye stands so close that a full step goes too far, back and forth without end.
    const isBeyond = (grow - 1) * (last - 1) < 0 && Math.abs(grow - 1) > 0.1;
    if (isBeyond) stride *= 0.6;
    last = grow;
    const aside = (b.left + b.right) / 2 - (frame.left + frame.right) / 2;
    const isHigh = grow > 0.98 && tall > (frame.bottom - frame.top) * 0.97;
    // What is left over goes to the hills and the sea, not to the meadow in front.
    const down = isHigh
      ? (b.top + b.bottom) / 2 - (frame.top + frame.bottom) / 2
      : b.bottom - frame.bottom + 0.03;
    const { meter } = see(x, y, z);
    const side = ((aside * form) / meter) * 0.8;
    const deep = (-down / meter / Math.max(0.35, Math.sin(-pitch))) * 0.6;
    x += Math.cos(yaw) * side - Math.sin(yaw) * deep;
    z += -Math.sin(yaw) * side - Math.cos(yaw) * deep;
    far *= 1 + (grow - 1) * stride;
  }
  return eye;
}

/** The share of the things that something nearer stands before, or a hill. The one in the worst state counts for three: the map must not hide it. */
function hiddenShare(
  things: readonly Thing[],
  eye: Eye,
  form: number,
  height: HeightAt,
): number {
  const see = projection(eye, form);
  const poorest = poorestOf(things);
  const seen = things
    .map((thing) => ({ thing, at: see(thing.x, thing.y, thing.z) }))
    .toSorted((a, b) => a.at.deep - b.at.deep);
  let hidden = 0;
  seen.forEach(({ thing, at }, i) => {
    const top = at.v - thing.tall * at.meter * 0.9;
    const isCovered = seen.slice(0, i).some(({ thing: other, at: near }) => {
      const aside = Math.abs(near.u - at.u) * form;
      const isBefore = aside < other.wide * near.meter * 0.7;
      const head = near.v - other.tall * near.meter;
      return isBefore && head < top + (at.v - top) * 0.45;
    });
    if (!isCovered && !isBehindHill(thing, eye, height)) return;
    hidden += thing.weight * (thing === poorest ? 3 : 1);
  });
  return hidden / things.reduce((sum, { weight }) => sum + weight, 0);
}
function isBehindHill(
  { x, y, z, tall }: Thing,
  eye: Eye,
  height: HeightAt,
): boolean {
  return [0.35, 0.6, 0.8, 0.9].some((share) => {
    const ground = height(
      eye.x + (x - eye.x) * share,
      eye.z + (z - eye.z) * share,
    );
    return ground > eye.y + (y + tall * 0.5 - eye.y) * share;
  });
}

/** The landmark in the worst state, or the home where there is no landmark. */
function poorestOf(things: readonly Thing[]): Thing {
  const marks = things.filter(({ weight }) => weight > 1);
  const all = marks.length > 0 ? marks : things;
  return all.reduce((a, b) => (b.quality < a.quality ? b : a));
}

/** Which shares of the picture are water, sky, and land where nothing stands. It is asked at some spots only, in a row more than one sees. */
function emptyShares(
  eye: Eye,
  form: number,
  size: number,
  height: HeightAt,
): { readonly water: number; readonly sky: number; readonly bare: number } {
  const [columns, rows] = [15, 10];
  const count = { water: 0, sky: 0, bare: 0 };
  for (let j = -1; j < rows - 1; j++) {
    for (let i = 0; i < columns; i++) {
      const v = Math.max(0.004, (j + 0.5) / 9);
      const spot = groundUnder(eye, form, [(i + 0.5) / columns, v], height);
      if (spot === undefined || spot.far > size * HORIZON) count.sky++;
      else if (height(spot.x, spot.z) <= 0.05) count.water++;
      else if (Math.max(Math.abs(spot.x), Math.abs(spot.z)) > size * 0.5) {
        count.bare++;
      }
    }
  }
  const all = columns * rows;
  return {
    water: count.water / all,
    sky: count.sky / all,
    bare: count.bare / all,
  };
}

/** How good a view is: large places that nothing hides, little water, sky and empty land, the sun behind the painter, and the poorest place not at the edge. */
function worthOf(
  eye: Eye,
  things: readonly Thing[],
  { size, form, height }: { size: number; form: number; height: HeightAt },
): number {
  const see = projection(eye, form);
  const weight = things.reduce((sum, t) => sum + t.weight, 0);
  const scale = things.reduce(
    (sum, t) => sum + see(t.x, t.y, t.z).meter * t.weight,
    0,
  );
  const { water, sky, bare } = emptyShares(eye, form, size, height);
  const sun = Math.sin(eye.yaw) * SUN[0] + Math.cos(eye.yaw) * SUN[1];
  const poorest = poorestOf(things);
  const { u } = see(poorest.x, poorest.y, poorest.z);
  return (
    (scale / weight) * size * 1.1 -
    hiddenShare(things, eye, form, height) * 1.6 -
    Math.max(0, water - 0.1) * 2.2 -
    sky * 2 -
    bare * 0.7 +
    sun * 0.16 -
    Math.max(0, Math.abs(u - 0.5) - 0.38) * 1.5 -
    Math.abs(eye.pitch - (form < SLIM.form ? SLIM.usual : USUAL)) * 0.8
  );
}

/** All ways to look at a land that are tried for a picture of a form. */
const sidesFor = (form: number): Side[] =>
  Array.from(
    { length: SIDES },
    (_, side) => (side / SIDES) * Math.PI * 2,
  ).flatMap((yaw) =>
    (form < SLIM.form ? SLIM.tilts : TILTS).map((pitch) => ({ yaw, pitch })),
  );

/** The eye that sees a world best in a picture of a form, or undefined for a world without any building. It looks from the side that is `known` from the last map, unless another is clearly better. */
export function viewpoint(
  world: Viewed,
  height: HeightAt,
  form: number,
  known?: Side,
): Eye | undefined {
  const things = thingsIn(world, height);
  if (things.length === 0) return undefined;
  const { size } = world;
  const frame = frameFor(form);
  const from = (side: Side): { readonly eye: Eye; readonly worth: number } => {
    const eye = filling(things, side, { size, form, frame });
    return { eye, worth: worthOf(eye, things, { size, form, height }) };
  };
  const best = sidesFor(form)
    .map(from)
    .reduce((a, b) => (b.worth > a.worth ? b : a));
  if (known === undefined) return best.eye;
  const kept = from({ yaw: known.yaw, pitch: known.pitch });
  return best.worth - kept.worth > CLEARLY ? best.eye : kept.eye;
}
