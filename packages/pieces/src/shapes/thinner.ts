// Takes corners away one at a time, each onto a neighbor it already has an edge
// with, so what is left is always a part of the corners there were. A corner goes
// only if its place, its light and its color all come back from the triangles that
// remain, checked against every corner that went before it.

import { clamp, smooth } from "@gaia/numbers";
import { Box } from "../box.ts";
import type { Corners, Triangles } from "./corners.ts";
import { listIn } from "../lists.ts";
import { Joined, type Three, edgeOf, facingOf } from "./triangle.ts";

/** What one level may change: meters, height on a ramp, which runs from 0, dark, to 1, light, and a share. Pieces thinner than `drop` go. */
export interface Limits {
  readonly place: number;
  readonly value: number;
  readonly share: number;
  readonly drop: number;
}

export const DOORSTEP: Limits = {
  place: 0.0005,
  value: 0.008,
  share: 0.02,
  drop: 0,
};
export const MIDDLE: Limits = {
  place: 0.026,
  value: 0.02,
  share: 0.05,
  drop: 0.008,
};

/** More than any limit allows. */
const NEVER = 9e9;

/** A way to take a point away: what it moves to, and what the triangles round it become. */
interface Way {
  readonly to: number;
  readonly kept: readonly (readonly [triangle: number, corners: Three])[];
  /** For each corner that has to be looked after, the triangle that now stands for it. */
  readonly homes: readonly number[];
  readonly cost: number;
  readonly off: number;
  /** The points that ever lay on the rim or crease it was on, and where that now ends. */
  readonly line?: { readonly points: readonly number[]; readonly end: number };
  readonly dead: readonly number[];
}

/** The triangles round a point, by the neighbor their first and their second edge lead to. */
interface Fan {
  readonly triangles: readonly number[];
  readonly out: ReadonlyMap<number, number>;
  readonly into: ReadonlyMap<number, number>;
  /** The one or two corners there, by light. */
  readonly corners: readonly number[];
  /** Whether it lies at an open edge. */
  readonly isRim: boolean;
}

const scaled = ({ place, value, share, drop }: Limits, by: number): Limits => ({
  place: place * by,
  value: value * by,
  share: share * by,
  drop,
});

const squared = (P: Float64Array, a: number, b: number): number =>
  ((P[a * 3] as number) - (P[b * 3] as number)) ** 2 +
  ((P[a * 3 + 1] as number) - (P[b * 3 + 1] as number)) ** 2 +
  ((P[a * 3 + 2] as number) - (P[b * 3 + 2] as number)) ** 2;

/** How far a corner is from what a triangle says of its place, its light and its color. */
class Difference {
  readonly #corners: Corners;
  /** How a slope of one in four would lift each corner. That has to stay a straight blend across a triangle as well. */
  readonly #lift: Float32Array | undefined;
  /** How far the last corner asked for lies away, in meters. */
  off = 0;
  /** The shares of the second and third corner at the nearest place on the triangle. */
  #second = 0;
  #third = 0;

  constructor(corners: Corners, lift: Float32Array | undefined) {
    this.#corners = corners;
    this.#lift = lift;
  }

  /** Finds the nearest place on a triangle to a corner, all given by three times their number. */
  #nearest(s: number, a: number, b: number, c: number): void {
    const P = this.#corners.places;
    const ax = P[a] as number;
    const ay = P[a + 1] as number;
    const az = P[a + 2] as number;
    const abx = (P[b] as number) - ax;
    const aby = (P[b + 1] as number) - ay;
    const abz = (P[b + 2] as number) - az;
    const acx = (P[c] as number) - ax;
    const acy = (P[c + 1] as number) - ay;
    const acz = (P[c + 2] as number) - az;
    const apx = (P[s] as number) - ax;
    const apy = (P[s + 1] as number) - ay;
    const apz = (P[s + 2] as number) - az;
    const d00 = abx * abx + aby * aby + abz * abz;
    const d01 = abx * acx + aby * acy + abz * acz;
    const d11 = acx * acx + acy * acy + acz * acz;
    const d20 = apx * abx + apy * aby + apz * abz;
    const d21 = apx * acx + apy * acy + apz * acz;
    const whole = d00 * d11 - d01 * d01;
    let q = 0;
    let r = 0;
    if (whole > 1e-18) {
      q = (d11 * d20 - d01 * d21) / whole;
      r = (d00 * d21 - d01 * d20) / whole;
    }
    this.#second = q;
    this.#third = r;
    if (q >= 0 && r >= 0 && q + r <= 1) return;
    // It lies past the rim, so the nearest place is on one of the three sides.
    const bcx = acx - abx;
    const bcy = acy - aby;
    const bcz = acz - abz;
    const along = (apx - abx) * bcx + (apy - aby) * bcy + (apz - abz) * bcz;
    const e3 = clamp(along / (bcx * bcx + bcy * bcy + bcz * bcz || 1));
    let best = 1e99;
    const ask = (x: number, y: number): void => {
      const dx = apx - abx * x - acx * y;
      const dy = apy - aby * x - acy * y;
      const dz = apz - abz * x - acz * y;
      const d = dx * dx + dy * dy + dz * dz;
      if (d >= best) return;
      best = d;
      this.#second = x;
      this.#third = y;
    };
    ask(clamp(d20 / (d00 || 1)), 0);
    ask(0, clamp(d21 / (d11 || 1)));
    ask(1 - e3, e3);
  }

  /** How much of what is allowed a corner takes, if the triangle of three others stands for it. */
  of(s: number, a: number, b: number, c: number, allowed: Limits): number {
    const { places: P, normals: N, rows, tone, open, mix } = this.#corners;
    this.off = 9;
    if (rows[s] !== rows[a]) return NEVER;
    const s3 = s * 3;
    const a3 = a * 3;
    const b3 = b * 3;
    const c3 = c * 3;
    this.#nearest(s3, a3, b3, c3);
    const q = this.#second;
    const r = this.#third;
    const p = 1 - q - r;
    /** How far the corner lies from there along one axis. */
    const from = (k: number): number => {
      const at = P[a3 + k] as number;
      const second = ((P[b3 + k] as number) - at) * q;
      const third = ((P[c3 + k] as number) - at) * r;
      return (P[s3 + k] as number) - at - second - third;
    };
    const dx = from(0);
    const dy = from(1);
    const dz = from(2);
    let off = Math.sqrt(dx * dx + dy * dy + dz * dz);
    // What a list says at that place. One for each type of list keeps both fast.
    const by = (list: Float32Array, wide: number, k: number): number =>
      (list[a * wide + k] as number) * p +
      (list[b * wide + k] as number) * q +
      (list[c * wide + k] as number) * r;
    const byByte = (list: Uint8Array, wide: number, k: number): number =>
      (list[a * wide + k] as number) * p +
      (list[b * wide + k] as number) * q +
      (list[c * wide + k] as number) * r;
    const lift = this.#lift;
    if (lift !== undefined) {
      off += Math.abs(by(lift, 1, 0) - (lift[s] as number));
    }
    this.off = off;
    const nx = by(N, 3, 0);
    const ny = by(N, 3, 1);
    const nz = by(N, 3, 2);
    const long = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    const ex = nx / long - (N[s3] as number);
    const ey = ny / long - (N[s3 + 1] as number);
    const ez = nz / long - (N[s3 + 2] as number);
    const light =
      Math.abs(by(tone, 1, 0) - (tone[s] as number)) +
      0.6 * Math.sqrt(ex * ex + ey * ey + ez * ez) +
      (0.5 / 255) * Math.abs(byByte(open, 1, 0) - (open[s] as number));
    const second = Math.abs(byByte(mix, 1, 0) - (mix[s] as number)) / 255;
    const own = Math.max(
      light / allowed.value,
      second / allowed.share,
      off / allowed.place,
    );
    const { share, palettes, flex } = this.#corners;
    let most = own;
    if (flex !== undefined) {
      const bend = Math.abs(byByte(flex, 1, 0) - (flex[s] as number)) / 255;
      most = Math.max(most, bend / allowed.share);
    }
    if (share !== undefined) {
      for (let k = 0; k < 4; k++) {
        const past = byByte(share, 4, k) - (share[s * 4 + k] as number);
        most = Math.max(most, Math.abs(past) / 255 / allowed.share);
      }
    }
    if (palettes === undefined) return most;
    return Math.max(most, this.#between(s, a, by(palettes, 3, 2), allowed));
  }

  /** The same for the palettes that a corner stands between, where the triangle says `share` of the second. */
  #between(s: number, a: number, share: number, allowed: Limits): number {
    const { palettes = [] } = this.#corners;
    const isAlike =
      palettes[a * 3] === palettes[s * 3] &&
      palettes[a * 3 + 1] === palettes[s * 3 + 1];
    if (!isAlike) return NEVER;
    return Math.abs(share - (palettes[s * 3 + 2] as number)) / allowed.share;
  }
}

/** How a slope of one in four would lift each corner of a thing that leans with its ground up to the height `drape`. */
function liftOf({ places, rows, count }: Corners, drape: number): Float32Array {
  const lift = new Float32Array(rows.length);
  const at = (i: number): number => places[i] as number;
  for (let i = 0; i < count; i++) {
    const out = Math.abs(at(i * 3)) + Math.abs(at(i * 3 + 2));
    lift[i] = 0.25 * out * (1 - smooth(0, drape, at(i * 3 + 1)));
  }
  return lift;
}

/** Numbers the points that corners lie at, to a fifth of a millimeter. */
function pointsIn(
  places: Float64Array,
  count: number,
): { readonly pointOf: Int32Array; readonly points: number } {
  const known = new Map<string, number>();
  const pointOf = new Int32Array(count);
  for (let i = 0; i < count; i++) {
    const at = (a: number): number =>
      Math.round((places[i * 3 + a] as number) * 5e3);
    const key = `${at(0)},${at(1)},${at(2)}`;
    const point = known.get(key) ?? known.size;
    known.set(key, point);
    pointOf[i] = point;
  }
  return { pointOf, points: known.size };
}

export class Thinner {
  readonly #corners: Corners;
  readonly #lockRim: boolean;
  /** The point that each corner lies at. What differs between corners at one point is only light and color. */
  readonly #pointOf: Int32Array;
  /** Any corner at a point, for its place. */
  readonly #spot: Int32Array;
  readonly #points: number;
  /** Three corners a triangle, the group it belongs to, and whether it is gone. */
  readonly #three: Int32Array;
  readonly #group: Uint16Array;
  readonly #gone: Uint8Array;
  /** The triangles at each point. */
  readonly #round: number[][];
  /** Corners that went, by the triangle that now stands for them, and points that went from a rim or a crease, by the edge that does. */
  readonly #held: (number[] | undefined)[];
  readonly #lines = new Map<number, readonly number[]>();
  /** Points that have to be looked at again. */
  readonly #stale: Uint8Array;
  /** How wide the piece looks that a point belongs to. */
  #wide: Float32Array | undefined;
  #lift: Float32Array | undefined;
  /** The farthest that any corner now lies from the surface, in meters. */
  worst = 0;

  constructor(
    corners: Corners,
    triangles: Triangles,
    { lockRim, drape }: { readonly lockRim: boolean; readonly drape?: number },
  ) {
    this.#corners = corners;
    this.#lockRim = lockRim;
    const { places, count } = corners;
    const { pointOf, points } = pointsIn(places, count);
    this.#pointOf = pointOf;
    this.#points = points;
    this.#spot = new Int32Array(points);
    for (let i = 0; i < count; i++) this.#spot[this.#point(i)] = i;
    this.#three = Int32Array.from([...triangles.values()].flat());
    this.#group = Uint16Array.from(
      [...triangles].flatMap(([group, list]) =>
        Array.from({ length: list.length / 3 }, () => group),
      ),
    );
    const size = this.#group.length;
    this.#gone = new Uint8Array(size);
    this.#held = Array.from({ length: size }, () => undefined);
    this.#stale = new Uint8Array(points).fill(1);
    this.#round = Array.from({ length: points }, () => []);
    for (let t = 0; t < size; t++) {
      const [a, b, c] = this.#pointsOf(t);
      if (a === b || b === c || c === a) {
        this.#gone[t] = 1;
        continue;
      }
      for (const point of [a, b, c]) (this.#round[point] as number[]).push(t);
    }
    if (drape !== undefined) this.#lift = liftOf(corners, drape);
  }

  #point(corner: number): number {
    return this.#pointOf[corner] as number;
  }

  #cornersOf(t: number): Three {
    const three = this.#three;
    const at = (k: number): number => three[t * 3 + k] as number;
    return [at(0), at(1), at(2)];
  }

  #pointsOf(t: number): Three {
    const [a, b, c] = this.#cornersOf(t);
    return [this.#point(a), this.#point(b), this.#point(c)];
  }

  /** The corner of a triangle that lies at a point. */
  #cornerAt(t: number, point: number): number {
    const [a, b, c] = this.#cornersOf(t);
    if (this.#point(a) === point) return a;
    return this.#point(b) === point ? b : c;
  }

  /** The middle of an edge, as a corner that no triangle uses. */
  #middle(a: number, b: number): number {
    const i = this.#corners.middle(a, b);
    if (this.#lift !== undefined) {
      if (i >= this.#lift.length) {
        const more = new Float32Array(i * 2 + 16);
        more.set(this.#lift);
        this.#lift = more;
      }
      const lift = this.#lift;
      lift[i] = ((lift[a] as number) + (lift[b] as number)) / 2;
    }
    return i;
  }

  /** What lies round a point, or nothing where it can never go. */
  #fanOf(point: number): Fan | undefined {
    const triangles = this.#round[point] as number[];
    if (triangles.length === 0 || triangles.length > 40) return undefined;
    // An edge has two sides, so a point where three faces of different light meet can never go. That is every corner of every box.
    const corners = [
      ...new Set(triangles.map((t) => this.#cornerAt(t, point))),
    ];
    if (corners.length > 2) return undefined;
    const out = new Map<number, number>();
    const into = new Map<number, number>();
    for (const t of triangles) {
      const points = this.#pointsOf(t);
      const k = points.indexOf(point);
      const b = points[(k + 1) % 3] as number;
      const c = points[(k + 2) % 3] as number;
      if (out.has(b) || into.has(c)) return undefined;
      out.set(b, t);
      into.set(c, t);
    }
    const open =
      [...out.keys()].filter((b) => !into.has(b)).length +
      [...into.keys()].filter((c) => !out.has(c)).length;
    const isRim = open > 0;
    if (open > 2 || (isRim && this.#lockRim)) return undefined;
    return { triangles, out, into, corners, isRim };
  }

  /** Every corner that has to stay near the surface when a point goes: those at it, the middles of the edges that meet there, once for each side that looks different, and those that went before. */
  #watched(point: number, { triangles, corners }: Fan): number[] | undefined {
    const left = triangles.flatMap((t) => this.#held[t] ?? []);
    if (left.length > 1200) return undefined;
    const seen = new Set<number>();
    const middles: number[] = [];
    for (const t of triangles) {
      const three = this.#cornersOf(t);
      const k = this.#pointsOf(t).indexOf(point);
      const a = three[k] as number;
      for (const b of [three[(k + 1) % 3], three[(k + 2) % 3]] as number[]) {
        const edge = edgeOf(a, b);
        if (seen.has(edge)) continue;
        seen.add(edge);
        middles.push(this.#middle(a, b));
      }
    }
    return [...corners, ...middles, ...left];
  }

  /** The two neighbors along the rim or crease that a point lies on. None where it lies on no line, and nothing where it lies on several. */
  #lineEnds(
    point: number,
    { out, into, isRim, corners }: Fan,
  ): readonly number[] | undefined {
    if (!isRim && corners.length < 2) return [];
    const beside = new Set([...out.keys(), ...into.keys()]);
    const ends = [...beside].filter((x) => {
      const [a, b] = [out.get(x), into.get(x)];
      if (a === undefined || b === undefined) return true;
      return this.#cornerAt(a, point) !== this.#cornerAt(b, point);
    });
    return ends.length === 2 ? ends : undefined;
  }

  /** All points that ever lay on the line through `point`, if they stay near the edge from `to` to `end`. The surface alone would not show a hole that closes or a curve that is cut short. */
  #lineTo(
    point: number,
    corner: number,
    to: number,
    end: number,
    allowed: number,
  ): readonly number[] | undefined {
    const P = this.#corners.places;
    const at = (i: number): number => P[i] as number;
    const line = [
      corner,
      ...(this.#lines.get(edgeOf(point, to)) ?? []),
      ...(this.#lines.get(edgeOf(point, end)) ?? []),
    ];
    const a = (this.#spot[to] as number) * 3;
    const b = (this.#spot[end] as number) * 3;
    const ux = at(b) - at(a);
    const uy = at(b + 1) - at(a + 1);
    const uz = at(b + 2) - at(a + 2);
    const whole = ux * ux + uy * uy + uz * uz || 1;
    const isNear = line.every((c) => {
      const x = at(c * 3) - at(a);
      const y = at(c * 3 + 1) - at(a + 1);
      const z = at(c * 3 + 2) - at(a + 2);
      const share = (x * ux + y * uy + z * uz) / whole;
      const h = clamp(share);
      return Math.hypot(x - ux * h, y - uy * h, z - uz * h) <= allowed;
    });
    return isNear ? line : undefined;
  }

  /** What each corner at a point becomes when that moves to a neighbor, or nothing where light or color would jump. */
  #moves(
    point: number,
    to: number,
    fan: Fan,
    dead: readonly number[],
  ): ReadonlyMap<number, number> | undefined {
    const { rows } = this.#corners;
    const moves = new Map<number, number>();
    for (const t of dead) {
      const a = this.#cornerAt(t, point);
      const b = this.#cornerAt(t, to);
      if ((moves.get(a) ?? b) !== b || rows[a] !== rows[b]) return undefined;
      moves.set(a, b);
    }
    if (fan.triangles.length <= dead.length) return undefined;
    return fan.corners.every((corner) => moves.has(corner)) ? moves : undefined;
  }

  /** Whether a triangle may become another: neither turned over, nor folded, nor a needle. */
  #mayBecome(old: Three, now: Three): boolean {
    const { places, normals } = this.#corners;
    const [n0, n1] = [
      [0, 0, 0],
      [0, 0, 0],
    ];
    facingOf(places, ...old, n0);
    const long = facingOf(places, ...now, n1);
    const dot = (a: readonly number[], c: number): number =>
      (normals[c * 3] as number) * (a[0] as number) +
      (normals[c * 3 + 1] as number) * (a[1] as number) +
      (normals[c * 3 + 2] as number) * (a[2] as number);
    const turn =
      (n0[0] as number) * (n1[0] as number) +
      (n0[1] as number) * (n1[1] as number) +
      (n0[2] as number) * (n1[2] as number);
    if (long < 1e-9 || turn < 0.5) return false;
    let [faces, faced] = [0, 0];
    for (const c of now) faces += dot(n1, c);
    for (const c of old) faced += dot(n0, c);
    if (Math.abs(faces) < 1.2 && Math.abs(faces) < Math.abs(faced) - 0.3) {
      return false;
    }
    const [a, b, c] = now;
    const longest = Math.max(
      squared(places, a, b),
      squared(places, b, c),
      squared(places, c, a),
    );
    return (long * long) / longest >= 1e-7;
  }

  /** What becomes of the triangles round a point that moves to a neighbor. */
  #keptFor(
    fan: Fan,
    moves: ReadonlyMap<number, number>,
    dead: readonly number[],
  ): Way["kept"] | undefined {
    const kept: (readonly [number, Three])[] = [];
    for (const t of fan.triangles) {
      if (dead.includes(t)) continue;
      const old = this.#cornersOf(t);
      const [a, b, c] = old;
      const now: Three = [
        moves.get(a) ?? a,
        moves.get(b) ?? b,
        moves.get(c) ?? c,
      ];
      if (!this.#mayBecome(old, now)) return undefined;
      kept.push([t, now]);
    }
    return kept;
  }

  /** What it costs that these triangles stand for the watched corners, or nothing where that is more than `most`. */
  #priceOf(
    watched: readonly number[],
    kept: Way["kept"],
    allowed: Limits,
    most: number,
  ): Pick<Way, "homes" | "cost" | "off"> | undefined {
    const difference = new Difference(this.#corners, this.#lift);
    const homes: number[] = [];
    let [cost, off] = [0, 0];
    for (const s of watched) {
      let [least, home, far] = [NEVER, -1, 0];
      for (let k = 0; k < kept.length; k++) {
        const [, [a, b, c]] = kept[k] as Way["kept"][number];
        const takes = difference.of(s, a, b, c, allowed);
        if (takes >= least) continue;
        least = takes;
        home = k;
        far = difference.off;
      }
      cost = Math.max(cost, least);
      off = Math.max(off, far);
      if (cost > 1 || cost >= most) return undefined;
      homes.push(home);
    }
    return { homes, cost, off };
  }

  /** What it takes to move a point `to` a neighbor, or nothing where that is not allowed or costs as much as `most`. On a line, `end` is the neighbor on its other side. */
  #way(
    point: number,
    fan: Fan,
    { to, end }: { readonly to: number; readonly end: number | undefined },
    watched: readonly number[],
    allowed: Limits,
    most: number,
  ): Way | undefined {
    const first = fan.corners[0] as number;
    let line: Way["line"];
    if (end !== undefined) {
      const points = this.#lineTo(point, first, to, end, allowed.place);
      if (points === undefined) return undefined;
      line = { points, end };
    }
    const dead = [fan.out.get(to), fan.into.get(to)].filter(isThere);
    const moves = this.#moves(point, to, fan, dead);
    const kept = moves && this.#keptFor(fan, moves, dead);
    const price = kept && this.#priceOf(watched, kept, allowed, most);
    if (kept === undefined || price === undefined) return undefined;
    return { to, kept, ...price, dead, ...(line && { line }) };
  }

  /** The cheapest way to take a point away. */
  #bestWay(point: number, fan: Fan, allowed: Limits): Way | undefined {
    const watched = this.#watched(point, fan);
    if (watched === undefined) return undefined;
    const ends = this.#lineEnds(point, fan);
    if (ends === undefined) return undefined;
    let best: Way | undefined;
    // A point on a line may only move along it.
    for (const to of ends.length > 0 ? ends : fan.out.keys()) {
      const end = ends.find((other) => other !== to);
      const most = best?.cost ?? NEVER;
      best = this.#way(point, fan, { to, end }, watched, allowed, most) ?? best;
    }
    if (best !== undefined) this.#settle(point, best, watched);
    return best;
  }

  #settle(point: number, way: Way, watched: readonly number[]): void {
    const { to, kept, homes, line, dead, off } = way;
    for (const t of dead) {
      this.#gone[t] = 1;
      this.#held[t] = undefined;
      for (const other of this.#pointsOf(t)) {
        if (other === point) continue;
        const round = this.#round[other] as number[];
        round.splice(round.indexOf(t), 1);
      }
    }
    for (const [t, now] of kept) {
      this.#three.set(now, t * 3);
      this.#held[t] = undefined;
      (this.#round[to] as number[]).push(t);
    }
    for (const [i, s] of watched.entries()) {
      const [t] = kept[homes[i] as number] as Way["kept"][number];
      (this.#held[t] ??= []).push(s);
    }
    if (line !== undefined) {
      this.#lines.delete(edgeOf(point, line.end));
      this.#lines.delete(edgeOf(point, to));
      this.#lines.set(edgeOf(line.end, to), line.points);
    }
    this.#round[point] = [];
    this.worst = Math.max(this.worst, off);
    this.#mark(to, this.#stale);
  }

  /** Marks every point of the triangles round one. */
  #mark(point: number, marks: Uint8Array): void {
    for (const t of this.#round[point] as number[]) {
      for (const other of this.#pointsOf(t)) marks[other] = 1;
    }
  }

  /** Takes a point away if that is allowed, and gives the one it moved to. */
  #take(point: number, limits: Limits): number | undefined {
    const fan = this.#fanOf(point);
    if (fan === undefined) return undefined;
    // A rim may show the sky behind it, and a thin bar must keep its width, so both are held closer than the rest.
    const own =
      fan.isRim && limits.place > DOORSTEP.place
        ? limits.place * 0.25
        : limits.place;
    const wide = (this.#wide?.[point] ?? 0) * 0.1;
    const place = Math.max(DOORSTEP.place * 0.15, Math.min(own, wide));
    const before = this.#corners.count;
    const way = this.#bestWay(point, fan, { ...limits, place });
    if (way === undefined) this.#corners.count = before;
    return way?.to;
  }

  /** Thins to what is allowed, gently first. */
  thin(limits: Limits): void {
    this.#dropThin(limits.drop);
    for (const share of [0.15, 0.5, 1]) {
      const allowed = share === 1 ? limits : scaled(limits, share);
      this.#stale.fill(1);
      for (let pass = 0; pass < 24; pass++) {
        const { went, tried } = this.#pass(allowed);
        if (went < 1 || went < tried * 0.002) break;
      }
    }
  }

  /** Asks every point once that has to be looked at. Neighbors of one that went wait for the next pass. */
  #pass(allowed: Limits): { readonly went: number; readonly tried: number } {
    let [went, tried] = [0, 0];
    const busy = new Uint8Array(this.#points);
    for (let i = 0; i < this.#points; i++) {
      const isAlone = (this.#round[i] as number[]).length === 0;
      if (isAlone || busy[i] === 1 || this.#stale[i] === 0) continue;
      this.#stale[i] = 0;
      tried++;
      const to = this.#take(i, allowed);
      if (to === undefined) continue;
      went++;
      busy[i] = 1;
      this.#mark(to, busy);
    }
    for (let i = 0; i < this.#points; i++) {
      if (busy[i] === 1) this.#stale[i] = 1;
    }
    return { went, tried };
  }

  /** Measures how wide each separate piece looks from its broad side, and takes away those thinner than `least`, which are far under a pixel. */
  #dropThin(least: number): void {
    const wide = this.#widths();
    this.#wide ??= wide;
    if (least === 0) return;
    for (let t = 0; t < this.#gone.length; t++) {
      if (this.#gone[t] === 1) continue;
      if ((wide[this.#pointsOf(t)[0]] as number) >= least) continue;
      this.#gone[t] = 1;
      this.#held[t] = undefined;
    }
    for (const [i, round] of this.#round.entries()) {
      this.#round[i] = round.filter((t) => this.#gone[t] === 0);
    }
  }

  /** For every point, the area of its piece along its length: right for a strip, and up to four times too much for a closed bar, which only keeps it longer. */
  #widths(): Float32Array {
    const { places } = this.#corners;
    const joined = new Joined(this.#points);
    const live = [...this.#gone.keys()].filter((t) => this.#gone[t] === 0);
    for (const t of live) {
      const [a, b, c] = this.#pointsOf(t);
      joined.join(a, b);
      joined.join(b, c);
    }
    const areas = new Float64Array(this.#points);
    const boxes = new Map<number, Box>();
    const n = [0, 0, 0];
    for (const t of live) {
      const three = this.#cornersOf(t);
      const piece = joined.find(this.#point(three[0]));
      areas[piece] =
        (areas[piece] as number) + facingOf(places, ...three, n) / 2;
      const box = boxes.get(piece) ?? new Box();
      boxes.set(piece, box);
      for (const c of three) box.holdAll(places.subarray(c * 3, c * 3 + 3));
    }
    const wide = new Float32Array(this.#points);
    for (const [piece, box] of boxes) {
      const long = Math.hypot(...box.size(0));
      wide[piece] = (areas[piece] as number) / Math.max(1e-6, long);
    }
    return wide.map((_, i) => wide[joined.find(i)] as number);
  }

  /** What is left now, by group. */
  left(): Triangles {
    const left: Triangles = new Map();
    for (let t = 0; t < this.#gone.length; t++) {
      if (this.#gone[t] === 1) continue;
      const group = this.#group[t] as number;
      listIn(left, group).push(...this.#cornersOf(t));
    }
    return left;
  }
}

const isThere = (t: number | undefined): t is number => t !== undefined;
