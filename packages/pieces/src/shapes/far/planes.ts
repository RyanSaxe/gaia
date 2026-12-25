// What every point of a shape is held by: the planes round it, and at open or
// painted edges a plane that stands on the edge. A sum of planes is ten numbers,
// and says for any place how far it lies from all of them, squared, by their size.

import { Box } from "../../box.ts";
import { edgeOf } from "../triangle.ts";
import type { Body } from "./body.ts";

/** Numbers of a sum of planes. */
export const PER_POINT = 10;

/** An edge as it was met: a triangle at it and how that faces, how many there are, and whether two of them are the two sides of a sheet. */
interface Edge {
  readonly triangle: number;
  readonly n: readonly [x: number, y: number, z: number];
  readonly from: number;
  readonly to: number;
  count: number;
  isFold: boolean;
}

/** An edge between two paints is held like an open one, by half. */
const PAINTED = 9;

/** How far a place lies from a sum of planes. */
export const costAt = (
  q: ArrayLike<number>,
  x: number,
  y: number,
  z: number,
): number =>
  Math.max(
    0,
    (q[0] as number) * x * x +
      2 * (q[1] as number) * x * y +
      2 * (q[2] as number) * x * z +
      2 * (q[3] as number) * x +
      (q[4] as number) * y * y +
      2 * (q[5] as number) * y * z +
      2 * (q[6] as number) * y +
      (q[7] as number) * z * z +
      2 * (q[8] as number) * z +
      (q[9] as number),
  );

export class Planes {
  readonly #body: Body;
  readonly sums: Float64Array;
  /** The triangles at each point. */
  readonly round: number[][];
  /** Points that may not move. */
  readonly isLocked: Uint8Array;
  readonly #edges = new Map<number, Edge>();

  constructor(body: Body) {
    this.#body = body;
    this.sums = new Float64Array(body.points * PER_POINT);
    this.round = Array.from({ length: body.points }, () => []);
    this.isLocked = new Uint8Array(body.points);
    for (let t = 0; t < body.count; t++) if (body.stays(t)) this.#meet(t);
    this.#freeHidden();
    this.#holdEdges();
  }

  /** Every edge, by its two ends. */
  get edges(): Iterable<number> {
    return this.#edges.keys();
  }

  #at(point: number, a: number): number {
    return this.#body.places[point * 3 + a] as number;
  }

  #hold(
    point: number,
    a: number,
    b: number,
    c: number,
    d: number,
    w: number,
  ): void {
    const o = point * PER_POINT;
    const add = (k: number, v: number): void => {
      this.sums[o + k] = (this.sums[o + k] as number) + v;
    };
    add(0, w * a * a);
    add(1, w * a * b);
    add(2, w * a * c);
    add(3, w * a * d);
    add(4, w * b * b);
    add(5, w * b * c);
    add(6, w * b * d);
    add(7, w * c * c);
    add(8, w * c * d);
    add(9, w * d * d);
  }

  #meet(t: number): void {
    const body = this.#body;
    const n = [0, 0, 0];
    const l = body.cross(t, n);
    if (l < 1e-12) {
      body.merge(t);
      return;
    }
    const [x, y, z] = n.map((v) => v / l) as [number, number, number];
    const three = body.three(t);
    const [a, b, c] = three;
    const d = -(x * this.#at(a, 0) + y * this.#at(a, 1) + z * this.#at(a, 2));
    for (const point of three) {
      this.#hold(point, x, y, z, d, l / 6);
      (this.round[point] as number[]).push(t);
    }
    for (const [from, to] of [
      [a, b],
      [b, c],
      [c, a],
    ] as const) {
      const key = edgeOf(from, to);
      const edge = this.#edges.get(key);
      if (edge === undefined) {
        const own = { triangle: t, n: [x, y, z] as const, from, to };
        this.#edges.set(key, { ...own, count: 1, isFold: false });
        continue;
      }
      edge.count++;
      const [ex, ey, ez] = edge.n;
      const faces = x * ex + y * ey + z * ez;
      edge.isFold = edge.count === 2 && faces < -0.9;
      if (body.look(edge.triangle) !== body.look(t)) edge.count = PAINTED;
    }
  }

  /** An edge that is open only because what lay behind it cannot be seen may move. Held there, a bar would sink into the pane behind it. */
  #freeHidden(): void {
    const body = this.#body;
    for (let t = 0; t < body.count; t++) {
      if (body.isSeen[t] === 1) continue;
      const [a, b, c] = body.three(t);
      for (const key of [edgeOf(a, b), edgeOf(b, c), edgeOf(c, a)]) {
        const edge = this.#edges.get(key);
        if (edge === undefined) continue;
        edge.count++;
        edge.isFold = false;
      }
    }
  }

  /** Whether a point lies where a square of the land meets the next one. */
  #borders(): (point: number) => boolean {
    const { points } = this.#body;
    const box = new Box();
    for (let i = 0; i < points; i++) {
      box.hold(this.#at(i, 0), 0, this.#at(i, 2));
    }
    const { low, high } = box;
    return (point) =>
      ([0, 2] as const).some((a) => {
        const v = this.#at(point, a);
        return v - low[a] < 0.02 || high[a] - v < 0.02;
      });
  }

  #holdEdges(): void {
    const { lockRim } = this.#body.how;
    const isBorder = lockRim ? this.#borders() : (): boolean => false;
    for (const edge of this.#edges.values()) {
      const { count, from, to, isFold } = edge;
      const isOpen = count === 1;
      if (isOpen && isBorder(from) && isBorder(to)) {
        this.isLocked[from] = 1;
        this.isLocked[to] = 1;
      } else if (isOpen || isFold) this.#holdEdge(edge, 1);
      else if (count >= PAINTED) this.#holdEdge(edge, 0.5);
    }
  }

  /** Holds the ends of an edge by a plane that stands on it. */
  #holdEdge({ n, from, to }: Edge, share: number): void {
    const [x, y, z] = n;
    const ex = this.#at(to, 0) - this.#at(from, 0);
    const ey = this.#at(to, 1) - this.#at(from, 1);
    const ez = this.#at(to, 2) - this.#at(from, 2);
    const [a, b, c] = [y * ez - z * ey, z * ex - x * ez, x * ey - y * ex];
    const l = Math.hypot(a, b, c) || 1;
    const [px, py, pz] = [a / l, b / l, c / l];
    const w = (l * this.#body.how.size * share) / 2;
    const d = -(
      px * this.#at(from, 0) +
      py * this.#at(from, 1) +
      pz * this.#at(from, 2)
    );
    this.#hold(from, px, py, pz, d, w);
    this.#hold(to, px, py, pz, d, w);
  }
}
