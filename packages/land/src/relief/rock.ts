// Turns a plain steep surface into rock: one mass, with no gaps, that sinks back into
// the turf wherever the land grows easier. Three sizes of stone break it, and its beds
// run on from block to block.

import { R } from "@gaia/forms";
import {
  type Vec3,
  add,
  clamp,
  dot,
  drawsFrom,
  fbm,
  lerp,
  noise,
  smooth,
} from "@gaia/numbers";
import { type Cell, type Place, chanceAt, pieceAt, tipped } from "./broken.ts";
import { dress, skirt, threeOf } from "./dress.ts";
import { type Fine, SUNWARD, type Site } from "./stones.ts";

export interface StoneKind {
  /** How light it is. */
  readonly tone: number;
  /** How thick its layers are, in meters. */
  readonly bed: number;
  /** The size of its blocks, against the common ones. */
  readonly size: number;
  /** How far blocks stand out. */
  readonly sharp: number;
  /** How much of it is grown over. */
  readonly green: number;
  /** Whether water runs over it. */
  readonly isWet?: boolean;
}

/** What lies at a point of a steep surface. */
export interface Face {
  readonly x: number;
  readonly z: number;
  /** The foot and the lip of the wall there. */
  readonly lo: number;
  readonly hi: number;
  readonly kind: StoneKind;
  /** The level way it faces. */
  readonly ox: number;
  readonly oz: number;
  /** How much of it is rock, 0 to 1. */
  readonly rock: number;
  /** How far turf has come over it from a gully, 0 to 1. */
  readonly turf: number;
  /** Whether it is a crag in a hillside, which leans with the hill. */
  readonly isCrag: boolean;
  /** How far it stands out, where the surface is only a rough face. */
  readonly out?: number;
  /** How close this face lies to settled structures, 0 to 1, attenuating outward rock extrusion. */
  readonly calm?: number;
}

/** A point of the surface: along it, up and across. */
export type Corner = readonly [u: number, y: number, v: number];
/** A triangle of it. One that is a neighbor's only shapes the border. */
export type Triangle = readonly [
  isOwn: boolean,
  a: Corner,
  b: Corner,
  c: Corner,
];

export interface Steep {
  readonly faceAt: (u: number, y: number, v: number) => Face;
  readonly triangles: readonly Triangle[];
  /** Meters to one unit along and across. */
  readonly scale: number;
  /** Whether no two points lie over each other. */
  readonly isLand: boolean;
  /** The longest side that a triangle may keep. */
  readonly long: number;
  readonly seed: number;
}

/** Everything about the rock at a place but the ledge it is on. */
interface Spot extends Face {
  readonly u: number;
  readonly y: number;
  readonly v: number;
  /** Its place in whole numbers, by which a shared one is found again. */
  readonly at: readonly [u: number, v: number, y: number];
  /** The same along the slanted grain of the rock. */
  readonly dip: number;
  readonly wx: number;
  readonly wz: number;
  /** The great mass it lies in: its chance, how far it stands out, how far the next is and how open the joint. */
  readonly mass: number;
  readonly massOut: number;
  readonly massGap: number;
  readonly joint: number;
  /** The ledge it lies on. */
  readonly cell: Cell;
  readonly ledge: number;
  readonly ledgeGap: number;
  /** The points made of it so far, one for each ledge that meets here. */
  readonly points: {
    readonly mass: number;
    readonly ledge: number;
    readonly riser: number;
    readonly id: number;
  }[];
}

/** What the painters need to know of a point of the rock. */
export interface Point {
  readonly kind: StoneKind;
  /** How far it is rock that stands out, and not under the turf, 0 to 1. */
  readonly stand: number;
  readonly turf: number;
  /** Meters over the foot, and under the lip. */
  readonly up: number;
  readonly down: number;
  readonly strata: number;
  readonly mass: number;
  readonly ledge: number;
  /** Above 0 on the step from one ledge to the next. */
  readonly riser: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** The level way it faces. */
  readonly ox: number;
  readonly oz: number;
}

/** The open edge of a ledge, as the points of both ledges at its two ends. */
export type LedgeEdge = readonly [number, number, number, number];

/** Finished rock. */
export interface Rock {
  readonly positions: readonly number[];
  readonly normals: Float32Array;
  readonly index: readonly number[];
  readonly tone: readonly number[];
  readonly ao: readonly number[];
  readonly points: readonly Point[];
  readonly edges: readonly LedgeEdge[];
  /** For every point how much of it is turf, moss, and leaves that hang from the lip. */
  readonly turf: Float32Array;
  readonly moss: Float32Array;
  readonly hang: Float32Array;
}

/** What the breakings of great masses, of frost and of ledges are called. */
const MASSES = 11;
const FROST = 71;
const LEDGES = 23;

/** Whether one spot comes after another, so two triangles cut the side they share alike. */
const isAfter = (a: Spot, b: Spot): boolean => a.at.join(",") > b.at.join(",");

/** Breaks a surface into rock, point by point. */
class Breaking {
  readonly positions: number[] = [];
  readonly tone: number[] = [];
  readonly ao: number[] = [];
  readonly points: Point[] = [];
  readonly edges: LedgeEdge[] = [];
  /** The triangles that show, and those with the neighbors' among them. */
  readonly index: number[] = [];
  readonly all: number[] = [];
  readonly #steep: Steep;
  readonly #fine: Fine;
  readonly #spots = new Map<number, Spot[]>();
  /** Seen from afar ledges are broader. */
  readonly #broad: number;

  constructor(steep: Steep, fine: Fine) {
    this.#steep = steep;
    this.#fine = fine;
    this.#broad = fine > 1 ? 1.7 : 1;
    for (const triangle of steep.triangles) this.#lay(...triangle);
  }

  /** Ledges run along the grain, broad and whole in one mass and thin and many in the next. */
  #breadth(mass: number): number {
    return (
      this.#broad *
      (mass < 0.12
        ? 0.9 + 5 * mass
        : lerp(1.6, 8, ((mass - 0.12) / 0.88) ** 1.5))
    );
  }

  #bedded(
    { wx, dip, wz }: Pick<Spot, "wx" | "dip" | "wz">,
    { mass, kind }: Pick<Spot, "mass" | "kind">,
  ): Place {
    const c = this.#breadth(mass) * kind.size;
    return [
      (wx + 3 * mass) / c,
      (dip + 2 * mass) / (c * lerp(0.8, 0.48, mass) * kind.bed),
      (wz + 3) / c,
    ];
  }

  #spotAt([u, y, v]: Corner): Spot {
    const { isLand, faceAt } = this.#steep;
    const at = [
      Math.round(u * 4096),
      Math.round(v * 4096),
      isLand ? 0 : Math.round(y * 512),
    ] as const;
    const column = at[0] * 2 ** 22 + at[1];
    let over = this.#spots.get(column);
    if (over === undefined) this.#spots.set(column, (over = []));
    const had = over.find((s) => s.at[2] === at[2]);
    if (had !== undefined) return had;
    const face = faceAt(u, y, v);
    const spot = { ...face, ...this.#grainAt(face, y), u, y, v, at };
    const { cell, own, gap } = pieceAt(this.#bedded(spot, spot), LEDGES);
    const whole = { ...spot, cell, ledge: own, ledgeGap: gap, points: [] };
    over.push(whole);
    return whole;
  }

  /** Everything is laid along one slanted grain, and wanders a little, so no edge is straight. */
  #grainAt(
    { x, z, kind: { size }, hi, lo }: Face,
    y: number,
  ): Pick<
    Spot,
    "dip" | "wx" | "wz" | "mass" | "massOut" | "massGap" | "joint"
  > {
    const wander =
      0.5 * (noise(x / 2.3 + 5, z / 2.3 + y / 2.9) - 0.5) +
      0.2 * (noise(x / 0.8 + y / 0.9, z / 0.8) - 0.5);
    const wx = x + 0.9 * (noise(y / 1.9 + 5, z / 2.4) - 0.5);
    const wz = z + 0.9 * (noise(y / 1.9 + 9, x / 2.4) - 0.5);
    const great = pieceAt(
      [
        (wx + 0.3 * y) / (5.4 * size),
        (y + wander) / (7.4 * size),
        (wz - 0.2 * y) / (5.4 * size),
      ],
      MASSES,
    );
    let { out, gap } = great;
    let mass = 0.12 + 0.88 * great.own ** 0.8;
    // Under the lip of a high wall frost has broken it small, down to a wandering line.
    const deep =
      (1.1 + 2.4 * noise(x / 4.1 + 21, z / 4.1)) * smooth(5, 8.5, hi - lo);
    const below = hi - y - deep;
    if (below < 0 && this.#fine < 3) {
      const small = pieceAt(
        [wx / 2.2 + 40, (y + wander) / 1.5, wz / 2.2],
        FROST,
      );
      mass = 0.11 * small.own;
      out = 0.45 * small.out;
      gap = small.gap;
    }
    gap = Math.min(gap, Math.abs(below) / 4);
    return {
      dip: y + 0.34 * x + 0.24 * z + wander,
      wx,
      wz,
      mass,
      massOut: out,
      massGap: gap,
      joint: smooth(0, 0.12, gap),
    };
  }

  /** A point of the rock at a spot, on the ledge that the spot `on` lies on. At a joint one spot gives a point to each of its ledges, and the step between them is a face of its own. */
  #point(e: Spot, on: Spot, riser = 0): number {
    const { mass, ledge } = on;
    const had = e.points.find(
      (p) => p.mass === mass && p.ledge === ledge && p.riser === riser,
    );
    if (had !== undefined) return had.id;
    const { x, y, z, lo, hi, kind, ox, oz, turf } = e;
    const tall = smooth(3.5, 7, hi - lo) * (1 - 0.85 * turf);
    const high = clamp((y - lo) / Math.max(1, hi - lo));
    const lies = tipped(
      this.#bedded(e, on),
      LEDGES,
      on.cell,
      lerp(0.42, 0.05, smooth(0.35, 0.65, noise(mass * 91, 7))),
    );
    // Rock leaves the land along a ragged line, where whole pieces stand out or stay under the turf.
    const stand = smooth(
      0.12,
      0.45,
      e.rock + 0.34 * (ledge - 0.5) + 0.2 * (mass - 0.5),
    );
    // At its foot it runs down into the ground before it, and everywhere else back under the turf.
    const low = smooth(0.4, 0.15, high);
    const push = this.#pushed(e, mass, lies.out, tall, high, stand, low);
    const id = this.points.length;
    this.positions.push(
      x + ox * push,
      y - lerp(0.55, 1.2, low) * (1 - stand),
      z + oz * push,
    );
    const strata =
      chanceAt(Math.floor(e.dip / (kind.bed * 0.9)), 3, 1, 2) - 0.5;
    this.#shade(e.joint, mass, ledge, strata, lies.up, tall, riser);
    this.points.push({
      kind,
      stand,
      turf,
      up: y - lo,
      down: hi - y,
      strata,
      mass,
      ledge,
      riser,
      x,
      y,
      z,
      ox,
      oz,
    });
    e.points.push({ mass, ledge, riser, id });
    return id;
  }

  /** How far a point stands out from the land. */
  #pushed(
    e: Spot,
    mass: number,
    ledgeOut: number,
    tall: number,
    high: number,
    stand: number,
    low: number,
  ): number {
    const { x, y, z, kind } = e;
    // Flakes have come away here and there.
    const flaked =
      this.#fine < 2
        ? smooth(0.45, 0.65, noise(x / 2.4 + 60, z / 2.4 + y / 1.7)) *
          (noise(x / 0.45 + 3, z / 0.45 + e.dip / 0.2) - 0.5)
        : 0;
    // The land can only lean, so the head of the wall is brought forward until it stands. A crag in a hillside leans with the hill.
    const out =
      kind.sharp *
        (1 - 0.6 * e.turf) *
        (2.4 * tall * e.massOut +
          0.62 *
            kind.size *
            Math.sqrt(Math.min(3, this.#breadth(mass)) / 2) *
            ledgeOut +
          0.1 * flaked) +
      (e.isCrag ? 0.5 : 1.7) * tall * smooth(0.1, 0.95, high) -
      0.75 * tall * (1 - e.joint);
    // Attenuate outward cliff extrusion near settled structures so rock ledges never swallow adjacent buildings or yards.
    const settle = 1 - 0.85 * smooth(0.1, 0.55, e.calm ?? 0);
    if (e.out !== undefined) {
      const most = kind.isWet === true ? 0.12 : 0.4;
      return (e.out + Math.max(-0.3, Math.min(most, out))) * settle * stand;
    }
    // The earth of a far square is coarser and comes out farther, so the rock stands farther before it.
    const before = [0, 0.2, 0.4, 0.8][this.#fine] as number;
    return lerp(
      lerp(-0.5, 0.3, low),
      (0.5 + before + Math.max(-0.38, out)) * settle,
      stand,
    );
  }

  /** The value and the openness of a point. A piece is one value, paler toward the edge that hangs out and deep where the next one overhangs it. */
  #shade(
    joint: number,
    mass: number,
    ledge: number,
    strata: number,
    up: number,
    tall: number,
    riser: number,
  ): void {
    const isFar = this.#fine > 1;
    this.tone.push(
      0.1 * (mass - 0.5) +
        (isFar ? 0.09 : 0.18) * (ledge - 0.5) +
        0.05 * strata +
        0.035 * smooth(0.1, -0.35, up) -
        0.05 * smooth(0.2, 0.5, up) -
        (isFar ? 0.03 : 0.09) * (1 - joint) * tall +
        0.03 * (riser > 0 ? 1 : 0),
    );
    const open = 0.45 + 0.55 * joint;
    this.ao.push(
      isFar
        ? 0.85 + 0.15 * joint
        : 0.5 +
            0.5 *
              Math.min(open, smooth(0.75, 0.2, up)) *
              (riser > 0 ? 0.85 : 1),
    );
  }

  /** Halves a triangle across its longest side until every side is short enough. Neighbors halve a shared side alike, so there is never a gap, however steep the wall. */
  #lay(isOwn: boolean, a: Corner, b: Corner, c: Corner): void {
    const { scale, long } = this.#steep;
    const apart = (p: Corner, q: Corner): number =>
      ((p[0] - q[0]) * scale) ** 2 +
      (p[1] - q[1]) ** 2 +
      ((p[2] - q[2]) * scale) ** 2;
    const half = (p: Corner, q: Corner): Corner => [
      (p[0] + q[0]) / 2,
      (p[1] + q[1]) / 2,
      (p[2] + q[2]) / 2,
    ];
    const ab = apart(a, b);
    const bc = apart(b, c);
    const ca = apart(c, a);
    const most = Math.max(ab, bc, ca);
    if (most <= long * long) {
      this.#split(isOwn, this.#spotAt(a), this.#spotAt(b), this.#spotAt(c));
    } else if (most === ab) {
      const m = half(a, b);
      this.#lay(isOwn, a, m, c);
      this.#lay(isOwn, m, b, c);
    } else if (most === bc) {
      const m = half(b, c);
      this.#lay(isOwn, a, b, m);
      this.#lay(isOwn, a, m, c);
    } else {
      const m = half(c, a);
      this.#lay(isOwn, a, b, m);
      this.#lay(isOwn, m, b, c);
    }
  }

  #put(isOwn: boolean, a: number, b: number, c: number): void {
    const stand = (k: number): number => (this.points[k] as Point).stand;
    if (Math.max(stand(a), stand(b), stand(c)) < 0.02) return;
    this.all.push(a, b, c);
    if (isOwn) this.index.push(a, b, c);
  }

  #isSame(p: Spot, q: Spot): boolean {
    return this.#fine > 2 || (p.mass === q.mass && p.ledge === q.ledge);
  }

  /** The place where a joint crosses the side between two spots. */
  #cut(a: Spot, b: Spot): Spot {
    const [p, q] = isAfter(a, b) ? [b, a] : [a, b];
    const gap = p.mass === q.mass ? "ledgeGap" : "massGap";
    const s = clamp(p[gap] / (p[gap] + q[gap] + 1e-6), 0.04, 0.96);
    return this.#spotAt([
      lerp(p.u, q.u, s),
      lerp(p.y, q.y, s),
      lerp(p.v, q.v, s),
    ]);
  }

  /** The step from one ledge to the next, between two spots on their joint. It is seen from the side that stands out less. */
  #step(isOwn: boolean, m: Spot, o: Spot, p: Spot, q: Spot): void {
    if (isOwn && this.#fine < 2) {
      this.edges.push([
        this.#point(m, p),
        this.#point(o, p),
        this.#point(m, q),
        this.#point(o, q),
      ]);
    }
    const a = this.#point(m, p, 1);
    const b = this.#point(o, p, 1);
    const c = this.#point(m, q, 2);
    const d = this.#point(o, q, 2);
    this.#put(isOwn, a, c, b);
    this.#put(isOwn, b, c, d);
  }

  /** Lays a small triangle. One that a joint runs through is cut along it, so the edge of a ledge is a clean line and not the teeth of the mesh. */
  #split(isOwn: boolean, a: Spot, b: Spot, c: Spot): void {
    const face = (on: Spot, ...of: readonly [Spot, Spot, Spot]): void => {
      const [d, e, f] = of.map((s) => this.#point(s, on)) as [
        number,
        number,
        number,
      ];
      this.#put(isOwn, d, e, f);
    };
    const [ab, bc, ca] = [
      this.#isSame(a, b),
      this.#isSame(b, c),
      this.#isSame(c, a),
    ];
    if (ab && bc) {
      if (this.#fine > 2) {
        this.#put(
          isOwn,
          this.#point(a, a),
          this.#point(b, b),
          this.#point(c, c),
        );
      } else face(a, a, b, c);
      return;
    }
    const lone = (p: Spot, q: Spot, o: Spot): void => {
      const m = this.#cut(p, q);
      const l = this.#cut(p, o);
      face(p, p, m, l);
      face(q, m, q, l);
      face(q, q, o, l);
      this.#step(isOwn, m, l, p, q);
    };
    if (bc) lone(a, b, c);
    else if (ca) lone(b, c, a);
    else if (ab) lone(c, a, b);
    else this.#partThree(isOwn, a, b, c);
  }

  /** Three ledges meet in one triangle. */
  #partThree(isOwn: boolean, a: Spot, b: Spot, c: Spot): void {
    const middle = this.#spotAt([
      (a.u + b.u + c.u) / 3,
      (a.y + b.y + c.y) / 3,
      (a.v + b.v + c.v) / 3,
    ]);
    const ab = this.#cut(a, b);
    const bc = this.#cut(b, c);
    const ca = this.#cut(c, a);
    for (const [k, m, l] of [
      [a, ab, ca],
      [b, bc, ab],
      [c, ca, bc],
    ] as const) {
      const own = this.#point(k, k);
      const side = this.#point(m, k);
      const center = this.#point(middle, k);
      this.#put(isOwn, own, side, center);
      this.#put(isOwn, own, center, this.#point(l, k));
    }
    this.#step(isOwn, ab, middle, a, b);
    this.#step(isOwn, bc, middle, b, c);
    this.#step(isOwn, ca, middle, c, a);
  }
}

const AXES = [0, 1, 2] as const;

/** The sum of the normals of the triangles round each point. Those past the border count as well, so two squares meet without a seam. */
function normalSums({ positions, all }: Breaking): Float32Array {
  const out = new Float32Array(positions.length);
  const at = (k: number): number => positions[k] as number;
  for (let t = 0; t < all.length; t += 3) {
    const [a, b, c] = AXES.map((k) => (all[t + k] as number) * 3) as [
      number,
      number,
      number,
    ];
    const ux = at(b) - at(a);
    const uy = at(b + 1) - at(a + 1);
    const uz = at(b + 2) - at(a + 2);
    const vx = at(c) - at(a);
    const vy = at(c + 1) - at(a + 1);
    const vz = at(c + 2) - at(a + 2);
    const n: Vec3 = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    for (const k of [a, b, c]) {
      for (const q of AXES) out[k + q] = (out[k + q] as number) + n[q];
    }
  }
  return out;
}

/** The way each ledge faces as a whole. */
function ledgeWays(
  points: readonly Point[],
  sums: Float32Array,
): ReadonlyMap<number, Vec3> {
  const ways = new Map<number, Vec3>();
  for (const [k, { riser, ledge }] of points.entries()) {
    if (riser > 0) continue;
    const sum = ways.get(ledge) ?? [0, 0, 0];
    ways.set(ledge, add(sum, threeOf(sums, k)));
  }
  for (const [ledge, way] of ways) {
    const l = Math.hypot(...way) || 1;
    ways.set(ledge, [way[0] / l, way[1] / l, way[2] / l]);
  }
  return ways;
}

/** The way each point of the rock faces. Every piece of stone is one plane as a painter sees it, so its points lean toward the way the whole piece faces. */
function facingOf(breaking: Breaking): Float32Array {
  const { points } = breaking;
  const out = normalSums(breaking);
  const ways = ledgeWays(points, out);
  for (const [k, { riser, ledge }] of points.entries()) {
    if (riser > 0) continue;
    const n = threeOf(out, k);
    const l = Math.hypot(...n) || 1;
    const way = ways.get(ledge) as Vec3;
    const flat = 0.95 * smooth(0.75, 0.4, Math.abs(n[1] / l - way[1]));
    for (const q of AXES) out[k * 3 + q] = (n[q] / l) * 0.6 + way[q] * flat;
  }
  return out;
}

/** What grows on a point, and what color it takes. */
interface Grown {
  readonly lawn: number;
  readonly moss: number;
  readonly hang: number;
  /** How much of it is ocher and not gray. */
  readonly warm: number;
}

function grownOn(e: Point, ny: number, sunny: number): Grown {
  const { kind, x, y, z, up, down, turf } = e;
  const high = smooth(1.1, 0.1, down);
  const grown = smooth(
    0.62 - 0.3 * kind.green,
    0.9 - 0.3 * kind.green,
    fbm(x / 3.1 + 5, z / 3.1 + y / 2.3, 2) + 0.35 * high,
  );
  // Turf comes over the lip in tongues, long in some places and hardly there in others.
  const tongue =
    (0.4 +
      2.6 *
        kind.green *
        smooth(0.42, 0.78, noise(x / 1.7 + 3, z / 1.7)) *
        (0.5 + 0.8 * noise(x / 0.5, z / 0.5))) *
    smooth(0.2, 0.7, down + up);
  const isWet = kind.isWet === true;
  const beside = turf + 0.3 * (noise(x / 0.8 + 3, z / 0.8 + y / 0.9) - 0.5);
  const lawn = isWet
    ? 0
    : Math.max(
        smooth(0.62, 0.84, ny) * Math.max(grown, high),
        smooth(tongue + 0.25, tongue - 0.1, down),
        smooth(0.1, 0.45, ny) * smooth(0.4, 0.75, beside),
      );
  const damp =
    fbm(x / 2.1 + 40, z / 2.1 + y / 3.5, 2) +
    0.16 * smooth(0.3, 0.7, ny) +
    0.14 * smooth(1.2, 0, up) -
    0.1 * smooth(0, 0.6, sunny);
  return {
    lawn,
    moss: (1 - lawn) * 0.8 * smooth(0.46, 0.66, damp),
    hang: isWet
      ? 0
      : e.stand * smooth(tongue * 1.25 + 0.35, tongue * 0.9, down),
    // Light thrown up from the grass and the scree warms what looks down.
    warm:
      (1 - lawn) *
      (0.08 +
        0.4 * smooth(0, 0.42, e.strata + 0.7 * (e.ledge - 0.5)) +
        0.5 * smooth(0.25, -0.3, ny)),
  };
}

/** Paints a steep surface as rock. Says whether any of it shows. */
export function rockOn(site: Site, steep: Steep): boolean {
  const { canvas, land, fine } = site;
  const breaking = new Breaking(steep, fine);
  const { positions, index, points, edges } = breaking;
  if (index.length === 0) return false;
  const normals = facingOf(breaking);
  const { tone, ao } = breaking;
  const share: number[] = [];
  const turf = new Float32Array(points.length);
  const moss = new Float32Array(points.length);
  const hang = new Float32Array(points.length);
  for (const [k, e] of points.entries()) {
    const at = k * 3;
    const l = Math.hypot(...normals.subarray(at, at + 3)) || 1;
    // The sums go on with these numbers as they are, before 32 bits round them.
    const n = [0, 1, 2].map((q) => (normals[at + q] as number) / l) as [
      number,
      number,
      number,
    ];
    normals.set(n, at);
    const sunny = dot(n, SUNWARD);
    const grown = grownOn(e, n[1], sunny);
    const { lawn, warm } = grown;
    share.push(1 - lawn, warm, 0.6 * grown.moss, lawn * 1.6);
    turf[k] = lawn;
    moss[k] = grown.moss;
    hang[k] = grown.hang;
    // Shade on rock is lifted toward the light the grass throws back, sunlit upper edges are pale, and the foot is a little deeper.
    const stone =
      (tone[k] as number) +
      e.kind.tone -
      0.05 +
      0.1 * (sunny - 0.3) +
      0.07 * smooth(0.3, 0.8, n[1]) +
      0.07 * smooth(1.3, 0.3, e.down) +
      0.12 * smooth(0.25, -0.25, sunny) -
      0.08 * smooth(1.3, 0, e.up);
    tone[k] = lerp(
      stone,
      land.tone(e.x, e.z) + 0.05 * (e.ledge - 0.5),
      smooth(0.3, 0.8, lawn),
    );
    ao[k] = lerp(ao[k] as number, 1, lawn);
  }
  canvas.paint.washes.push({
    mesh: { positions, normals, index },
    rows: [R.stone, R.clay, R.moss, R.lawn],
    share,
    patch: 1.5,
    rough: 0.06,
    tone,
    ao,
  });
  if (fine === 3) return true;
  const rock: Rock = {
    positions,
    normals,
    index,
    tone,
    ao,
    points,
    edges,
    turf,
    moss,
    hang,
  };
  dress({ ...site, fine }, drawsFrom(steep.seed ^ 77), rock);
  skirt({ ...site, fine }, drawsFrom(steep.seed ^ 5077), rock);
  return true;
}
