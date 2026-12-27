// The strokes of a painting as the chip reads them, each with the moment it begins and
// ends. They lie in a ring: what is laid makes room for what comes, so that a painting
// may take as many as it wants.

import { type Point, apart } from "../hand/lines.ts";
import type { Stroke } from "../hand/stroke.ts";
import { ACROSS, STROKE_TEXELS } from "./shaders.ts";

/** Strokes for which there is room, and points for each of them. */
export const MOST = 2600;
const POINTS = 14;
const rowsFor = (texels: number): number => Math.ceil(texels / ACROSS);
export const ROWS = {
  strokes: rowsFor(MOST * STROKE_TEXELS),
  points: rowsFor(MOST * POINTS),
} as const;

/** When the brush is on the canvas, in seconds of the clock. */
export interface Moment {
  readonly begins: number;
  readonly ends: number;
}
/** Rows of a picture that have changed. */
export interface Rows {
  readonly from: number;
  readonly values: Float32Array;
}

/** Rows that were written to since the chip got them. */
class Changed {
  readonly #values: Float32Array;
  #from = Infinity;
  #to = 0;

  constructor(rows: number) {
    this.#values = new Float32Array(rows * ACROSS * 4);
  }
  set(texel: number, numbers: readonly number[]): void {
    this.#values.set(numbers, texel * 4);
    this.#from = Math.min(this.#from, Math.floor(texel / ACROSS));
    this.#to = Math.max(
      this.#to,
      rowsFor(texel + Math.ceil(numbers.length / 4)),
    );
  }
  take(): Rows | undefined {
    const [from, to] = [this.#from, this.#to];
    if (from >= to) return undefined;
    this.#from = Infinity;
    this.#to = 0;
    const row = ACROSS * 4;
    return { from, values: this.#values.subarray(from * row, to * row) };
  }
}

/** The tool as the chip knows it. */
const toolOf = ({ tool, isFlat, isPlane }: Stroke): number =>
  (tool === "pencil" ? 1 : 0) + (isFlat ? 2 : 0) + (isPlane ? 4 : 0);

export class Notes {
  readonly strokes = new Changed(ROWS.strokes);
  readonly points = new Changed(ROWS.points);
  readonly #begins = new Float64Array(MOST);
  readonly #ends = new Float64Array(MOST);
  readonly #dips = new Int32Array(MOST);
  /** How many strokes there were by now, laid ones included. */
  count = 0;
  /** The first of them that still has its place in the ring. */
  #oldest = 0;
  #point = 0;
  /** The seconds of the slowest stroke. */
  #longest = 0;

  begins(stroke: number): number {
    return this.#begins[stroke % MOST] as number;
  }
  /** Every stroke ends after the one before it. */
  ends(stroke: number): number {
    return stroke < 0 ? 0 : (this.#ends[stroke % MOST] as number);
  }
  /** Which brush load a stroke belongs to (0 for pencil or ungrouped ground). */
  dip(stroke: number): number {
    return stroke < 0 ? 0 : (this.#dips[stroke % MOST] as number);
  }

  /** Writes a stroke down. The oldest one is forgotten for it if the ring is full. */
  add(stroke: Stroke, { begins, ends }: Moment): void {
    const { way, width, seed, load, dry, pick, body, wet } = stroke;
    const start = this.#roomFor(way.length);
    let length = 0;
    way.forEach((point, i) => {
      if (i > 0) length += apart(way[i - 1] as Point, point);
      this.points.set(start + i, [...point, length, 0]);
    });
    const pad = width * 0.68 + 3;
    const xs = way.map(([x]) => x);
    const ys = way.map(([, y]) => y);
    const slot = this.count % MOST;
    this.strokes.set(slot * STROKE_TEXELS, [
      Math.min(...xs) - pad,
      Math.min(...ys) - pad,
      Math.max(...xs) + pad,
      Math.max(...ys) + pad,
      start,
      way.length,
      width,
      seed,
      begins,
      ends,
      load,
      dry,
      pick,
      body,
      wet,
      toolOf(stroke),
      ...stroke.from,
      1,
      ...stroke.to,
      1,
    ]);
    this.#begins[slot] = begins;
    this.#ends[slot] = ends;
    this.#dips[slot] = stroke.dip;
    this.#longest = Math.max(this.#longest, ends - begins);
    this.count++;
    this.#oldest = Math.max(this.#oldest, this.count - MOST);
  }
  /** The points of a stroke lie side by side. */
  #roomFor(points: number): number {
    const all = MOST * POINTS;
    const start = this.#point + points > all ? 0 : this.#point;
    this.#point = start + points;
    return start;
  }

  /** The strokes that are on the canvas some time between two moments, among the first `most`. */
  between(
    from: number,
    to: number,
    most: number,
  ): [first: number, end: number] {
    const first = this.#firstThat((i) => this.ends(i) > from, most);
    const end = this.#firstThat(
      (i) => this.ends(i) >= to + this.#longest,
      most,
    );
    return [first, Math.max(first, end)];
  }
  #firstThat(is: (stroke: number) => boolean, most: number): number {
    let from = this.#oldest;
    let to = most;
    while (from < to) {
      const middle = (from + to) >> 1;
      if (is(middle)) to = middle;
      else from = middle + 1;
    }
    return from;
  }
}
