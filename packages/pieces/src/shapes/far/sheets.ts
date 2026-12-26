// Cloth, boards and leaves of metal: a piece whose two sides lie close behind each
// other. Pressed flat, one side in the light and one in the shade must both stay,
// or a sheet on the line would be dark.

import type { Vec3 } from "@gaia/numbers";
import { listIn } from "../../lists.ts";
import type { Body } from "./body.ts";

/** Meters between the two sides of a thing that has no thickness left. */
const THIN = 0.012;
/** A piece of more triangles than this is no sheet. */
const MOST = 600;

/** A triangle's normal and area. */
type Facet = readonly [x: number, y: number, z: number, area: number];
/** What lies behind a corner of the front: a triangle there, which of its corners is nearest, and how far behind that lies. */
type Behind = readonly [triangle: number, corner: number, off: number];

interface Sheet {
  readonly front: readonly number[];
  readonly rest: readonly number[];
  /** For each triangle of the front what lies behind its three corners. */
  readonly pairs: readonly (readonly (Behind | undefined)[])[];
}

/** The other side of a triangle of the front: for its corners what was painted behind them, and how far to go there. */
export interface Back {
  readonly triangle: number;
  readonly corners: readonly {
    readonly triangle: number;
    readonly corner: number;
    readonly go: Vec3;
  }[];
}

const FRONT = 1;
const REST = 2;

export class Sheets {
  readonly #body: Body;
  /** Which side of a sheet a triangle was on when it came. A sheet keeps its sides: with its folds pressed out one runs into the other. */
  readonly #side: Uint8Array;

  constructor(body: Body) {
    this.#body = body;
    this.#side = new Uint8Array(body.count);
    const facets = this.#facets();
    for (const { front, rest } of this.#find(facets, () => THIN)) {
      for (const t of front) this.#side[t] = FRONT;
      for (const t of rest) this.#side[t] = REST;
    }
  }

  #facets(): ReadonlyMap<number, Facet> {
    const body = this.#body;
    const facets = new Map<number, Facet>();
    const n = [0, 0, 0];
    for (let t = 0; t < body.count; t++) {
      if (!body.stays(t)) continue;
      const long = body.cross(t, n);
      if (long < 1e-9) continue;
      const [x, y, z] = n as [number, number, number];
      facets.set(t, [x / long, y / long, z / long, long / 2]);
    }
    return facets;
  }

  /** All pieces that are sheets: what is behind their front lies within `near` of it. */
  #find(
    facets: ReadonlyMap<number, Facet>,
    near: (triangle: number) => number,
  ): Sheet[] {
    const pieces = new Map<number, number[]>();
    for (const t of facets.keys()) {
      const piece = this.#body.piece(t);
      listIn(pieces, piece).push(t);
    }
    return [...pieces.values()]
      .filter((list) => list.length <= MOST)
      .flatMap((list) => {
        const limit = near(list[0] as number);
        const sheet = new Sides(this.#body, facets, list, this.#side);
        return sheet.sheet(limit) ?? [];
      });
  }

  /** Lets only the front of every sheet keep its triangles, and gives the other side the same ones. Cut each in its own way, they would run through one another, and the light side would show through the dark one. */
  press(): Back[] {
    const body = this.#body;
    const { size } = body.how;
    const facets = this.#facets();
    const near = (t: number): number => (this.#side[t] === 0 ? THIN : size);
    return this.#find(facets, near).flatMap(({ front, rest, pairs }) => {
      const ways = this.#waysBehind(facets, front, pairs);
      for (const t of rest) body.merge(t);
      return front.flatMap((t, i): Back[] => {
        const behind = (pairs[i] ?? []).filter((pair) => pair !== undefined);
        if (behind.length < 3) return [];
        const corners = behind.map(([triangle, corner], k) => ({
          triangle,
          corner,
          go: ways.get(body.point(t, k)) as Vec3,
        }));
        return [{ triangle: t, corners }];
      });
    });
  }

  /** From each point of a front the way to the other side, as far as that is thick. */
  #waysBehind(
    facets: ReadonlyMap<number, Facet>,
    front: readonly number[],
    pairs: Sheet["pairs"],
  ): ReadonlyMap<number, Vec3> {
    const sums = new Map<number, [number, number, number, number]>();
    for (const [i, t] of front.entries()) {
      const [x, y, z, area] = facets.get(t) as Facet;
      for (let k = 0; k < 3; k++) {
        const point = this.#body.point(t, k);
        const sum = sums.get(point) ?? [0, 0, 0, 0.008];
        sums.set(point, sum);
        sum[0] -= x * area;
        sum[1] -= y * area;
        sum[2] -= z * area;
        const off = pairs[i]?.[k]?.[2] ?? 0;
        sum[3] = Math.max(sum[3], Math.min(THIN, off));
      }
    }
    return new Map(
      [...sums].map(([point, [x, y, z, thick]]) => {
        const by = thick / (Math.hypot(x, y, z) || 1);
        return [point, [x * by, y * by, z * by]] as const;
      }),
    );
  }
}

/** The two sides of one piece, if it is a sheet. */
class Sides {
  readonly #body: Body;
  readonly #facets: ReadonlyMap<number, Facet>;
  readonly #list: readonly number[];
  readonly #front: readonly number[];
  readonly #rest: readonly number[];

  constructor(
    body: Body,
    facets: ReadonlyMap<number, Facet>,
    list: readonly number[],
    side: Uint8Array,
  ) {
    this.#body = body;
    this.#facets = facets;
    this.#list = list;
    this.#front = this.#stretches(side).reduce((a, b) =>
      this.#area(b) > this.#area(a) ? b : a,
    );
    const front = new Set(this.#front);
    this.#rest = list.filter((t) => !front.has(t));
  }

  #facet(t: number): Facet {
    return this.#facets.get(t) as Facet;
  }

  #area(list: readonly number[]): number {
    return list.reduce((sum, t) => sum + this.#facet(t)[3], 0);
  }

  #facing(t: number, u: number): number {
    const [a, b] = [this.#facet(t), this.#facet(u)];
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  }

  /** Stretches of triangles that face about one way from each to the next. What was a side before is one. */
  #stretches(side: Uint8Array): readonly (readonly number[])[] {
    const list = this.#list;
    const stretches = [FRONT, REST]
      .map((k) => list.filter((t) => side[t] === k))
      .filter((stretch) => stretch.length > 0);
    const taken = new Set(stretches.flat());
    const at = new Map<number, number[]>();
    for (const t of list) {
      for (const point of this.#body.three(t)) {
        listIn(at, point).push(t);
      }
    }
    for (const t of list) {
      if (taken.has(t)) continue;
      taken.add(t);
      const stretch = [t];
      // It grows while it is walked.
      for (const u of stretch) {
        const beside = this.#body.three(u).flatMap((p) => at.get(p) ?? []);
        for (const v of beside) {
          if (taken.has(v) || this.#facing(u, v) <= 0.3) continue;
          taken.add(v);
          stretch.push(v);
        }
      }
      stretches.push(stretch);
    }
    return stretches;
  }

  /** What faces the other way within `limit` behind a point of triangle `t`. */
  #behind(point: number, t: number, limit: number): Behind | undefined {
    const V = this.#body.places;
    const at = (p: number, a: number): number => V[p * 3 + a] as number;
    let best: Behind | undefined;
    let least = limit;
    for (const u of this.#rest) {
      if (this.#facing(t, u) > -0.6) continue;
      const [x, y, z] = this.#facet(u);
      const q = this.#body.point(u, 0);
      const off =
        (at(q, 0) - at(point, 0)) * x +
        (at(q, 1) - at(point, 1)) * y +
        (at(q, 2) - at(point, 2)) * z;
      if (Math.abs(off) > limit) continue;
      let [corner, near] = [0, 1e9];
      for (const [k, g] of this.#body.three(u).entries()) {
        const far = Math.hypot(
          at(point, 0) - at(g, 0),
          at(point, 1) - at(g, 1),
          at(point, 2) - at(g, 2),
        );
        if (far >= near) continue;
        near = far;
        corner = k;
      }
      if (best !== undefined && near >= least) continue;
      least = near;
      best = [u, corner, off];
    }
    return best;
  }

  sheet(limit: number): Sheet | undefined {
    const [front, rest] = [this.#front, this.#rest];
    const [area, whole] = [this.#area(front), this.#area(this.#list)];
    if (rest.length === 0 || area < 0.3 * whole) return undefined;
    const pairs = front.map((t) =>
      this.#body.three(t).map((point) => this.#behind(point, t, limit)),
    );
    const isBacked = (i: number): boolean =>
      (pairs[i] ?? []).every((pair) => pair !== undefined);
    if (this.#area(front.filter((_, i) => isBacked(i))) < 0.9 * area) {
      return undefined;
    }
    // What is neither side is the rim. It has to be narrow, or this is no sheet.
    const rim = rest.filter((t) =>
      front.every((u) => this.#facing(t, u) > -0.6),
    );
    return this.#area(rim) <= 0.35 * whole ? { front, rest, pairs } : undefined;
  }
}
