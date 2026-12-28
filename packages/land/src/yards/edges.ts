// The edge of a yard: runs of fence, hedge or wall, broken at the gate and by whatever
// already stood there.

import type { Stream } from "@gaia/numbers";
import type { Point } from "@gaia/plan";
import { type Outline, type RimStep, isInside, loopOf } from "./outline.ts";
import type { Site } from "./site.ts";
import { type Edge, type Gate, type Run, type Yard, toPath } from "./yard.ts";

type Likes = readonly [front: readonly Edge[], sides: readonly Edge[]];
/** What each tradition likes at the road and at its sides. A hedge never stands at the road: it hides the garden, the path and the door. */
const LIKES: Readonly<Record<string, Likes>> = {
  thatch: [
    ["wattle", "picket", "wattle"],
    ["hedge", "hedge", "wattle"],
  ],
  halftimber: [
    ["picket", "picket", "wattle", "wall"],
    ["hedge", "picket"],
  ],
  shingle: [
    ["picket", "rail"],
    ["rail", "hedge"],
  ],
  slate: [
    ["wall", "wall", "picket"],
    ["wall", "hedge"],
  ],
  turf: [
    ["wattle", "rail", "wall"],
    ["rail", "wall"],
  ],
  villa: [
    ["wall", "picket", "wall"],
    ["hedge", "wall"],
  ],
};
const LANDMARK: Likes = [
  ["wall", "wall", "rail"],
  ["wall", "hedge"],
];

/** A run whose ends may still move. */
export interface OpenRun extends Run {
  readonly points: Point[];
}

export interface Edges {
  readonly gate: Gate | undefined;
  readonly runs: readonly OpenRun[];
  /** Ends beside a gap that one walks through. */
  readonly torn: readonly Point[];
}

/** Where a path leaves the yard, if it does: the place, and the way it goes on. */
function leaving(
  site: Site,
  outline: Outline,
  path: readonly Point[],
): { readonly at: Point; readonly on: Point } | undefined {
  const out = path.findIndex(
    ([x, z], i) => i > 0 && !isInside(site, outline, x, z),
  );
  if (out <= 0) return undefined;
  const [ax, az] = path[out - 1] as Point;
  const [bx, bz] = path[out] as Point;
  const [dx, dz] = [bx - ax, bz - az];
  let t = 0;
  while (t < 1 && isInside(site, outline, ax + dx * t, az + dz * t)) t += 0.1;
  return { at: [ax + dx * t, az + dz * t], on: [dx, dz] };
}

function gateOf(
  { isHome, rank, shape }: Site,
  loop: readonly RimStep[],
  leave: { readonly at: Point; readonly on: Point },
  of: Edge,
  rand: Stream,
): Gate | undefined {
  const [x, z] = leave.at;
  const half = 0.62 + 0.06 * rank;
  if (shape.covers(x, z, half + 0.25)) return undefined;
  const away = loop.map((q) => Math.hypot(q.x - x, q.z - z));
  const near = away.indexOf(Math.min(...away));
  const step = (k: number): RimStep =>
    loop[(near + k + loop.length) % loop.length] as RimStep;
  const [u, v] = [step(2), step(-2)];
  const along = Math.atan2(u.z - v.z, -(u.x - v.x));
  const isOut =
    Math.sin(along) * leave.on[0] + Math.cos(along) * leave.on[1] >= 0;
  if (step(0).slack <= 1.3) return undefined;
  return {
    x,
    z,
    turn: isOut ? along : along + Math.PI,
    half,
    of,
    hasArch: isHome && rank > 0 && rand.next() < 0.42,
  };
}

/** What of a yard one comes in by. */
type Entered = Pick<Yard, "path"> & { readonly gate: Gate | undefined };

/** What a yard's edge is made of. A yard is never a ring: a hedge has one side, away from the road, the other has something one can see over, or nothing, and the back lies open. */
interface Manner {
  readonly front: Edge;
  readonly flank: Edge;
  readonly light: Edge;
  /** The side away from the road, -1 or 1. */
  readonly lee: number;
  /** How far round it goes on the lee side and on the other, in radians from the front. */
  readonly reach: readonly [lee: number, light: number];
  /** Meters of hedge from one gap that one walks through to the next, and how wide that is. */
  readonly length: number;
  readonly gap: number;
}

function leeOf(
  site: Site,
  path: readonly Point[] | undefined,
  rand: Stream,
): number {
  const road = path === undefined ? 0 : site.angleTo(...(path.at(-1) as Point));
  if (Math.abs(road) > 0.12) return -Math.sign(road);
  return rand.next() < 0.5 ? -1 : 1;
}

function reachOf(rank: number, rand: Stream): Manner["reach"] {
  if (rank === 0) return [1.9, 0.4];
  const lee = rand.range(1.9, 2.6);
  const isShort = rand.next() < 0.4;
  return [lee, isShort ? rand.range(0.9, 1.2) : rand.range(1.5, 2.1)];
}

/** Whether an angle round from the front still looks at the way. */
const isFrontAt = (a: number): boolean => Math.abs(a) < 0.95;

/** Walks round a yard and gathers its edge into runs. */
class Walk {
  readonly runs: OpenRun[] = [];
  readonly torn: Point[] = [];
  readonly #rand: Stream;
  #run: Point[] = [];
  #kind: Edge;
  #isFront = true;
  #wasGap = false;

  constructor(rand: Stream, kind: Edge) {
    this.#rand = rand;
    this.#kind = kind;
  }

  /** Ends the run. One too short to be seen is left out. */
  close(): void {
    const least = this.#kind === "hedge" ? 4 : 3;
    if (this.#run.length > least) {
      this.runs.push({
        of: this.#kind,
        front: this.#isFront,
        points: this.#run,
        seed: Math.floor(this.#rand.next() * 1e6),
      });
    }
    this.#run = [];
  }

  /** Goes on to a place where the edge is `of`, or where it is open. */
  on({ x, z, a }: RimStep, of: Edge, isGap: boolean, isOpen: boolean): void {
    const last = this.#run.at(-1);
    if (last !== undefined && (isOpen || of !== this.#kind)) {
      if (!isOpen) this.#run.push([x, z]);
      if (isGap) this.torn.push(last);
      this.close();
      if (!isOpen) this.#run = [last];
    }
    if (this.#wasGap && !isOpen) this.torn.push([x, z]);
    this.#wasGap = isGap;
    if (isOpen) return;
    this.#kind = of;
    this.#isFront = isFrontAt(a);
    this.#run.push([x, z]);
  }
}

/** Where one stands directly before a home's front. */
function frontApproach(site: Site): Point {
  const [fx, fz] = site.front;
  return [site.p.x + fx * (site.p.foot + 1), site.p.z + fz * (site.p.foot + 1)];
}

/** Gate post that closes the end of a run, or undefined if it would step into the approach or building footprint. */
function gatePost(
  site: Site,
  gate: Gate,
  [x, z]: Point,
  w: number,
  [ax, az]: Point,
): Point | undefined {
  const c = Math.cos(gate.turn);
  const s = Math.sin(gate.turn);
  const side = (x - gate.x) * c - (z - gate.z) * s > 0 ? 1 : -1;
  const post: Point = [gate.x + side * w * c, gate.z - side * w * s];
  if (Math.hypot(post[0] - x, post[1] - z) >= 1.6) return undefined;
  if (Math.hypot(x - gate.x, z - gate.z) <= w) return undefined;
  if (Math.hypot(post[0] - ax, post[1] - az) < 0.65) return undefined;
  return site.shape.covers(post[0], post[1], 0.35) ? undefined : post;
}

/** A fence runs up to its gate, without stepping into the home's front approach. */
function joinGate(site: Site, runs: readonly OpenRun[], gate: Gate): void {
  const approach = frontApproach(site);
  for (const { of, points } of runs) {
    const w = gate.half + (of === "hedge" ? 0.24 : 0.1);
    for (const isLast of [false, true]) {
      const end = points.at(isLast ? -1 : 0) as Point;
      const post = gatePost(site, gate, end, w, approach);
      if (post === undefined) continue;
      if (isLast) points.push(post);
      else points.unshift(post);
    }
  }
}

/** Whether one comes in there, by the gate, along the path, or straight before the front. */
function isEntrance(site: Site, yard: Entered, x: number, z: number): boolean {
  const { gate } = yard;
  const [ax, az] = frontApproach(site);
  if (Math.hypot(x - ax, z - az) < 0.65) return true;
  if (gate !== undefined) {
    const off = Math.hypot(x - gate.x, z - gate.z);
    if (off < gate.half + 0.1) return true;
    if (off < 1.6) return false;
  }
  if (yard.path === undefined) {
    const [dx, dz] = [x - site.p.x, z - site.p.z];
    const [fx, fz] = site.front;
    if (site.before(dx, dz) > 0 && Math.abs(dx * fz - dz * fx) < 1.1) {
      return true;
    }
  }
  return toPath(yard.path, x, z) < 0.8;
}

/** Whether nothing stands along the edge there: at the gate and where the path leaves, at a way or a thing, close to the walls, and round the back. */
function isOpenAt(
  site: Site,
  yard: Entered,
  { reach, lee }: Manner,
  { x, z, a, slack }: RimStep,
): boolean {
  const most = reach[a * lee > 0 ? 0 : 1];
  if (Math.abs(a) > (site.isHome ? most : Math.min(most, 1.9))) return true;
  if (
    slack < 1 ||
    site.shape.covers(x, z, 0.35) ||
    site.isBeside(x, z, 0.3, true)
  ) {
    return true;
  }
  return site.about.toWay(x, z) < 0.3 || isEntrance(site, yard, x, z);
}

function mannerOf(
  site: Site,
  path: readonly Point[] | undefined,
  [front, flank]: readonly [Edge, Edge],
  rand: Stream,
): Manner {
  return {
    front,
    flank,
    light: flank === "hedge" ? front : flank,
    lee: leeOf(site, path, rand),
    reach: reachOf(site.rank, rand),
    length: rand.range(3.2, 5),
    gap: rand.range(1.5, 2.2),
  };
}

/** What the edge is made of at an angle round from the front. */
function edgeAt({ front, flank, light, lee }: Manner, a: number): Edge {
  if (isFrontAt(a)) return front;
  return a * lee > 0 ? flank : light;
}

export function edgesOf(
  site: Site,
  outline: Outline,
  path: readonly Point[] | undefined,
): Edges {
  const rand = site.rand.fork("edge");
  const loop = loopOf(site, outline);
  const likes = LIKES[site.p.chosen["tradition"] ?? ""] ?? LANDMARK;
  const both = [rand.pick(likes[0]), rand.pick(likes[1])] as const;
  const leave = path && leaving(site, outline, path);
  const gate = leave && gateOf(site, loop, leave, both[0], rand);
  const manner = mannerOf(site, path, both, rand);
  const { length, gap } = manner;
  const yard = { gate, ...(path && { path }) };
  const walk = new Walk(rand, manner.front);
  const back = loop.findIndex((q) => Math.abs(q.a) > 3);
  for (let k = 0; k <= loop.length; k++) {
    const q = loop[(Math.max(0, back) + k) % loop.length] as RimStep;
    const of = edgeAt(manner, q.a);
    const isGap = of === "hedge" && (k * 0.5) % (length + gap) > length;
    const isOpen = isGap || isOpenAt(site, yard, manner, q);
    walk.on(q, of, isGap, isOpen);
  }
  walk.close();
  if (gate) joinGate(site, walk.runs, gate);
  return { gate, runs: walk.runs, torn: walk.torn };
}
