// The kinds of stone that groups are made of. Each is centered on the origin,
// and `size` is its half extents. Every draw comes from the stream it is given,
// always in the same order.

import {
  type Stream,
  TAU,
  type Vec3,
  add,
  dot,
  sub,
  unit,
} from "@gaia/numbers";
import { type Plane, type Stone, chipped, facets, middleOf } from "./stone.ts";

/** Half extents of about these lengths, each up to 18% more or less. */
export function sized(r: Stream, w: number, h: number, d: number): Vec3 {
  const about = (l: number): number => l * r.range(1 - 0.18, 1 + 0.18);
  return [about(w), about(h), about(d)];
}

/** A plane that touches an egg of this size, drawn in to `k` of the way. */
const bitten = (size: Vec3, n: Vec3, k: number): Plane => ({
  n,
  d: Math.hypot(size[0] * n[0], size[1] * n[1], size[2] * n[2]) * k,
});

/** The way out at an angle about the upright axis, leaning up by `rise`. */
const outAt = (angle: number, rise: number): Vec3 =>
  unit([Math.sin(angle), rise, Math.cos(angle)]);

interface Chips {
  readonly count: number;
  /** How far a chip may turn from the way out at its corner: to the sides, down and up. */
  readonly stray: readonly [side: number, down: number, up: number];
  /** How deep it goes at the most, as a share of the stone's least extent. */
  readonly deep: number;
}

/** Corners go first: each chip takes one off, some shallow and long, some deep. */
function cornersGone(
  stone: Stone,
  size: Vec3,
  { count, stray: [side, down, up], deep }: Chips,
  r: Stream,
): Stone {
  const low = Math.min(...size);
  let s = stone;
  for (let i = 0; i < count; i++) {
    const m = middleOf(s);
    const p = r.pick(r.pick(facets(s)).points);
    if (p[1] < -0.2 * size[1]) continue;
    const stray: Vec3 = [
      r.range(-side, side),
      r.range(-down, up),
      r.range(-side, side),
    ];
    s = chipped(s, add(unit(sub(p, m)), stray), low * r.range(0.03, deep));
  }
  return s;
}

export interface Rough {
  /** Planes that bite deep, so no two boulders share an outline. */
  readonly great?: number;
  /** Adds more and gentler cuts, as water and frost do, 0 to 1. */
  readonly round?: number;
  readonly chips?: number;
}

/** A field boulder. A few great planes make it: walls that lean in, one or two broad tops at a slant, and shoulders cut between them. */
export function boulder(
  size: Vec3,
  r: Stream,
  { great = 3, round = 0.22, chips = 4 }: Rough = {},
): Stone {
  const planes: Plane[] = [{ n: [0, -1, 0], d: size[1] }];
  const put = (n: Vec3, low: number, high: number): void => {
    planes.push(bitten(size, n, r.range(low, high)));
  };
  const turn = r.range(0, TAU);
  const sides = r.pick([4, 5, 5, 6]) + Math.round(round * 3);
  const skew = r.range(0, TAU);
  for (let i = 0; i < sides; i++) {
    const a = turn + ((i + r.range(-0.32, 0.32)) / sides) * TAU;
    put(outAt(a, r.range(-0.08, 0.55)), 0.72, 0.98);
  }
  const crown = unit([
    Math.sin(skew) * r.range(0.1, 0.5),
    1,
    Math.cos(skew) * r.range(0.1, 0.5),
  ]);
  put(crown, 0.7, 0.92);
  const second = unit([
    -Math.sin(skew + r.range(-0.9, 0.9)) * r.range(0.35, 0.95),
    1,
    -Math.cos(skew) * r.range(0.35, 0.95),
  ]);
  put(second, 0.74, 0.94);
  for (let i = 0; i < great; i++) {
    const a = r.range(0, TAU);
    put(outAt(a, r.range(0.15, 1.1)), 0.62, 0.8);
  }
  for (let i = 0; i < round * 12 - 2; i++) {
    put(outAt(turn + i * 2.39996, r.range(-0.3, 1.5)), 0.84, 0.96);
  }
  const whole: Stone = {
    planes,
    bed: unit([r.range(-0.35, 0.35), 1, r.range(-0.35, 0.35)]),
    wear: Math.min(...size) * 0.05,
    round,
    key: r.range(0, 90),
  };
  return cornersGone(
    whole,
    size,
    { count: chips, stray: [0.5, 0.3, 0.5], deep: 0.14 },
    r,
  );
}

/**
 * A stone that lies: broad and low, long to one side where the ice came over it
 * and steep to the other where it tore away. Its top is one or two great planes
 * at a slant, its shoulders are cut between them and its walls, and nothing about
 * it comes to a point.
 */
export function hump(size: Vec3, r: Stream): Stone {
  const planes: Plane[] = [{ n: [0, -1, 0], d: size[1] }];
  const put = (n: Vec3, low: number, high: number): void => {
    planes.push(bitten(size, n, r.range(low, high)));
  };
  const steep = r.pick([0, Math.PI]) + r.range(-0.5, 0.5);
  const sides = r.pick([5, 6, 6, 7]);
  for (let i = 0; i < sides; i++) {
    const a = ((i + r.range(-0.3, 0.3)) / sides) * TAU;
    const lee =
      (1 +
        Math.sin(a) * Math.sin(steep + Math.PI / 2) +
        Math.cos(a) * Math.cos(steep + Math.PI / 2)) /
      2;
    const rise = 0.5 * (1 - lee) * r.range(0.5, 1.3) + r.range(-0.02, 0.16);
    put(outAt(a, rise), 0.76, 0.95);
  }
  const tip = r.range(0.12, 0.34);
  const over = steep - Math.PI / 2;
  const x = Math.sin(over) * tip;
  const z = Math.cos(over) * tip;
  put(unit([x, 1, z + r.range(-0.15, 0.15)]), 0.72, 0.86);
  for (let i = 0; i < 3; i++) {
    const a = r.range(0, TAU);
    put(outAt(a, r.range(0.7, 1.7)), 0.74, 0.88);
  }
  const whole: Stone = {
    planes,
    bed: unit([x, 1, z]),
    wear: Math.min(...size) * 0.05,
    round: 0.2,
    key: r.range(0, 90),
  };
  return cornersGone(
    whole,
    size,
    { count: 5, stray: [0.4, 0.1, 0.5], deep: 0.13 },
    r,
  );
}

interface Flat {
  readonly sides?: number;
  readonly chips?: number;
  readonly wear?: number;
  readonly round?: number;
}

/** One layer of bedded rock: a flat broken plate with leaning ends and corners knocked off. */
export function plate(
  size: Vec3,
  r: Stream,
  {
    sides = 7,
    chips = 4,
    wear = Math.min(size[1] * 0.14, 0.05),
    round = 0.4,
  }: Flat = {},
): Stone {
  const planes: Plane[] = [
    { n: unit([r.range(-0.09, 0.09), 1, r.range(-0.09, 0.09)]), d: size[1] },
    { n: unit([r.range(-0.07, 0.07), -1, r.range(-0.07, 0.07)]), d: size[1] },
  ];
  const turn = r.range(0, TAU);
  for (let i = 0; i < sides; i++) {
    const a = turn + ((i + r.range(-0.3, 0.3)) / sides) * TAU;
    const n = outAt(a, r.range(-0.2, 0.16));
    const wide = Math.hypot(size[0] * n[0], size[2] * n[2]);
    planes.push({
      n,
      d: wide * r.range(0.74, 1) + size[1] * Math.abs(n[1]) * 0.6,
    });
  }
  let s: Stone = { planes, bed: [0, 1, 0], wear, round, key: r.range(0, 90) };
  for (let i = 0; i < chips; i++) {
    const a = r.range(0, TAU);
    const n: Vec3 = [Math.sin(a), r.range(0.5, 1.5), Math.cos(a)];
    s = chipped(s, n, size[1] * r.range(0.2, 0.75));
  }
  return s;
}

/** A loaf of weathered granite, as tors are built from: broad and level above and below, its shoulders rounded off all about. */
export function loaf(size: Vec3, r: Stream): Stone {
  let s: Stone = {
    ...plate(size, r, { sides: 8, chips: 0 }),
    wear: Math.min(size[1] * 0.12, 0.07),
    round: 0.32,
  };
  for (let i = 0; i < 16; i++) {
    const a = ((i + r.range(-0.3, 0.3)) / 8) * TAU;
    const rise = (i < 8 ? 1 : -0.8) * r.range(0.6, 1.5);
    s = chipped(
      s,
      [Math.sin(a), rise, Math.cos(a)],
      size[1] * r.range(0.12, 0.42),
    );
  }
  return s;
}

const FACES: readonly Vec3[] = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];

interface Dressed {
  readonly chips?: number;
  /** How far its faces are out of true. */
  readonly rough?: number;
  readonly round?: number;
}

/** A stone a mason would choose: roughly square, its corners gone. */
export function block(
  size: Vec3,
  r: Stream,
  { chips = 5, rough = 0.13, round = 0.15 }: Dressed = {},
): Stone {
  const off = (): number => r.range(-rough, rough);
  const planes = FACES.map((n): Plane => ({
    n: unit([n[0] + off(), n[1] + off(), n[2] + off()]),
    d: Math.abs(dot(n, size)) * r.range(0.9, 1),
  }));
  const small = Math.min(...size);
  let s: Stone = {
    planes,
    bed: [0, 1, 0],
    wear: small * 0.08,
    round,
    key: r.range(0, 90),
  };
  for (let i = 0; i < chips; i++) {
    const n: Vec3 = [
      r.pick([-1, 1]) * r.range(0.3, 1),
      r.range(-0.6, 1),
      r.pick([-1, 1]) * r.range(0.3, 1),
    ];
    s = chipped(s, n, small * r.range(0.12, 0.45));
  }
  return s;
}

interface Raised {
  readonly chips?: number;
  readonly taper?: number;
}

/** A long stone set on end. It narrows as it climbs, its top is broken at a slant, and its edges are spalled. */
export function pillar(
  size: Vec3,
  r: Stream,
  { chips = 9, taper = 0.12 }: Raised = {},
): Stone {
  const planes: Plane[] = [
    {
      n: unit([r.range(-0.42, 0.42), 1, r.range(-0.25, 0.25)]),
      d: size[1] * 0.93,
    },
    { n: [0, -1, 0], d: size[1] },
  ];
  const turn = r.range(-0.2, 0.2);
  const sides = r.pick([4, 5, 5, 6]);
  for (let i = 0; i < sides; i++) {
    const a = turn + ((i + r.range(-0.2, 0.2)) / sides) * TAU;
    const n = outAt(a, taper * r.range(0.1, 1));
    const wide = Math.hypot(size[0] * n[0], size[2] * n[2]);
    planes.push({ n, d: wide * r.range(0.85, 1) });
  }
  const small = Math.min(size[0], size[2]);
  let s: Stone = {
    planes,
    bed: unit([r.range(-0.2, 0.2), 1, r.range(-0.2, 0.2)]),
    wear: small * 0.09,
    round: 0.12,
    key: r.range(0, 90),
  };
  const spall = (
    [low, high]: readonly [number, number],
    [least, most]: readonly [number, number],
  ): void => {
    const a = r.range(0, TAU);
    const n: Vec3 = [Math.sin(a), r.range(low, high), Math.cos(a)];
    s = chipped(s, n, small * r.range(least, most));
  };
  // Two or three great pieces are gone, so no two stand alike. Then long flakes gone from the edges, and a broken shoulder or two at the top.
  for (let i = 0; i < 3; i++) {
    spall(i > 0 ? [-0.1, 0.3] : [0.5, 0.9], [0.25, 0.6]);
  }
  for (let i = 0; i < chips; i++) {
    if (i % 3 === 0) spall([0.5, 1.4], [0.12, 0.38]);
    else spall([-0.1, 0.22], [0.08, 0.26]);
  }
  return s;
}
