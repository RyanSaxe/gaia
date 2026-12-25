// A shape on its way to a coarser one: its points, which corners share, and the
// triangles between them. What is far off is judged by points, and only the paint
// on it by corners.

import { Box } from "../../box.ts";
import type { Corners, Triangles } from "../corners.ts";
import { Joined, type Three, crossOf } from "../triangle.ts";
import { seenOf } from "./seen.ts";

/** Six colors of a ramp from dark to light, and whether it shines by itself. */
export interface Ramp {
  readonly colors: readonly (readonly [r: number, g: number, b: number])[];
  readonly glows: boolean;
}

export interface FarHow {
  /** Meters that may be lost. */
  readonly size: number;
  /** How many times stricter heights are kept, for paint that lies on the ground. */
  readonly flat: number;
  /** Whether open edges at the borders stay where they are, because a neighbor meets them. */
  readonly lockRim: boolean;
  /** Surface of the smallest piece that stays, in squares of `size`. A window's bar stays while it is most of a pixel wide. */
  readonly least: number;
  /** Whether things that lie apart may grow together, as the stones of a path do. */
  readonly gaps: boolean;
  /** The ramps in daylight, by which a slim thing tints what it lies on. */
  readonly ramps?: readonly (Ramp | undefined)[];
}

/** The same as the least surface, for a light, which is seen when it is much smaller. */
const GLOW = 0.3;
/** A piece narrower than this share of `size` is not seen. */
const NARROW = 0.12;
/** Points nearer to each other than half a millimeter are one. */
const GRAIN = 5e-4;

/** What has become of a triangle. */
const FATE = {
  stays: 0,
  /** Gone, and its paint goes to what stays. */
  merged: 1,
  /** Gone with all its paint. */
  lost: 2,
} as const;

export class Body {
  readonly corners: Corners;
  readonly how: FarHow;
  readonly count: number;
  /** Three corners a triangle and three points, which move, and its group. */
  readonly cornersOf: Int32Array;
  readonly pointsOf: Int32Array;
  readonly groups: Uint16Array;
  readonly isSeen: Uint8Array;
  readonly #fate: Uint8Array;
  /** The point of each corner, or -1 where no triangle uses it. */
  readonly pointOf: Int32Array;
  readonly points: number;
  /** Three numbers a point. Heights are stretched by `flat`. */
  readonly places: Float64Array;
  readonly #joined: Joined;
  /** The surface of each connected piece, by the point that stands for it. */
  readonly areas: Float64Array;
  readonly #boxes = new Map<number, Box>();
  readonly #shines: Uint8Array;

  constructor(corners: Corners, triangles: Triangles, how: FarHow) {
    this.corners = corners;
    this.how = how;
    const lists = [...triangles];
    this.cornersOf = Int32Array.from(lists.flatMap(([, list]) => list));
    this.count = this.cornersOf.length / 3;
    this.groups = new Uint16Array(this.count);
    let first = 0;
    for (const [group, list] of lists) {
      this.groups.fill(group, first, first + list.length / 3);
      first += list.length / 3;
    }
    this.isSeen = seenOf(corners.places, this.cornersOf, how.size);
    this.#fate = Uint8Array.from(this.isSeen, (is) =>
      is === 1 ? FATE.stays : FATE.lost,
    );
    const { pointOf, places } = this.#pointsIn();
    this.pointOf = pointOf;
    this.places = places;
    this.points = places.length / 3;
    this.pointsOf = this.cornersOf.map((c) => pointOf[c] as number);
    this.#joined = new Joined(this.points);
    this.#join();
    this.areas = new Float64Array(this.points);
    this.#measure();
    this.#shines = new Uint8Array(this.points);
    for (let t = 0; t < this.count; t++) {
      if (how.ramps?.[this.rowOf(t)]?.glows === true) {
        this.#shines[this.piece(t)] = 1;
      }
      const [a, b, c] = this.three(t);
      const isFlat = a === b || b === c || a === c;
      if (this.isSeen[t] === 1 && isFlat) this.#fate[t] = FATE.merged;
    }
  }

  #pointsIn(): { readonly pointOf: Int32Array; readonly places: Float64Array } {
    const { places: P, count } = this.corners;
    const { flat } = this.how;
    const known = new Map<string, number>();
    const pointOf = new Int32Array(count).fill(-1);
    const places: number[] = [];
    for (const c of this.cornersOf) {
      if ((pointOf[c] as number) >= 0) continue;
      const x = P[c * 3] as number;
      const y = P[c * 3 + 1] as number;
      const z = P[c * 3 + 2] as number;
      const key = `${Math.round(x / GRAIN)},${Math.round((y / GRAIN) * flat)},${Math.round(z / GRAIN)}`;
      let point = known.get(key);
      if (point === undefined) {
        point = known.size;
        known.set(key, point);
        places.push(x, y * flat, z);
      }
      pointOf[c] = point;
    }
    return { pointOf, places: Float64Array.from(places) };
  }

  /** Joins the points of all that is seen into pieces. The two sides of a sheet that was pressed before are still one. */
  #join(): void {
    const { sewn } = this.corners;
    for (let t = 0; t < this.count; t++) {
      if (this.isSeen[t] === 0) continue;
      const [a, b, c] = this.three(t);
      this.#joined.join(a, b);
      this.#joined.join(b, c);
      for (let k = 0; k < 3; k++) {
        const other = sewn.get(this.corner(t, k));
        const point = other === undefined ? -1 : (this.pointOf[other] ?? -1);
        if (point >= 0) this.#joined.join(this.point(t, k), point);
      }
    }
  }

  #measure(): void {
    const n = [0, 0, 0];
    for (let t = 0; t < this.count; t++) {
      if (this.isSeen[t] === 0) continue;
      const piece = this.piece(t);
      this.areas[piece] = this.areaOf(piece) + this.cross(t, n) / 2;
      const box = this.#boxes.get(piece) ?? new Box();
      this.#boxes.set(piece, box);
      for (const p of this.three(t)) {
        box.holdAll(this.places.subarray(p * 3, p * 3 + 3));
      }
    }
  }

  corner(t: number, k: number): number {
    return this.cornersOf[t * 3 + k] as number;
  }

  point(t: number, k: number): number {
    return this.pointsOf[t * 3 + k] as number;
  }

  three(t: number): Three {
    return [this.point(t, 0), this.point(t, 1), this.point(t, 2)];
  }

  stays(t: number): boolean {
    return this.#fate[t] === FATE.stays;
  }

  /** The triangles that stay. */
  get live(): number[] {
    return [...this.#fate.keys()].filter((t) => this.stays(t));
  }

  isLost(t: number): boolean {
    return this.#fate[t] === FATE.lost;
  }

  rowOf(t: number): number {
    return this.corners.rows[this.corner(t, 0)] as number;
  }

  /** Takes a triangle away and leaves its paint to what stays. */
  merge(t: number): void {
    this.#fate[t] = FATE.merged;
  }

  /** Takes a triangle away with all its paint. */
  lose(t: number): void {
    this.#fate[t] = FATE.lost;
  }

  /** Puts point `to` in the place of `from` in a triangle, and says how many of its points that now is. */
  replace(t: number, from: number, to: number): number {
    let has = 0;
    for (let k = t * 3; k < t * 3 + 3; k++) {
      if (this.pointsOf[k] === from) this.pointsOf[k] = to;
      if (this.pointsOf[k] === to) has++;
    }
    return has;
  }

  /** What a triangle looks like: its group and its ramp. */
  look(t: number): number {
    return (this.groups[t] as number) * 256 + this.rowOf(t);
  }

  /** The normal of a triangle as it lies now, as long as twice its area. */
  cross(t: number, out: number[]): number {
    const at = this.pointsOf;
    return crossOf(
      this.places,
      at[t * 3] as number,
      at[t * 3 + 1] as number,
      at[t * 3 + 2] as number,
      out,
    );
  }

  /** The same if one of its points lay elsewhere. */
  crossIf(
    t: number,
    point: number,
    place: readonly number[],
    out: number[],
  ): number {
    const { places } = this;
    const o = point * 3;
    const [x, y, z] = [places[o], places[o + 1], places[o + 2]] as number[];
    places.set(place, o);
    const twice = this.cross(t, out);
    places[o] = x as number;
    places[o + 1] = y as number;
    places[o + 2] = z as number;
    return twice;
  }

  /** The piece that a point belonged to when the shape came. */
  pieceAt(point: number): number {
    return this.#joined.find(point);
  }

  /** The same for a triangle, by the point it began with. */
  piece(t: number): number {
    return this.pieceAt(this.pointOf[this.corner(t, 0)] as number);
  }

  areaOf(piece: number): number {
    return this.areas[piece] as number;
  }

  get pieces(): Iterable<number> {
    return this.#boxes.keys();
  }

  /** How wide a piece looks along its length. */
  widthOf(piece: number): number {
    const box = this.#boxes.get(piece) as Box;
    return this.areaOf(piece) / Math.hypot(...box.size(0));
  }

  /** Whether a piece is too small to be seen. */
  isSmall(piece: number): boolean {
    const { gaps, size, least } = this.how;
    if (gaps) return false;
    const most = this.#shines[piece] === 1 ? GLOW : least;
    return (
      this.areaOf(piece) < most * size * size ||
      this.widthOf(piece) < size * NARROW
    );
  }
}
