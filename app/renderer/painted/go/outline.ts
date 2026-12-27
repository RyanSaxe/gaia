// What one sees of a landmark, as a click asks for it: the small cells of space in which
// something of it is drawn. The walls one walks round end far below its towers, and it is
// seldom as wide above as it is at its foot.

import type { Vec3 } from "@gaia/numbers";
import { type Look, type Shape, placesOf } from "@gaia/pieces";
import { type Stones, facesIn } from "../walk/stones.ts";

/** Meters along a cell. */
const CELL = 0.5;
/** Meters between two points of a face that are looked at. */
const CLOSE = 0.4;
/** How far, in meters, the drawn level may stray from what was painted. It has some thousand faces, and the finest a hundred thousand. */
const ROUGH = 0.6;
/** How much is done in one slice, in corners of faces: about a millisecond. */
const SLICE = 3000;

/** A line of sight in the landmark's own turn and meters. */
export interface Sightline {
  readonly at: Vec3;
  readonly by: Vec3;
}

function roughOnes({ shapes }: Look): readonly Shape[] {
  const errors = shapes.map(({ error = 0 }) => error);
  const most = Math.max(...errors.filter((error) => error <= ROUGH));
  return shapes.filter((_, i) => errors[i] === most);
}

export class Outline {
  readonly #from: Vec3;
  readonly #count: Vec3;
  /** One bit for each cell. */
  readonly #cells: Uint8Array;

  private constructor({ low, high }: Look) {
    const along = (axis: 0 | 1 | 2): number =>
      Math.floor((high[axis] - low[axis]) / CELL) + 1;
    this.#from = low;
    this.#count = [along(0), along(1), along(2)];
    const [x, y, z] = this.#count;
    this.#cells = new Uint8Array(Math.ceil((x * y * z) / 8));
  }

  /** Finds out where something of a look is drawn, with a rest after each slice, as somebody may be walking. */
  static *of(look: Look): Generator<void, Outline> {
    const outline = new Outline(look);
    for (const shape of roughOnes(look)) {
      yield* outline.#holdFaces(
        facesIn({ shapes: [shape], pools: look.pools }),
      );
    }
    // The crown of a tree house is painted with marks alone.
    const crown = look.bags.canopy;
    const marks = crown?.far ?? crown?.near;
    if (marks) for (const [x, y, z] of placesOf(marks)) outline.#hold(x, y, z);
    return outline;
  }

  /** How far along a line of sight one meets it, between two distances, or so many meters beside it. An eye inside looks past what is round it, so an arch overhead never catches a click that is meant for the lawn. */
  metBy(
    { at, by }: Sightline,
    { near, far, more }: { near: number; far: number; more: number },
  ): number {
    const step = CELL / 2 / Math.hypot(...by);
    const from = Math.max(0, near);
    let isInside = from === 0 && this.#isNear(at, more);
    for (let t = from; t <= far; t += step) {
      const isMet = this.#isNear(
        [at[0] + t * by[0], at[1] + t * by[1], at[2] + t * by[2]],
        more,
      );
      if (isMet && !isInside) return t;
      isInside &&= isMet;
    }
    return Infinity;
  }

  #isNear([x, y, z]: Vec3, more: number): boolean {
    if (this.#has(x, y, z)) return true;
    return (
      more > 0 &&
      (this.#has(x + more, y, z) ||
        this.#has(x - more, y, z) ||
        this.#has(x, y - more, z) ||
        this.#has(x, y, z + more) ||
        this.#has(x, y, z - more))
    );
  }

  /** The number of the cell at a place, or -1 beside all of them. */
  #cellAt(x: number, y: number, z: number): number {
    const [i, j, k] = [
      Math.floor((x - this.#from[0]) / CELL),
      Math.floor((y - this.#from[1]) / CELL),
      Math.floor((z - this.#from[2]) / CELL),
    ];
    const [wide, high, deep] = this.#count;
    if (i < 0 || j < 0 || k < 0 || i >= wide || j >= high || k >= deep) {
      return -1;
    }
    return (k * high + j) * wide + i;
  }
  #has(x: number, y: number, z: number): boolean {
    const cell = this.#cellAt(x, y, z);
    return (
      cell >= 0 && ((this.#cells[cell >> 3] as number) & (1 << (cell & 7))) > 0
    );
  }
  #hold(x: number, y: number, z: number): void {
    const cell = this.#cellAt(x, y, z);
    if (cell < 0) return;
    const byte = cell >> 3;
    this.#cells[byte] = (this.#cells[byte] as number) | (1 << (cell & 7));
  }
  /** Holds every corner, and points all over the faces that are larger than a cell. */
  *#holdFaces({ corners, triangles }: Stones): Generator<void, void> {
    const at = (c: number, axis: number): number => corners[c + axis] as number;
    for (let c = 0; c < corners.length; c += 3) {
      this.#hold(at(c, 0), at(c, 1), at(c, 2));
    }
    for (let t = 0; t < triangles.length; t += 3) {
      if (t % SLICE === 0) yield;
      const p = 3 * (triangles[t] as number);
      const q = 3 * (triangles[t + 1] as number);
      const r = 3 * (triangles[t + 2] as number);
      const long = Math.max(
        Math.abs(at(q, 0) - at(p, 0)),
        Math.abs(at(q, 1) - at(p, 1)),
        Math.abs(at(q, 2) - at(p, 2)),
        Math.abs(at(r, 0) - at(p, 0)),
        Math.abs(at(r, 1) - at(p, 1)),
        Math.abs(at(r, 2) - at(p, 2)),
      );
      const n = Math.ceil(long / CLOSE);
      const points = n > 1 ? (n + 1) ** 2 : 0;
      for (let k = 0; k < points; k++) {
        const [i, j] = [k % (n + 1), Math.floor(k / (n + 1))];
        if (i + j > n) continue;
        const [f, g] = [i / n, j / n];
        const along = (axis: number): number =>
          at(p, axis) * (1 - f - g) + at(q, axis) * f + at(r, axis) * g;
        this.#hold(along(0), along(1), along(2));
      }
    }
  }
}
