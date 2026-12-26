// Joins points that share an edge, the cheapest first. The price of a join is how
// much surface it moves times how far, squared, so a wall of ten square meters may
// move by far less than a doorknob. How much surface has gone in it and in all joins
// before it counts as well, so a fence does not shrink away picket by picket.

import { listIn } from "../../lists.ts";
import { Joined, endsOf } from "../triangle.ts";
import type { Body } from "./body.ts";
import { Heap } from "./heap.ts";
import { Hues } from "./hues.ts";
import { PER_POINT, Planes, costAt } from "./planes.ts";

/** What a join may cost, as a share of a square of `size` moved by `size`. */
const PRICE = 3;
/** The price of surface that is gone for good, as if it had moved by so much of `size`: a thin bar has little to move, but it is seen. */
const LOST = 0.4;
/** The share of a piece's own surface that may go at one place. */
const KEEP = 0.15;
/** How far a slim piece may move as a whole, in shares of `size`: a bar pressed flat into its middle would be inside its pane. */
const OWN = 0.04;
/** A piece narrower than this many `size` is slim. */
const SLIM = 2.2;

/** Two points that may become one, as they were when that was weighed, and the place of the one. */
interface Join {
  readonly a: number;
  readonly b: number;
  readonly stampA: number;
  readonly stampB: number;
  readonly place: readonly [x: number, y: number, z: number];
}

const GONE = -1;

const keyOf = (x: number, z: number): number => x * 65_536 + z;

export class Joins {
  readonly #body: Body;
  readonly #planes: Planes;
  readonly #hues: Hues;
  readonly #heap = new Heap<Join>();
  /** Counts the changes of a point, so that a join weighed before one is known to be old. */
  readonly #stamps: Int32Array;
  /** What each point became a part of. */
  readonly #into: Joined;
  readonly #isSlim: Uint8Array;
  /** The surface that went at each point, and from each piece. */
  readonly #lostAt: Float64Array;
  readonly #lostFrom: Float64Array;
  /** Points of other pieces that may be joined across a gap. */
  readonly #links = new Map<number, Set<number>>();
  readonly #most: number;
  /** The planes of the two points that are being weighed. */
  readonly #sum: number[] = [];

  constructor(body: Body) {
    this.#body = body;
    const { size, gaps } = body.how;
    this.#isSlim = new Uint8Array(body.points);
    for (const piece of gaps ? [] : body.pieces) {
      if (body.widthOf(piece) < size * SLIM) this.#isSlim[piece] = 1;
    }
    this.#planes = new Planes(body);
    this.#hues = new Hues(body);
    this.#stamps = new Int32Array(body.points);
    this.#into = new Joined(body.points);
    this.#lostAt = new Float64Array(body.points);
    this.#lostFrom = new Float64Array(body.points);
    this.#most = PRICE * size ** 4;
    for (const edge of this.#planes.edges) this.#weigh(...endsOf(edge));
    if (gaps) this.#linkPieces();
  }

  /** The point that one has become. */
  home(point: number): number {
    return this.#into.find(point);
  }

  run(): void {
    for (;;) {
      const next = this.#heap.pop();
      if (next === undefined) return;
      const { a, b, stampA, stampB } = next.thing;
      const isOld = this.#stamps[a] !== stampA || this.#stamps[b] !== stampB;
      if (!isOld) this.#try(next.thing, next.cost);
    }
  }

  #at(point: number, a: number): number {
    return this.#body.places[point * 3 + a] as number;
  }

  /** The best place for two points as one: one of theirs, their middle, or where the planes that hold them meet. */
  #placeFor(
    a: number,
    b: number,
    long: number,
  ): { readonly cost: number; readonly place: Join["place"] } {
    const { sums, isLocked } = this.#planes;
    const sum = this.#sum;
    for (let i = 0; i < PER_POINT; i++) {
      sum[i] =
        (sums[a * PER_POINT + i] as number) +
        (sums[b * PER_POINT + i] as number);
    }
    const [ax, ay, az] = [this.#at(a, 0), this.#at(a, 1), this.#at(a, 2)];
    const [bx, by, bz] = [this.#at(b, 0), this.#at(b, 1), this.#at(b, 2)];
    let cost = 1e99;
    let place: Join["place"] = [ax, ay, az];
    const ask = (x: number, y: number, z: number): void => {
      const own = costAt(sum, x, y, z);
      if (own >= cost) return;
      cost = own;
      place = [x, y, z];
    };
    if (isLocked[a] === 1) ask(ax, ay, az);
    else if (isLocked[b] === 1) ask(bx, by, bz);
    else {
      const [mx, my, mz] = [(ax + bx) / 2, (ay + by) / 2, (az + bz) / 2];
      ask(ax, ay, az);
      ask(bx, by, bz);
      ask(mx, my, mz);
      const met = meetingOf(sum);
      if (met !== undefined) {
        const [x, y, z] = met;
        if (Math.hypot(x - mx, y - my, z - mz) < long * 1.5) ask(x, y, z);
      }
    }
    return { cost, place };
  }

  /** Weighs two points as one, and keeps that in mind if it is cheap enough. */
  #weigh(a: number, b: number): void {
    const { isLocked } = this.#planes;
    if (isLocked[a] === 1 && isLocked[b] === 1) return;
    const { size } = this.#body.how;
    const long = Math.hypot(
      this.#at(a, 0) - this.#at(b, 0),
      this.#at(a, 1) - this.#at(b, 1),
      this.#at(a, 2) - this.#at(b, 2),
    );
    const { cost, place } = this.#placeFor(a, b, long);
    const whole =
      cost + (1e-5 * size * size * long * long + this.#hues.unlike(a, b));
    if (whole > this.#most) return;
    const piece = this.#body.pieceAt(a);
    const own = this.#body.areaOf(piece) * (OWN * size) ** 2;
    if (this.#isSlim[piece] === 1 && whole > own) return;
    const stampA = this.#stamps[a] as number;
    const stampB = this.#stamps[b] as number;
    this.#heap.push(whole, { a, b, stampA, stampB, place });
  }

  /** Twice the surface that would go if two points became one, or nothing where a triangle that stays would turn over. */
  #goneBy({ a, b, place }: Join): number | undefined {
    const body = this.#body;
    const [n, m] = [
      [0, 0, 0],
      [0, 0, 0],
    ];
    let gone = 0;
    for (const from of [a, b]) {
      const other = from === a ? b : a;
      for (const t of this.#planes.round[from] as number[]) {
        if (!body.stays(t)) continue;
        const before = body.cross(t, n);
        if (body.three(t).includes(other)) {
          // It goes, and is met from both points.
          if (from === a) gone += before;
          continue;
        }
        const after = body.crossIf(t, from, place, m);
        gone += before - after;
        const turn =
          (n[0] as number) * (m[0] as number) +
          (n[1] as number) * (m[1] as number) +
          (n[2] as number) * (m[2] as number);
        if (turn < 0.25 * before * after) return undefined;
      }
    }
    return gone;
  }

  #try(join: Join, cost: number): void {
    const { a, b, place } = join;
    const { size, gaps } = this.#body.how;
    const twice = this.#goneBy(join);
    if (twice === undefined) return;
    const gone = twice / 2;
    const piece = this.#body.pieceAt(a);
    const at = (this.#lostAt[a] as number) + (this.#lostAt[b] as number) + gone;
    const from = (this.#lostFrom[piece] as number) + gone;
    // Surface that grew counts too, or windows and holes would close. A path may grow over the gaps between its stones.
    const much = (lost: number): number =>
      gaps ? Math.max(0, lost) : Math.abs(lost);
    if (cost + LOST * size * size * much(at) > this.#most) return;
    const most = KEEP * this.#body.areaOf(piece);
    if (!gaps && (much(at) > most || much(from) > most)) return;
    this.#lostAt[a] = at;
    this.#lostFrom[piece] = from;
    this.#join(a, b, place);
  }

  #join(a: number, b: number, place: Join["place"]): void {
    const { sums, isLocked, round } = this.#planes;
    const body = this.#body;
    body.places.set(place, a * 3);
    if (isLocked[b] === 1) isLocked[a] = 1;
    this.#into.join(b, a);
    for (let i = 0; i < PER_POINT; i++) {
      sums[a * PER_POINT + i] =
        (sums[a * PER_POINT + i] as number) +
        (sums[b * PER_POINT + i] as number);
    }
    this.#hues.join(a, b);
    this.#stamps[a] = (this.#stamps[a] as number) + 1;
    this.#stamps[b] = GONE;
    const all: number[] = [];
    for (const t of [...(round[a] as number[]), ...(round[b] as number[])]) {
      if (!body.stays(t)) continue;
      if (body.replace(t, b, a) > 1) body.merge(t);
      else all.push(t);
    }
    round[a] = all;
    round[b] = [];
    const next = new Set(all.flatMap((t) => body.three(t)));
    next.delete(a);
    for (const p of next) this.#weigh(a, p);
    this.#joinLinks(a, b, next);
  }

  /** Lets the point that two became keep those links of both that still lead somewhere near. */
  #joinLinks(a: number, b: number, beside: ReadonlySet<number>): void {
    const both = [this.#links.get(a), this.#links.get(b)].filter(
      (links) => links !== undefined,
    );
    if (both.length === 0) return;
    const { size } = this.#body.how;
    const links = new Set<number>();
    for (const q of both.flatMap((had) => [...had])) {
      const home = this.home(q);
      if (home !== a && this.#apart(a, home) < size * 1.5) links.add(home);
    }
    this.#links.set(a, links);
    this.#links.delete(b);
    for (const q of links) {
      this.#links.get(q)?.add(a);
      if (!beside.has(q)) this.#weigh(a, q);
    }
  }

  #apart(p: number, q: number): number {
    return Math.hypot(
      this.#at(p, 0) - this.#at(q, 0),
      (this.#at(p, 1) - this.#at(q, 1)) / this.#body.how.flat,
      this.#at(p, 2) - this.#at(q, 2),
    );
  }

  /** Stones of a path lie apart. Points across a gap may join as well, so the path stays a band when its stones are too small to be seen. */
  #linkPieces(): void {
    const body = this.#body;
    const cells = new Map<number, number[]>();
    const used = new Set(body.live.flatMap((t) => body.three(t)));
    for (const p of used) {
      const key = keyOf(...this.#cellOf(p));
      listIn(cells, key).push(p);
    }
    for (const p of used) {
      const [x, z] = this.#cellOf(p);
      const about = Array.from(
        { length: 9 },
        (_, k) =>
          cells.get(keyOf(x + Math.trunc(k / 3) - 1, z + (k % 3) - 1)) ?? [],
      ).flat();
      for (const q of this.#nearestIn(p, about)) {
        this.#link(p, q);
        this.#link(q, p);
      }
    }
    for (const [p, links] of this.#links) {
      for (const q of links) if (q > p) this.#weigh(p, q);
    }
  }

  /** The square of the ground that a point lies in. */
  #cellOf(p: number): readonly [x: number, z: number] {
    const { size } = this.#body.how;
    return [
      Math.floor(this.#at(p, 0) / size),
      Math.floor(this.#at(p, 2) / size),
    ];
  }

  #link(from: number, to: number): void {
    const links = this.#links.get(from);
    if (links === undefined) this.#links.set(from, new Set([to]));
    else links.add(to);
  }

  /** The nearest point of each of the three nearest other pieces. */
  #nearestIn(p: number, about: readonly number[]): readonly number[] {
    const body = this.#body;
    const own = body.pieceAt(p);
    const near = new Map<number, { far: number; point: number }>();
    for (const q of about) {
      const piece = body.pieceAt(q);
      if (piece === own) continue;
      const far = this.#apart(p, q);
      if (far >= body.how.size) continue;
      const had = near.get(piece);
      if (had === undefined) near.set(piece, { far, point: q });
      else if (far < had.far) {
        had.far = far;
        had.point = q;
      }
    }
    return [...near.values()]
      .toSorted((a, b) => a.far - b.far)
      .slice(0, 3)
      .map(({ point }) => point);
  }
}

/** Where the planes of a sum meet, if they do so clearly. */
function meetingOf(
  sum: readonly number[],
): readonly [x: number, y: number, z: number] | undefined {
  const [q0, q1, q2, q3, q4, q5, q6, q7, q8] = sum as [
    ...[number, number, number, number, number],
    ...[number, number, number, number],
  ];
  const c0 = q4 * q7 - q5 * q5;
  const c1 = q2 * q5 - q1 * q7;
  const c2 = q1 * q5 - q2 * q4;
  const whole = q0 * c0 + q1 * c1 + q2 * c2;
  const trace = q0 + q4 + q7;
  if (whole <= 1e-4 * trace * trace * trace) return undefined;
  const x = -(c0 * q3 + c1 * q6 + c2 * q8) / whole;
  const y =
    -(c1 * q3 + (q0 * q7 - q2 * q2) * q6 + (q1 * q2 - q0 * q5) * q8) / whole;
  const z =
    -(c2 * q3 + (q1 * q2 - q0 * q5) * q6 + (q0 * q4 - q1 * q1) * q8) / whole;
  return [x, y, z];
}

/** Takes away what still stands alone after the gaps have closed and is too small. */
export function dropLone(body: Body): void {
  const { size } = body.how;
  const { live } = body;
  const joined = new Joined(body.points);
  for (const t of live) {
    const [a, b, c] = body.three(t);
    joined.join(a, b);
    joined.join(a, c);
  }
  const areas = new Map<number, number>();
  const n = [0, 0, 0];
  for (const t of live) {
    const own = joined.find(body.point(t, 0));
    areas.set(own, (areas.get(own) ?? 0) + body.cross(t, n) / 2);
  }
  for (const t of live) {
    const area = areas.get(joined.find(body.point(t, 0))) ?? 0;
    if (area < 2 * size * size) body.merge(t);
  }
}
