// Which thing of the world a person points at. Simple shapes stand for the things, so it
// knows nothing of paint or of what has been loaded.

import type { Block, Post } from "@gaia/forms";
import type { Placed } from "@gaia/plan";
import type { Outline, Sightline } from "./outline.ts";
import { type Ray, toGround } from "./ray.ts";

/** Something that stands in the world and can be pointed at. */
export interface Target {
  /** The entity it stands for. The post at a fork and the board at a gate stand for none. */
  readonly id?: string;
  /** The house whose name is on it. */
  readonly names?: Target;
  readonly kind: string;
  readonly stature: Placed["stature"];
  readonly x: number;
  readonly z: number;
  readonly turn: number;
  readonly scale: number;
  /** Its own measures, before its scale. */
  readonly radius: number;
  readonly height: number;
  readonly solids: readonly (Post | Block)[];
  /** What one sees of it, for a landmark. */
  readonly outline?: Outline;
}

/** Meters that a ray goes, and the angle by which a small thing far off is easier to point at. */
export interface Reach {
  readonly reach?: number;
  readonly slack?: number;
}
const REACH = 400;
const SLACK = 0.006;
/** Walls and towers are carried up by so much for the roof above them: where one clicks, and where one asks what they hide, up to the ridge. */
const ROOF = 1.35;
const RIDGE = 1.8;
/** What hides something behind it: walls and crowns. Flowers and shrubs only frame it. */
const HIDING: ReadonlySet<Target["stature"]> = new Set(["walls", "crown"]);
/** Rays across a thing and up it, by which one asks how much of it is free, and how much of its width they span. */
const ASKED = { across: 7, up: 8, wide: 0.9 } as const;
/** What a person walks round reaches at least so high, in meters. */
const HIGH = 1.2;

/** What stands for a thing without walls: an ellipsoid with the height of its middle, half its width and half its height, as shares of the thing's own radius and height. */
type Egg = readonly [middle: number, wide: number, tall: number];
const EGGS = {
  crown: [
    [0.58, 0.54, 0.3],
    [0.22, 0.1, 0.26],
  ],
  /** For a building of round towers alone. */
  walls: [[0.4, 0.74, 0.62]],
  sign: [[0.55, 1, 0.5]],
  low: [[0.25, 0.66, 0.45]],
} as const satisfies Readonly<Record<string, readonly Egg[]>>;
function eggsOf({ kind, stature }: Target): readonly Egg[] {
  if (stature === "crown" || stature === "walls") return EGGS[stature];
  return kind === "sign" ? EGGS.sign : EGGS.low;
}

const isPost = (solid: Post | Block): solid is Post => "radius" in solid;

type Vector = readonly [x: number, y: number, z: number];
const turned = ([x, y, z]: Vector, turn: number): Vector => {
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  return [x * c - z * s, y, x * s + z * c];
};

/** The part of a ray in which something holds, in meters. */
type Span = readonly [near: number, far: number];
const both = (a: Span, b: Span): Span => [
  Math.max(a[0], b[0]),
  Math.min(a[1], b[1]),
];
/** Between two levels along one axis. */
function between(at: number, by: number, low: number, high: number): Span {
  const [a, b] = [(low - at) / by, (high - at) / by];
  return [Math.min(a, b), Math.max(a, b)];
}
const NOWHERE: Span = [Infinity, -Infinity];

const dot = (p: readonly number[], q: readonly number[]): number =>
  p.reduce((sum, v, i) => sum + v * (q[i] as number), 0);

/** Where a ray enters an egg. An eye inside one looks past it, so leaves overhead never catch a click that is meant for the lawn. */
function intoEgg(
  { from, along }: Ray,
  [x, y, z]: Vector,
  flat: number,
  tall: number,
): number {
  const o = [(from[0] - x) / flat, (from[1] - y) / tall, (from[2] - z) / flat];
  const d = [along[0] / flat, along[1] / tall, along[2] / flat];
  const [a, b, c] = [dot(d, d), dot(o, d), dot(o, o) - 1];
  const inner = b * b - a * c;
  if (c <= 0 || inner < 0 || b >= 0) return Infinity;
  return (-b - Math.sqrt(inner)) / a;
}

/** A ray in the own meters of a thing, and what is added to its walls there, to the sides and upward. */
interface Inside extends Sightline {
  readonly height: number;
  readonly more: number;
  readonly roof: number;
}

function throughPost(
  { at, by, height, more, roof }: Inside,
  { at: [px, py, pz], radius, height: tall }: Post,
): Span {
  const [x, z, r] = [at[0] - px, at[2] - pz, radius + more];
  const a = by[0] ** 2 + by[2] ** 2;
  const b = x * by[0] + z * by[2];
  const inner = b * b - a * (x * x + z * z - r * r);
  if (inner < 0) return NOWHERE;
  const root = Math.sqrt(inner);
  const top = Math.min(height, (py + tall) * roof) + more;
  return both(
    [(-b - root) / a, (-b + root) / a],
    between(at[1], by[1], 0, top),
  );
}

function throughBlock(
  { at, by, height, more, roof }: Inside,
  { at: [px, py, pz], half, turn }: Block,
): Span {
  const top = Math.min(height, (py + half[1]) * roof);
  const o = turned([at[0] - px, at[1] - top / 2, at[2] - pz], turn);
  const d = turned(by, turn);
  const sides = [half[0], top / 2, half[2]].map((side) => side + more);
  return ([0, 1, 2] as const)
    .map((i) => between(o[i], d[i], -(sides[i] as number), sides[i] as number))
    .reduce(both);
}

/** A ray as a thing sees it, in its own turn and meters. */
function sightline(
  { from, along }: Ray,
  { x, z, turn, scale }: Target,
  y: number,
): Sightline {
  const scaled = ([a, b, c]: Vector): Vector => [
    a / scale,
    b / scale,
    c / scale,
  ];
  return {
    at: scaled(turned([from[0] - x, from[1] - y, from[2] - z], turn)),
    by: scaled(turned(along, turn)),
  };
}

/** Where a ray enters a building through one of its walls or round towers. */
function intoWalls(
  ray: Ray,
  target: Target,
  y: number,
  more: number,
  roof = ROOF,
): number {
  const { scale, height, solids } = target;
  const inside: Inside = {
    ...sightline(ray, target, y),
    height,
    more: more / scale,
    roof,
  };
  const enters = solids.map((solid) => {
    const [near, far] = isPost(solid)
      ? throughPost(inside, solid)
      : both([0, Infinity], throughBlock(inside, solid));
    return near < far && near > 0 ? near : Infinity;
  });
  return Math.min(Infinity, ...enters);
}

/** Where a ray enters the rough outline of a thing. */
function intoOutline(
  ray: Ray,
  target: Target,
  y: number,
  more: number,
): number {
  const { x, z, scale } = target;
  const radius = target.radius * scale;
  const height = target.height * scale;
  return Math.min(
    ...eggsOf(target).map(([middle, wide, tall]) =>
      intoEgg(
        ray,
        [x, y + middle * height, z],
        wide * radius + more,
        tall * height + more,
      ),
    ),
  );
}

function into(ray: Ray, target: Target, y: number, more: number): number {
  const { stature, solids } = target;
  return stature === "walls" && !solids.every(isPost)
    ? intoWalls(ray, target, y, more)
    : intoOutline(ray, target, y, more);
}

/** Whether a thing lies so near to a ray that it could be met, whatever its form is, up to so many meters. */
function isBeside(
  { from, along }: Ray,
  target: Target,
  { more, most }: { readonly more: number; readonly most: number },
): boolean {
  const radius = target.radius * target.scale;
  const [ox, oz] = [target.x - from[0], target.z - from[2]];
  const [dx, , dz] = along;
  if (ox * dx + oz * dz < -radius) return false;
  if (Math.hypot(ox, oz) - radius > most + 1) return false;
  const flat = Math.hypot(dx, dz);
  return flat <= 0.05 || Math.abs(ox * dz - oz * dx) / flat <= radius + more;
}

/** The first thing that a ray meets before the land hides it. */
export function pick(
  ray: Ray,
  targets: Iterable<Target>,
  ground: (x: number, z: number) => number,
  { reach = REACH, slack = SLACK }: Reach = {},
): Target | undefined {
  const land = toGround(ray, ground, reach);
  return firstOf(ray, targets, ground, { land, slack, into });
}

/** Where a ray enters what one sees of a landmark. */
function intoSeen(ray: Ray, target: Target, y: number, more: number): number {
  const { x, z, radius, scale, outline } = target;
  if (outline === undefined) return into(ray, target, y, more);
  const reach = radius * scale + more;
  const far = Math.hypot(x - ray.from[0], z - ray.from[2]);
  const flat = Math.max(0.05, Math.hypot(ray.along[0], ray.along[2]));
  return outline.metBy(sightline(ray, target, y), {
    near: (far - reach) / flat,
    far: (far + reach) / flat,
    more: more / scale,
  });
}
const intoSeenAlone: typeof into = (ray, target, y, more) =>
  intoSeen(ray, target, y, target.outline ? 0 : more);

/** What somebody means who clicks there. Of a landmark all counts that one sees, up to its spires, and where nothing else is meant also a finger's width beside it. */
export function meant(
  ray: Ray,
  targets: Iterable<Target>,
  ground: (x: number, z: number) => number,
): Target | undefined {
  const all = [...targets];
  const order = { land: toGround(ray, ground, REACH), slack: SLACK };
  return (
    firstOf(ray, all, ground, { ...order, into: intoSeenAlone }) ??
    firstOf(
      ray,
      all.filter(({ outline }) => outline),
      ground,
      { ...order, into: intoSeen },
    )
  );
}

function firstOf(
  ray: Ray,
  targets: Iterable<Target>,
  ground: (x: number, z: number) => number,
  {
    land,
    slack,
    into: enter,
  }: {
    readonly land: number;
    readonly slack: number;
    readonly into: typeof into;
  },
): Target | undefined {
  let best: Target | undefined;
  let nearest = Infinity;
  for (const target of targets) {
    const { x, z, radius, scale } = target;
    const more = slack * Math.hypot(x - ray.from[0], z - ray.from[2]);
    const most = best ? nearest : land;
    if (!isBeside(ray, target, { more, most })) continue;
    const far = enter(ray, target, ground(x, z), more);
    // A low plant stands in the land's surface, so its far side may lie just behind the ground.
    if (far >= Math.min(nearest, land + radius * scale * 0.5)) continue;
    [best, nearest] = [target, far];
  }
  return best;
}

/** Where a ray enters what one sees of a thing, up to the ridge of its roof. */
const intoSight = (ray: Ray, target: Target, y: number): number =>
  target.stature === "walls" && !target.solids.every(isPost)
    ? intoWalls(ray, target, y, 0, RIDGE)
    : intoOutline(ray, target, y, 0);

/** How much of a thing somebody sees from a place, from 0 to 1. Walls hide it with the roofs over them, and trees with their crowns. */
export function freeShare(
  from: Ray["from"],
  target: Target,
  targets: Iterable<Target>,
  ground: (x: number, z: number) => number,
): number {
  const [dx, dz] = [target.x - from[0], target.z - from[2]];
  const far = Math.hypot(dx, dz);
  const own = ground(target.x, target.z);
  const others = [...targets].filter(
    (one) => one !== target && HIDING.has(one.stature),
  );
  const wide = target.radius * target.scale * ASKED.wide;
  let [whole, free] = [0, 0];
  for (let i = 0; i < ASKED.across * ASKED.up; i++) {
    const aside = ((i % ASKED.across) / (ASKED.across - 1) - 0.5) * 2 * wide;
    const up = (Math.floor(i / ASKED.across) + 0.5) / ASKED.up;
    const to = [
      dx - (dz / far) * aside,
      own + up * target.height * target.scale - from[1],
      dz + (dx / far) * aside,
    ] as const;
    const long = Math.hypot(...to);
    const along = [to[0] / long, to[1] / long, to[2] / long] as const;
    const ray = { from, along };
    const at = intoSight(ray, target, own);
    if (at === Infinity) continue;
    whole++;
    const isHidden =
      toGround(ray, ground, at) < at - 1 ||
      others.some(
        (one) =>
          isBeside(ray, one, { more: 0, most: at }) &&
          intoSight(ray, one, ground(one.x, one.z)) < at,
      );
    if (!isHidden) free++;
  }
  return whole === 0 ? 0 : free / whole;
}

/** How many meters lie between a place and the nearest side of a thing: of the walls of a house as high as a person, and of anything else about where it stands. */
export function awayFrom(x: number, z: number, target: Target): number {
  const { turn, scale, solids, radius } = target;
  const [dx, dz] = [x - target.x, z - target.z];
  const [ox, , oz] = turned([dx / scale, 0, dz / scale], turn);
  const sides = solids.map((solid) => {
    const [px, py, pz] = solid.at;
    const tall = isPost(solid) ? solid.height : solid.half[1];
    if (py + tall < HIGH) return Infinity;
    if (isPost(solid)) return Math.hypot(ox - px, oz - pz) - solid.radius;
    const [bx, , bz] = turned([ox - px, 0, oz - pz], solid.turn);
    return Math.hypot(
      Math.max(0, Math.abs(bx) - solid.half[0]),
      Math.max(0, Math.abs(bz) - solid.half[2]),
    );
  });
  const least = Math.min(Infinity, ...sides);
  if (least < Infinity) return Math.max(0, least * scale);
  return Math.max(0, Math.hypot(dx, dz) - radius * scale * 0.5);
}
