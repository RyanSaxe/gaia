// Small worked and unworked stones, gathered into one solid for each ramp.

import { type Paint, R, Surface, normalized } from "@gaia/forms";
import { type Vec3, along, cross, dot, lerp, noise, sub } from "@gaia/numbers";
import type { Draw } from "../relief/stones.ts";
import type { Row } from "./covers.ts";

/** A turn round, as these stones reckon it. */
const ROUND = 6.28319;

/** Points round the rim of a stone, from its middle. */
type Outline = readonly (readonly [number, number])[];

const outline = (
  n: number,
  at: (i: number) => readonly [number, number],
): Outline => Array.from({ length: n }, (_, i) => at(i));

/** A flat stone as it came out of the field: five to seven worn corners round an oval. */
export function slabLine(draw: Draw, a: number, b: number, n = 26): Outline {
  const k = 5 + Math.floor(draw() * 3);
  const turn = draw() * 6.28;
  const corners = outline(k, (i) => {
    const t = turn + ((i + 0.55 * (draw() - 0.5)) / k) * ROUND;
    const m = 0.86 + 0.34 * draw();
    return [Math.cos(t) * a * m, Math.sin(t) * b * m];
  });
  const corner = (i: number): readonly [number, number] =>
    corners[((i % k) + k) % k] as readonly [number, number];
  // Averaging along the rim rounds the corners off.
  return outline(n, (i) => {
    let x = 0;
    let z = 0;
    for (let j = -2; j <= 2; j++) {
      const u = (i / n) * k + j * 0.1;
      const from = Math.floor(u);
      const p = corner(from);
      const q = corner(from + 1);
      x += lerp(p[0], q[0], u - from) / 5;
      z += lerp(p[1], q[1], u - from) / 5;
    }
    return [x * 1.08, z * 1.08];
  });
}

/** How a rounded stone is shaped. */
interface Rounded {
  /** 2 is an oval, 5 is nearly a block. */
  readonly power: number;
  readonly wobble: number;
  /** How many points its rim has. */
  readonly n: number;
}

/** Points round a rounded shape. */
export function roundLine(
  draw: Draw,
  a: number,
  b: number,
  { power, wobble, n }: Rounded,
): Outline {
  const p = draw() * 9;
  const q = draw() * 9;
  return outline(n, (i) => {
    const t = (i / n) * ROUND;
    const c = Math.cos(t);
    const s = Math.sin(t);
    const uneven =
      Math.sin(t * 2 + p) * 0.6 +
      Math.sin(t * 3 + q) * 0.5 +
      0.35 * Math.sin(t * 5 + p * 2);
    const k =
      (Math.abs(c) ** power + Math.abs(s) ** power) ** (-1 / power) *
      (1 + wobble * uneven);
    return [c * k * a, s * k * b];
  });
}

/** A broken field stone: an oval that has lost some pieces, so it has a few long sides and clear corners. */
export function boulderLine(
  draw: Draw,
  a: number,
  b: number,
  n: number,
): Outline {
  const cuts = Array.from({ length: 5 }, (_, i) => ({
    t: ((i + 0.7 * draw()) / 5) * ROUND,
    d: 0.72 + 0.26 * draw(),
  }));
  return outline(n, (i) => {
    const t = (i / n) * ROUND;
    const left = cuts.map((c) => {
      const q = Math.cos(t - c.t);
      return q > 0.05 ? c.d / q : 9;
    });
    const k = Math.min(1.08, ...left);
    return [Math.cos(t) * a * k, Math.sin(t) * b * k];
  });
}

/** Where a stone lies: its middle, the direction of its first side, and its up. */
export interface Bed {
  readonly at: Vec3;
  readonly along: Vec3;
  readonly up: Vec3;
}

/** How a flat stone is worked. All but `seed` and `rings` are in meters. */
export interface Work {
  /** How far its edge is rounded. */
  readonly lip?: number;
  /** How deep it goes. */
  readonly thick?: number;
  /** How far its top is domed. */
  readonly crown?: number;
  readonly bump?: number;
  readonly seed?: number;
  /** How finely its edge is worked. With 3 it is laid tight in a road and shows no side. */
  readonly rings?: 3 | 4 | 5;
}

/** From the middle out and over the rounded edge, each ring as [inset, height, tone]. A negative inset is a share of the radius. */
type Rings = readonly (readonly [inset: number, y: number, tone: number])[];

function ringsOf(
  rings: number,
  lip: number,
  thick: number,
  crown: number,
): Rings {
  if (rings >= 5) {
    return [
      [-0.5, crown * 0.8, 0],
      [lip * 2.4, 0, 0.012],
      [lip * 0.8, -lip * 0.2, 0.035],
      [lip * 0.1, -lip * 0.85, -0.03],
      [0, -lip * 2.4, -0.13],
      [0, -thick, -0.26],
    ];
  }
  const face: Rings = [
    [-0.55, crown * 0.7, 0],
    [lip, -lip * 0.25, 0.01],
    [0, -lip * 1.6, -0.1],
  ];
  return rings === 3 ? face : [...face, [0, -thick, -0.24]];
}

/** How far a ring of a stone lies out, against its rim. */
const outAt = (inset: number, rim: number): number =>
  inset < 0 ? -inset : Math.max(0.2, 1 - inset / rim);

/** The stones of one ramp while they are laid. */
interface Pile {
  readonly points: Vec3[];
  readonly tone: number[];
  readonly index: number[];
}

/** A bed as three directions that stand square on each other. */
interface Square {
  readonly at: Vec3;
  readonly x: Vec3;
  readonly up: Vec3;
  readonly z: Vec3;
}

function squareOf(bed: Bed): Square {
  const up = normalized(bed.up);
  const x = normalized(along(bed.along, up, -dot(up, bed.along)));
  return { at: bed.at, x, up, z: cross(x, up) };
}

const placeOn = (
  { at, x, up, z }: Square,
  u: number,
  y: number,
  w: number,
): Vec3 => [
  at[0] + x[0] * u + up[0] * y + z[0] * w,
  at[1] + x[1] * u + up[1] * y + z[1] * w,
  at[2] + x[2] * u + up[2] * y + z[2] * w,
];

/** Joins a middle and the rings of `n` points about it, which begin at `first`. */
function stitch(
  index: number[],
  first: number,
  n: number,
  rings: number,
): void {
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    index.push(first, first + 1 + j, first + 1 + i);
    for (let k = 0; k < rings - 1; k++) {
      const a = first + 1 + k * n;
      index.push(a + i, a + j, a + n + i, a + j, a + n + j, a + n + i);
    }
  }
}

/** A dome over an outline, cut by a few broad planes. */
class Dome {
  readonly #planes: readonly {
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly d: number;
  }[];
  readonly #rise: number;

  constructor(rise: number, seed: number) {
    this.#rise = rise;
    const tip = seed * 2.3;
    // One broad top, tipped a little, and three flanks.
    this.#planes = [
      { x: 0.32 * Math.cos(tip), y: 1, z: 0.32 * Math.sin(tip), d: 0.66 },
      ...Array.from({ length: 3 }, (_, i) => {
        const a = tip + 1 + i * 2.09 + 0.7 * noise(i * 3.1 + seed, seed);
        return {
          x: Math.cos(a),
          y: 0.5 + 0.5 * noise(i * 5.3 + seed, 4),
          z: Math.sin(a),
          d: 0.8 + 0.14 * noise(i * 7.7, seed),
        };
      }),
    ];
  }

  /** The place over a point of the outline at a share `k` of the way out. A point is pulled down to whichever plane it stands above, nearly all the way. */
  point(u: number, w: number, k: number): Vec3 {
    const long = Math.hypot(u, w) || 1;
    const x = (u / long) * k;
    const z = (w / long) * k;
    const y = k > 1 ? -0.4 : Math.sqrt(Math.max(0, 1 - k ** 2.4));
    let cut = 1;
    for (const p of this.#planes) {
      const h = x * p.x + Math.max(0, y) * p.y + z * p.z;
      const most = Math.hypot(p.x, p.y, p.z) * p.d;
      if (h > most) cut = Math.min(cut, most / h);
    }
    const pull = lerp(1, cut, 0.9);
    const wide = k > 0.98 ? 1 : pull;
    return [u * k * wide, y * (y > 0 ? pull : 1) * this.#rise, w * k * wide];
  }
}

/** Where a point lies on a stone and which way it faces there, for a turn round it and a distance from its crown, 0 to 1. */
export type OnDome = (
  turn: number,
  out: number,
) => { readonly p: Vec3; readonly n: Vec3 };

export class Masonry {
  readonly #piles = new Map<Row, Pile>();

  #pile(row: Row): Pile {
    const had = this.#piles.get(row);
    if (had !== undefined) return had;
    const pile: Pile = { points: [], tone: [], index: [] };
    this.#piles.set(row, pile);
    return pile;
  }

  /** Lays one stone with its top at the bed. */
  lay(
    line: Outline,
    bed: Bed,
    row: Row,
    tone: number,
    {
      lip = 0.018,
      thick = 0.14,
      crown = 0,
      bump = 0.006,
      seed = 0,
      rings = 5,
    }: Work,
  ): void {
    const pile = this.#pile(row);
    const square = squareOf(bed);
    const first = pile.points.length;
    pile.points.push(placeOn(square, 0, crown, 0));
    pile.tone.push(tone);
    const shape = ringsOf(rings, lip, thick, crown);
    for (const [inset, y, t] of shape) {
      for (const [u, w] of line) {
        const k = outAt(inset, Math.hypot(u, w));
        const uneven = noise(u * k * 7 + seed, w * k * 7) - 0.5;
        const high = y + (y > -lip ? bump * 2 * uneven : 0);
        pile.points.push(placeOn(square, u * k, high, w * k));
        pile.tone.push(tone + t);
      }
    }
    stitch(pile.index, first, line.length, shape.length);
  }

  /** Lays one weathered stone, half buried. */
  dome(
    line: Outline,
    bed: Bed,
    row: Row,
    tone: number,
    {
      rise,
      seed,
      rings,
    }: {
      readonly rise: number;
      readonly seed: number;
      readonly rings: number;
    },
  ): OnDome {
    const pile = this.#pile(row);
    const square = squareOf(bed);
    const dome = new Dome(rise, seed);
    const first = pile.points.length;
    const n = line.length;
    const put = (u: number, w: number, k: number): void => {
      const q = dome.point(u, w, k);
      pile.points.push(placeOn(square, ...q));
      pile.tone.push(tone + 0.05 * (q[1] / rise - 0.6));
    };
    put(1e-4, 1e-4, 0);
    for (let k = 1; k <= rings + 1; k++) {
      const out = k > rings ? 1.04 : (k / rings) ** 0.8;
      for (const [u, w] of line) put(u, w, out);
    }
    stitch(pile.index, first, n, rings + 1);
    const { x, z, up } = square;
    const at = (turn: number, k: number): Vec3 => {
      const c = Math.cos(turn) * x[0] + Math.sin(turn) * x[2];
      const s = Math.cos(turn) * z[0] + Math.sin(turn) * z[2];
      const i = ((Math.round((Math.atan2(s, c) / ROUND) * n) % n) + n) % n;
      const [u, w] = line[i] as Outline[number];
      const q = Math.hypot(u, w);
      const long = Math.hypot(c, s) || 1;
      const out = Math.min(0.99, k);
      return placeOn(
        square,
        ...dome.point((c / long) * q, (s / long) * q, out),
      );
    };
    return (turn, out) => {
      const p = at(turn, out);
      const e = sub(at(turn + 0.25, out), p);
      const f = sub(at(turn, Math.max(0.02, out - 0.12)), p);
      const v = cross(e, f);
      if (dot(v, v) <= 1e-12) return { p, n: up };
      const way = normalized(v);
      return { p, n: v[1] < 0 ? [-way[0], -way[1], -way[2]] : way };
    };
  }

  /** Hands all stones to a paint. */
  done({ built }: Paint): void {
    for (const [row, { points, tone, index }] of this.#piles) {
      built.add(Surface.of(points, index, tone), R[row]);
    }
  }
}
