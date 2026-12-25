// Stones as solids cut by planes. A painter sees a stone as a few flat facets,
// each one value, with worn edges between them, so a stone here is its facets.
// Being planes, stones can be split, chipped, stacked and stood on without any
// guessing.

import {
  type Vec3,
  add,
  cross,
  distance,
  dot,
  mix,
  onto,
  scale,
  spin,
  turnY,
  unit,
} from "@gaia/numbers";

/** A point p is inside when dot(n, p) <= d. */
export interface Plane {
  readonly n: Vec3;
  readonly d: number;
}

export interface Stone {
  readonly planes: readonly Plane[];
  /** The way its beds face. Layers, cracks and the painted slabs follow it. */
  readonly bed: Vec3;
  /** Meters its edges are worn by, and how far its faces swell and dip. */
  readonly wear: number;
  /** 0 keeps every facet flat, 1 rounds the light over them as water does. */
  readonly round: number;
  readonly key: number;
}

export interface Facet {
  readonly n: Vec3;
  readonly points: readonly Vec3[];
  readonly middle: Vec3;
}

const ORIGIN: Vec3 = [0, 0, 0];

/** Half the side of the square a facet is cut from, in meters: more than any stone is wide. */
const SHEET = 60;

/** What is left of a polygon behind a plane. */
function clipped(poly: readonly Vec3[], { n, d }: Plane): Vec3[] {
  return poly.flatMap((p, k) => {
    const r = poly[(k + 1) % poly.length] as Vec3;
    const a = dot(n, p) - d;
    const c = dot(n, r) - d;
    const kept = a <= 0 ? [p] : [];
    return a < 0 !== c < 0 && a !== c
      ? [...kept, mix(p, r, a / (a - c))]
      : kept;
  });
}

/** One plane's polygon, cut by every other plane. A plane that lies behind another one of the same facing has none. */
function polygonOf(planes: readonly Plane[], i: number): readonly Vec3[] {
  const { n, d } = planes[i] as Plane;
  const t = onto(Math.abs(n[1]) > 0.8 ? [1, 0, 0] : [0, 1, 0], n);
  const b = cross(n, t);
  const o = scale(n, d);
  const corner = (u: number, v: number): Vec3 =>
    add(o, add(scale(t, u * SHEET), scale(b, v * SHEET)));
  let poly = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
  for (const [j, other] of planes.entries()) {
    if (j === i) continue;
    const isSame = dot(other.n, n) > 0.99999;
    if (isSame && (other.d < d || (other.d === d && j < i))) return [];
    poly = clipped(poly, other);
    if (poly.length === 0) return [];
  }
  return poly;
}

const made = new WeakMap<Stone, readonly Facet[]>();

/** The facets of a stone, each counterclockwise from outside. They are asked for often, so each stone keeps its own. */
export function facets(s: Stone): readonly Facet[] {
  const had = made.get(s);
  if (had !== undefined) return had;
  const out = s.planes.flatMap(({ n }, i): Facet[] => {
    const poly = polygonOf(s.planes, i);
    const points = poly.filter(
      (p, k) => distance(p, poly[(k + 1) % poly.length] as Vec3) > 0.004,
    );
    if (points.length < 3) return [];
    const middle = scale(points.reduce(add, ORIGIN), 1 / points.length);
    return [{ n, points, middle }];
  });
  made.set(s, out);
  return out;
}

const cornersOf = (s: Stone): readonly Vec3[] =>
  facets(s).flatMap((f) => f.points);

export function middleOf(s: Stone): Vec3 {
  const p = cornersOf(s);
  if (p.length === 0) return ORIGIN;
  return scale(p.reduce(add, ORIGIN), 1 / p.length);
}

/** The farthest a stone goes one way. */
export const reachOf = (s: Stone, n: Vec3): number =>
  Math.max(...cornersOf(s).map((p) => dot(p, n)));
export const highest = (s: Stone): number => reachOf(s, [0, 1, 0]);
export const lowest = (s: Stone): number => -reachOf(s, [0, -1, 0]);

/** The heights at which an upright line enters and leaves a stone, or nothing when it misses. */
export function through(
  s: Stone,
  x: number,
  z: number,
): readonly [low: number, high: number] | undefined {
  let low = -1e9;
  let high = 1e9;
  for (const { n, d } of s.planes) {
    const r = d - n[0] * x - n[2] * z;
    const isUpright = Math.abs(n[1]) < 1e-6;
    if (isUpright && r < 0) return undefined;
    if (isUpright) continue;
    if (n[1] > 0) high = Math.min(high, r / n[1]);
    else low = Math.max(low, r / n[1]);
  }
  return low < high ? [low, high] : undefined;
}

const reshaped = (
  s: Stone,
  change: (p: Plane) => Plane,
  bed = s.bed,
): Stone => ({ ...s, planes: s.planes.map(change), bed });

export const moved = (s: Stone, by: Vec3): Stone =>
  reshaped(s, ({ n, d }) => ({ n, d: d + dot(n, by) }));

export const turned = (s: Stone, t: number): Stone =>
  reshaped(s, ({ n, d }) => ({ n: turnY(n, t), d }), turnY(s.bed, t));

export function tilted(
  s: Stone,
  axis: Vec3,
  by: number,
  about: Vec3 = ORIGIN,
): Stone {
  const k = unit(axis);
  const centered = moved(s, scale(about, -1));
  return moved(
    reshaped(
      centered,
      ({ n, d }) => ({ n: spin(n, k, by), d }),
      spin(s.bed, k, by),
    ),
    about,
  );
}

export const cut = (s: Stone, ...planes: readonly Plane[]): Stone => ({
  ...s,
  planes: [...s.planes, ...planes.map(({ n, d }) => ({ n: unit(n), d }))],
});

/** Knocks a corner or an edge off: a cut facing `n`, `deep` meters in from the farthest point that way. */
export function chipped(s: Stone, n: Vec3, deep: number): Stone {
  const u = unit(n);
  return cut(s, { n: u, d: reachOf(s, u) - deep });
}

/** Breaks a stone in two through a point. Both halves keep their faces and gain a raw one. */
export function split(
  s: Stone,
  at: Vec3,
  n: Vec3,
  gap: number,
): readonly [before: Stone, behind: Stone] {
  const u = unit(n);
  const d = dot(u, at);
  return [
    { ...cut(s, { n: u, d: d - gap / 2 }), key: s.key + 0.31 },
    { ...cut(s, { n: scale(u, -1), d: -d - gap / 2 }), key: s.key + 0.57 },
  ];
}

/**
 * Lowers a stone until it lies on the others, or on the ground when it misses
 * them all. It settles past the single highest point it would teeter on, until a
 * third of its bed is carried, so it never balances on a nub. `bite` meters are
 * lost in the joint.
 */
export function rested(
  s: Stone,
  on: readonly Stone[],
  ground: number,
  bite: number,
): Stone {
  const low = lowest(s);
  const under = facets(s).flatMap(({ n, middle, points }) =>
    n[1] < -0.2
      ? [
          middle,
          ...points.map((p) => mix(p, middle, 0.15)),
          ...points.map((p) => mix(p, middle, 0.55)),
        ]
      : [],
  );
  /** How far it has to rise for one point of its underside to clear what lies below. */
  const liftAt = ([x, , z]: Vec3): number[] => {
    const own = through(s, x, z);
    if (own === undefined) return [];
    const tops = on.flatMap((o) => through(o, x, z)?.[1] ?? []);
    return tops.length === 0 ? [] : [Math.max(...tops.map((t) => t - own[0]))];
  };
  const lifts = (under.length > 0 ? under : [middleOf(s)])
    .flatMap(liftAt)
    .toSorted((a, b) => b - a);
  const most = lifts[0] ?? -1e9;
  const near = lifts.filter((l) => l > most - 0.5 * (highest(s) - low));
  const lift = near[Math.floor(near.length * 0.34)] ?? -1e9;
  return moved(s, [0, Math.max(ground - low, lift) - bite, 0]);
}

/** Lays a great stone across supports that all end in the plane `n`, `d`. Its bed is dressed to that plane, so it touches every one of them. */
export function laid(s: Stone, n: Vec3, d: number): Stone {
  const u = unit(n);
  const under = -reachOf(s, scale(u, -1));
  const thick = reachOf(s, u) - under;
  const level = d - 0.02;
  return cut(moved(s, scale(u, level - 0.2 * thick - under)), {
    n: scale(u, -1),
    d: -level,
  });
}

export const grown = (s: Stone, k: number): Stone => ({
  ...s,
  wear: s.wear * k,
  planes: s.planes.map(({ n, d }) => ({ n, d: d * k })),
});

/** How deep a point lies inside a stone, meters: below zero outside. Once it is known to be below `enough` the exact depth no longer matters. */
export function depth(s: Stone, p: Vec3, enough = -1e9): number {
  let least = 1e9;
  for (const { n, d } of s.planes) {
    const e = d - n[0] * p[0] - n[1] * p[1] - n[2] * p[2];
    if (e >= least) continue;
    least = e;
    if (least < enough) return least;
  }
  return least;
}

/** One short piece of the line where a stone meets the ground. */
interface Edge {
  readonly a: Vec3;
  readonly b: Vec3;
  /** The way out from the stone. */
  readonly out: Vec3;
}

/** The line where a stone meets the ground at height `y`. */
export const slice = (s: Stone, y: number): Edge[] =>
  facets(s).flatMap(({ n, points }): Edge[] => {
    const crossing = points.flatMap((p, i) => {
      const q = points[(i + 1) % points.length] as Vec3;
      if (p[1] < y === q[1] < y) return [];
      return [mix(p, q, (y - p[1]) / (q[1] - p[1]))];
    });
    const [a, b] = crossing;
    if (a === undefined || b === undefined || crossing.length > 2) return [];
    if (distance(a, b) <= 0.01) return [];
    return [{ a, b, out: unit([n[0], 0, n[2]], [0, 0, 1]) }];
  });
