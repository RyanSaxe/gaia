// A net of triangles that follows a stone's own planes. Every edge is cut by a
// narrow plane first, so each rim has a line of points on either side of it and no
// triangle ever crosses one. A long side is halved wherever it is longer than the
// net's step, by its own length alone, so neighbors always split the same way and
// no gap can open.

import { type Vec3, add, distance, dot, scale, unit } from "@gaia/numbers";
import { type Plane, type Stone, facets } from "./stone.ts";
import { type Known, looksOf, wear } from "./worn.ts";

interface Net {
  readonly points: readonly Vec3[];
  readonly index: readonly number[];
}

/** Of two planes that meet, each edge belongs to one. */
const isFirst = (a: Vec3, b: Vec3): boolean =>
  a[0] < b[0] || (a[0] === b[0] && a[2] < b[2]);

/** The narrow planes that cut a stone's edges. */
function rimsOf(k: Known): Plane[] {
  const { s, r } = k;
  const steps = new Map(looksOf(s).map((l, i) => [s.planes[i]?.n, l.step]));
  const wide = wear(k) * 0.8;
  /** How alike two planes may face before their edge is none. One where the value changes always counts. */
  const mostAlike = (a: Vec3, b: Vec3): number => {
    if (steps.get(a) !== steps.get(b)) return 0.995;
    return r < 0.45 ? 0.8 : 0.93;
  };
  const isEdge = (n: Vec3, o: Vec3): boolean => {
    const alike = dot(o, n);
    return alike <= mostAlike(o, n) && alike >= -0.9 && isFirst(n, o);
  };
  return facets(s).flatMap(({ n, points }) =>
    points.flatMap((p, i) => {
      const m = scale(add(p, points[(i + 1) % points.length] as Vec3), 0.5);
      return s.planes
        .filter(
          (o) =>
            o.n !== n && Math.abs(dot(o.n, m) - o.d) <= 1e-4 && isEdge(n, o.n),
        )
        .map((o) => {
          const rim = unit(add(n, o.n));
          const deep = wide * Math.sqrt((1 - dot(o.n, n)) / 2);
          return { n: rim, d: dot(rim, m) - deep };
        });
    }),
  );
}

/** Points that are shared by whoever asks for the same place, and the triangles between them. */
class Weaving {
  readonly points: Vec3[] = [];
  readonly index: number[] = [];
  readonly #step: number;
  readonly #ids = new Map<string, number>();
  readonly #halves = new Map<number, number>();

  constructor(step: number) {
    this.#step = step;
  }

  id(p: Vec3): number {
    const key = p.map((x) => Math.round(x * 4e3)).join(",");
    const had = this.#ids.get(key);
    if (had !== undefined) return had;
    this.#ids.set(key, this.points.length);
    return this.points.push(p) - 1;
  }

  #middle(i: number, j: number): number {
    const key = Math.min(i, j) * 1048576 + Math.max(i, j);
    const had = this.#halves.get(key);
    if (had !== undefined) return had;
    this.#halves.set(key, this.points.length);
    const [p, q] = [this.points[i] as Vec3, this.points[j] as Vec3];
    return this.points.push(scale(add(p, q), 0.5)) - 1;
  }

  /** Lays a triangle, halved at its longest side until none is longer than the step. */
  lay(x: number, y: number, z: number, deep = 0): void {
    if (x === y || y === z || z === x) return;
    const [p, q, r] = [x, y, z].map((i) => this.points[i]) as [
      Vec3,
      Vec3,
      Vec3,
    ];
    const [a, b, c] = [distance(p, q), distance(q, r), distance(r, p)];
    const most = Math.max(a, b, c);
    if (most <= this.#step || deep > 14) {
      this.index.push(x, y, z);
      return;
    }
    if (most === a) this.#halve(x, y, z, deep);
    else if (most === b) this.#halve(y, z, x, deep);
    else this.#halve(z, x, y, deep);
  }

  #halve(i: number, j: number, l: number, deep: number): void {
    const m = this.#middle(i, j);
    this.lay(i, m, l, deep + 1);
    this.lay(m, j, l, deep + 1);
  }
}

export function netOf(k: Known, step: number): Net {
  const { s } = k;
  const weaving = new Weaving(step);
  const cut: Stone = { ...s, planes: [...s.planes, ...rimsOf(k)] };
  for (const { points, middle } of facets(cut)) {
    const ids = points.map((p) => weaving.id(p));
    const [first] = ids as [number, ...number[]];
    // A facet of few corners is a fan from one of them, and a round one from its middle.
    const isFew = ids.length < 5;
    const from = isFew ? first : weaving.id(middle);
    const fan = isFew ? ids.slice(1, -1) : ids;
    for (const [i, a] of fan.entries()) {
      const next = isFew ? ids[i + 2] : ids[(i + 1) % ids.length];
      weaving.lay(from, a, next as number);
    }
  }
  return { points: weaving.points, index: weaving.index };
}
