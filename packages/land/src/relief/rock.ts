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
import { type Cell, type Place, pieceAt } from "./broken.ts";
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

/** What the breakings of great masses and of ledges are called. */
const MASSES = 11;
const LEDGES = 23;

/** Breaks a surface into smooth continuous rock, point by point. */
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
    { x, z, kind: { size } }: Face,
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
    const { out, gap } = great;
    const mass = 0.12 + 0.88 * great.own ** 0.8;
    return {
      dip: y + 0.34 * x + 0.24 * z + wander,
      wx,
      wz,
      mass,
      massOut: out,
      massGap: gap,
      joint: smooth(0, 0.16, gap),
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
    const id = this.points.length;
    const bedY =
      y + 0.12 * x + 0.09 * z + 0.75 * (fbm(x / 8.5 + 3, z / 8.5 + 9, 2) - 0.5);
    const tierH = 1.95 * kind.bed;
    const tier = bedY / tierH;
    const tierIdx = Math.floor(tier);
    const f = tier - tierIdx;
    // C1-continuous rounded boulder-slab shelf profile: zero jump & zero slope at f=0 and f=1.
    const slab = smooth(0, 0.24, f) * smooth(0.98, 0.58, f);
    const block = smooth(
      0.22,
      0.78,
      fbm(x / 5.2 + tierIdx * 3.7 + 11, z / 5.2 - tierIdx * 2.3 + 5, 2),
    );
    const lobe = fbm(x / 4.2 + 11, z / 4.2 + y / 4.8, 2) - 0.5;
    const shelfOut = (slab * (0.6 + 0.8 * block) - 0.34) * 1.45;
    const continuousOut = shelfOut + 0.32 * lobe;
    // Rock leaves the land along a soft organic line, melting smoothly into the hillside turf.
    const stand = smooth(0.14, 0.54, e.rock + 0.16 * (mass - 0.5) + 0.1 * lobe);
    // At its foot it runs down into the ground before it, and everywhere else back under the turf.
    const low = smooth(0.4, 0.15, high);
    const push = this.#pushed(e, continuousOut, tall, high, stand, low);
    this.positions.push(
      x + ox * push,
      y - lerp(0.55, 1.2, low) * (1 - stand),
      z + oz * push,
    );
    const strata = slab * (0.65 + 0.35 * block) - 0.35;
    this.#shade(e.joint, mass, lobe, strata, tall);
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

  /** How far a point stands out from the land: buttressed boulder-slab shoulders seated cleanly into the earth. */
  #pushed(
    e: Spot,
    continuousOut: number,
    tall: number,
    high: number,
    stand: number,
    low: number,
  ): number {
    const { kind } = e;
    const shelfScale = Math.max(0.54, tall);
    // Taper outward extrusion back into the hilltop shoulder so outcrops never overhang like blocky plugs.
    const shoulder = smooth(0.98, 0.64, high);
    const belly = smooth(0.08, 0.42, high) * shoulder;
    const out =
      kind.sharp *
        (1 - 0.45 * e.turf) *
        (0.75 * tall * e.massOut * shoulder +
          0.72 *
            shelfScale *
            kind.size *
            continuousOut *
            (0.35 + 0.65 * shoulder)) +
      (e.isCrag ? 0.35 : 0.65) * tall * belly -
      0.2 * tall * (1 - e.joint);
    const ease = stand * stand;
    // Attenuate outward cliff extrusion near settled structures so rock ledges never swallow adjacent buildings or yards.
    const settle = 1 - 0.85 * smooth(0.1, 0.55, e.calm ?? 0);
    if (e.out !== undefined) {
      const most = kind.isWet === true ? 0.14 : 0.42;
      return (e.out + Math.max(-0.28, Math.min(most, out))) * settle * ease;
    }
    // The earth of a far square is coarser and comes out farther, so the rock stands farther before it.
    const before = [0, 0.2, 0.4, 0.8][this.#fine] as number;
    return lerp(
      lerp(-0.68, -0.18, low),
      (0.36 + before + Math.max(-0.36, out) * ease) * settle,
      stand,
    );
  }

  /** Value-close gouache rock tones: clean boulder-slab faces with crisp shaded bedding creases. */
  #shade(
    joint: number,
    mass: number,
    lobe: number,
    strata: number,
    tall: number,
  ): void {
    const isFar = this.#fine > 1;
    const crease = smooth(-0.1, -0.35, strata);
    this.tone.push(
      0.045 * (mass - 0.5) +
        0.035 * lobe +
        0.095 * strata -
        (isFar ? 0.015 : 0.04) * (1 - joint) * tall,
    );
    const open = (0.7 + 0.3 * joint) * (1 - 0.18 * crease);
    this.ao.push(isFar ? 0.9 + 0.1 * joint : 0.68 + 0.32 * open);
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

  /** Keep the rock mesh continuous and watertight across every cell boundary — zero hard step tears or jagged riser teeth. */
  #split(isOwn: boolean, a: Spot, b: Spot, c: Spot): void {
    this.#put(isOwn, this.#point(a, a), this.#point(b, b), this.#point(c, c));
  }
}

const AXES = [0, 1, 2] as const;

/** Spatial weld key (2 cm grid) so vertices duplicated across Voronoi ledges and risers share smooth blended normals. */
const spotKey = (positions: readonly number[], k: number): string =>
  `${Math.round((positions[k] as number) * 50)},${Math.round((positions[k + 1] as number) * 50)},${Math.round((positions[k + 2] as number) * 50)}`;

/** The sum of the normals of the triangles round each welded position. Those past the border count as well, so two squares meet without a seam. */
function normalSums({ positions, all }: Breaking): Float32Array {
  const count = positions.length / 3;
  const first = new Map<string, number>();
  const homes = new Int32Array(count);
  for (let i = 0; i < count; i++) {
    const key = spotKey(positions, i * 3);
    const home = first.get(key) ?? i;
    first.set(key, home);
    homes[i] = home;
  }
  const sums = new Float32Array(positions.length);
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
      const h = (homes[k / 3] as number) * 3;
      for (const q of AXES) sums[h + q] = (sums[h + q] as number) + n[q];
    }
  }
  const out = new Float32Array(positions.length);
  for (let i = 0; i < count; i++) {
    const h = (homes[i] as number) * 3;
    for (const q of AXES) out[i * 3 + q] = sums[h + q] as number;
  }
  return out;
}

/** The way each ledge faces as a whole. */
function ledgeWays(
  points: readonly Point[],
  sums: Float32Array,
): ReadonlyMap<number, Vec3> {
  const ways = new Map<number, Vec3>();
  for (const [k, { ledge }] of points.entries()) {
    const sum = ways.get(ledge) ?? [0, 0, 0];
    ways.set(ledge, add(sum, threeOf(sums, k)));
  }
  for (const [ledge, way] of ways) {
    const l = Math.hypot(...way) || 1;
    ways.set(ledge, [way[0] / l, way[1] / l, way[2] / l]);
  }
  return ways;
}

/** Smoothly blended painterly normals preserving C1 boulder-slab shelves so sunlit stone shoulders separate cleanly from cool shadowed cliff faces. */
function facingOf(breaking: Breaking): Float32Array {
  const { points } = breaking;
  const out = normalSums(breaking);
  const ways = ledgeWays(points, out);
  for (const [k, { ledge }] of points.entries()) {
    const n = threeOf(out, k);
    const l = Math.hypot(...n) || 1;
    const way = ways.get(ledge) as Vec3;
    for (const q of AXES) {
      const smoothN = n[q] / l;
      out[k * 3 + q] = smoothN * 0.92 + way[q] * 0.08;
    }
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
  const high = smooth(1.2, 0.1, down);
  const grown = smooth(
    0.58 - 0.3 * kind.green,
    0.88 - 0.3 * kind.green,
    fbm(x / 3.1 + 5, z / 3.1 + y / 2.3, 2) + 0.35 * high,
  );
  // Turf comes over the lip in tongues and feathers smoothly upward along the rock-earth seam.
  const tongue =
    (0.45 +
      2.6 *
        kind.green *
        smooth(0.42, 0.78, noise(x / 1.7 + 3, z / 1.7)) *
        (0.5 + 0.8 * noise(x / 0.5, z / 0.5))) *
    smooth(0.2, 0.7, down + up);
  const isWet = kind.isWet === true;
  const beside = turf + 0.3 * (noise(x / 0.8 + 3, z / 0.8 + y / 0.9) - 0.5);
  const collar =
    smooth(1.35, 0, up) *
    smooth(0.05, 0.52, ny) *
    (0.72 + 0.28 * noise(x / 1.4 + 11, z / 1.4));
  const rim = smooth(0.46, 0.08, e.stand) * 0.92;
  const lawn = isWet
    ? 0
    : Math.max(
        smooth(0.58, 0.82, ny) * Math.max(grown, high),
        smooth(tongue + 0.25, tongue - 0.1, down),
        smooth(0.1, 0.45, ny) * smooth(0.4, 0.75, beside),
        collar * 0.96,
        rim,
      );
  // Cohesive mossy top caps strictly on true sky-facing horizontal stone shelves and overhanging upper crest lips — zero mid-face blotches.
  const cap =
    smooth(0.52, 0.8, ny) *
    (0.68 + 0.32 * smooth(0.32, 0.68, fbm(x / 3.2 + 17, z / 3.2, 2)));
  const lipDrape =
    smooth(1.15, 0.1, down) *
    smooth(0.24, 0.58, ny) *
    (0.6 + 0.4 * smooth(0.35, 0.7, fbm(x / 2.6 + 7, z / 2.6, 2)));
  return {
    lawn,
    moss:
      (1 - lawn) * clamp(Math.max(cap * 0.96, lipDrape * 0.86) * kind.green),
    hang: isWet
      ? 0
      : e.stand * smooth(tongue * 1.25 + 0.35, tongue * 0.9, down),
    // Crisp pale limestone highlights on sunlit upward shelves & proud strata (zero muddy clay).
    warm:
      (1 - lawn) *
      clamp(
        0.26 * smooth(0.36, 0.74, ny) +
          0.34 * smooth(0.05, 0.55, e.strata) * smooth(-0.15, 0.5, sunny),
      ),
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
    share.push(1 - lawn, warm, 0.85 * grown.moss, lawn * 1.6);
    turf[k] = lawn;
    moss[k] = grown.moss;
    hang[k] = grown.hang;
    // Bold readable gouache stone planes: warm sunlit limestone shelves separating cleanly from cool shadowed vertical faces.
    const stone =
      (tone[k] as number) +
      e.kind.tone +
      0.03 +
      0.1 * smooth(-0.08, 0.65, sunny) +
      0.1 * smooth(0.38, 0.76, n[1]) +
      0.04 * smooth(1.2, 0.25, e.down) -
      0.07 * smooth(0.12, -0.35, sunny) -
      0.045 * smooth(0.85, 0, e.up);
    const seam = Math.max(
      smooth(0.32, 0.82, lawn),
      smooth(0.55, 0, e.up) * 0.6,
    );
    tone[k] = lerp(stone, land.tone(e.x, e.z) + 0.025 * (e.ledge - 0.5), seam);
    ao[k] = lerp(
      ao[k] as number,
      1,
      Math.max(lawn, smooth(0.55, 0, e.up) * 0.5),
    );
  }
  canvas.paint.washes.push({
    mesh: { positions, normals, index },
    rows: [R.stone, R.bone, R.moss, R.lawn],
    share,
    patch: 2.2,
    rough: 0.036,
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
