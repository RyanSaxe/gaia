// What the earth's mesh wears. A wash mixes up to four ramps in every pixel, and each
// of its four places has its own noise. So a ramp always takes the same place, or a
// border would jump where one wash meets the next. Two ramps that share a place never
// touch: what they have in common turns to a third that lies well between them.

import { type Mesh, R, type Wash } from "@gaia/forms";
import { clamp } from "@gaia/numbers";
import type { Row } from "./covers.ts";
import { levelOf } from "./even.ts";
import type { Field } from "./field.ts";
import { earthAt } from "./skin.ts";

const PLACES = [
  ["lawn", "straw"],
  ["moss"],
  ["wild"],
  ["soil", "stone", "earth"],
] as const satisfies readonly (readonly Row[])[];
const BETWEEN: Row = "wild";

const PLACE = new Map<Row, number>(
  PLACES.flatMap((rows, k) => rows.map((row) => [row, k] as const)),
);
const placeOf = (row: Row): number => PLACE.get(row) as number;

/** What one point of the earth wears: a ramp in each place, and how much of it. */
class Coat {
  readonly rows: (Row | undefined)[] = [
    undefined,
    undefined,
    undefined,
    undefined,
  ];
  readonly share = [0, 0, 0, 0];

  constructor(rows: ReadonlyMap<Row, number>) {
    for (const [row, w] of [...rows].toSorted((a, b) => b[1] - a[1])) {
      const k = placeOf(row);
      if (this.rows[k] === undefined) {
        this.add(row, w);
        continue;
      }
      const both = Math.min(w, this.shareIn(k));
      this.share[k] = this.shareIn(k) - both;
      this.add(BETWEEN, 2 * both);
    }
  }

  shareIn(k: number): number {
    return this.share[k] as number;
  }

  /** Adds to a ramp that shares its place with no other here. */
  add(row: Row, w: number): void {
    const k = placeOf(row);
    this.rows[k] = row;
    this.share[k] = this.shareIn(k) + w;
  }

  /** Gives up what it has in a place. */
  yield(k: number): void {
    this.add(BETWEEN, this.shareIn(k));
    this.share[k] = 0;
  }
}

/** The points and triangles of a mesh, in the 32 bits that the page holds it in. */
interface Sheet {
  readonly positions: Float32Array;
  readonly index: readonly number[];
}

/** Into how many pieces each side of its triangles is cut, so that none is much longer than a stride. */
function cutsOf({ positions, index }: Sheet): number {
  const at = (i: number): number => positions[i] as number;
  const sides: number[] = [];
  for (let t = 0; t < index.length; t += 3 * Math.ceil(index.length / 300)) {
    const a = (index[t] as number) * 3;
    const b = (index[t + 1] as number) * 3;
    sides.push(Math.hypot(at(a) - at(b), at(a + 2) - at(b + 2)));
  }
  const middle = sides.toSorted((a, b) => a - b)[sides.length >> 1] as number;
  return clamp(Math.ceil(middle / 1.5), 1, 5);
}

/** Cuts every triangle finer. Triangles that share a side share the new points on it. */
class Cutting {
  readonly positions: number[] = [];
  readonly index: number[] = [];
  readonly #from: Float32Array;
  readonly #n: number;
  readonly #shared = new Map<number, number>();

  constructor({ positions, index }: Sheet, n: number) {
    this.#from = positions;
    this.#n = n;
    for (let t = 0; t < index.length; t += 3) {
      this.#cut(index.slice(t, t + 3) as [number, number, number]);
    }
  }

  /** The point with so many shares of each of three corners. */
  #point(
    [a, b, c]: readonly [number, number, number],
    [k, i, j]: readonly [number, number, number],
  ): number {
    const n = this.#n;
    const count = this.#from.length / 3;
    const on = [[a, k] as const, [b, i] as const, [c, j] as const]
      .filter(([, share]) => share > 0)
      .toSorted((p, q) => p[0] - q[0]);
    const [first, second] = on as [readonly [number, number], (typeof on)[0]?];
    // Every point of a side has a number of its own, whichever triangle asks. One inside a triangle is nobody else's.
    const id =
      on.length < 3
        ? (first[0] * count + (second?.[0] ?? 0)) * (n + 1) + first[1]
        : undefined;
    const had = id === undefined ? undefined : this.#shared.get(id);
    if (had !== undefined) return had;
    for (let o = 0; o < 3; o++) {
      const at = (v: number): number => this.#from[v * 3 + o] as number;
      this.positions.push((at(a) * k + at(b) * i + at(c) * j) / n);
    }
    const own = this.positions.length / 3 - 1;
    if (id !== undefined) this.#shared.set(id, own);
    return own;
  }

  #cut(corners: readonly [number, number, number]): void {
    const n = this.#n;
    const rows: number[][] = [];
    for (let i = 0; i <= n; i++) {
      const row: number[] = [];
      for (let j = 0; j <= n - i; j++) {
        row.push(this.#point(corners, [n - i - j, i, j]));
      }
      rows.push(row);
    }
    const at = (i: number, j: number): number =>
      (rows[i] as number[])[j] as number;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n - i; j++) {
        this.index.push(at(i, j), at(i + 1, j), at(i, j + 1));
        if (j >= n - i - 1) continue;
        this.index.push(at(i + 1, j), at(i + 1, j + 1), at(i, j + 1));
      }
    }
  }
}

/** Colors change over a stride, so a coarse mesh is cut finer before it is painted, or a second color would end on the edges of its triangles. The surface stays where it was. */
function refined(sheet: Sheet): Sheet {
  const n = cutsOf(sheet);
  if (n === 1) return sheet;
  const { positions, index } = new Cutting(sheet, n);
  return { positions: Float32Array.from(positions), index };
}

/** What every point of a mesh wears, and how light it is and which way it faces as painted. */
class Dress {
  readonly coats: Coat[] = [];
  readonly tone: Float32Array;
  readonly normals: Float32Array;

  constructor(field: Field, positions: Float32Array, worn: Worn | undefined) {
    const count = positions.length / 3;
    this.tone = new Float32Array(count);
    this.normals = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const at = (o: number): number => positions[i * 3 + o] as number;
      const s = field.spot(at(0), at(2), at(1));
      const [bare, laid] = worn?.(i) ?? [0, 0];
      const earth = earthAt(s, Math.max(s.worn, bare), laid);
      let sum = 0;
      let shift = 0;
      for (const [row, w] of earth.rows) {
        sum += w;
        shift += w * levelOf(s, row);
      }
      this.coats.push(new Coat(earth.rows));
      this.tone[i] = earth.tone + shift / sum;
      this.normals.set(s.n, i * 3);
    }
  }

  corners(three: readonly number[]): Coat[] {
    return three.map((i) => this.coats[i] as Coat);
  }

  /** One triangle cannot hold two ramps of one place. The corner with less of its own gives it up, for every triangle that meets there. */
  settle(three: readonly number[]): void {
    for (const [k, rows] of PLACES.entries()) {
      if (rows.length < 2) continue;
      const [lead, ...rest] = this.corners(three).toSorted(
        (a, b) => b.shareIn(k) - a.shareIn(k),
      ) as [Coat, Coat, Coat];
      for (const coat of rest) {
        if (coat.shareIn(k) > 0 && coat.rows[k] !== lead.rows[k]) coat.yield(k);
      }
    }
  }

  /** The four ramps a triangle shows, one for each place. */
  ramps(three: readonly number[]): Row[] {
    const coats = this.corners(three);
    return PLACES.map(
      (rows, k) => coats.find((c) => c.shareIn(k) > 0)?.rows[k] ?? rows[0],
    );
  }
}

/** One wash: the triangles of a sheet that show the same four ramps. */
function washOf(
  { positions }: Sheet,
  dress: Dress,
  ramps: readonly Row[],
  list: readonly number[],
): Wash {
  const own = new Map<number, number>();
  const index = list.map((i) => {
    const j = own.get(i) ?? own.size;
    own.set(i, j);
    return j;
  });
  const points = [...own.keys()];
  const three = (of: Float32Array): Float32Array => {
    const out = new Float32Array(points.length * 3);
    for (const [j, i] of points.entries()) {
      for (let o = 0; o < 3; o++) out[j * 3 + o] = of[i * 3 + o] as number;
    }
    return out;
  };
  const rows = ramps.map((row) => R[row]);
  return {
    mesh: { positions: three(positions), normals: three(dress.normals), index },
    row: rows[0] as number,
    rows,
    share: Float32Array.from(
      points.flatMap((i) => (dress.coats[i] as Coat).share),
    ),
    tone: Float32Array.from(points, (i) => dress.tone[i] as number),
    patch: 3.2,
    rough: 0.032,
    cast: false,
    order: 4,
  };
}

/** How bare a way has made a point of a mesh, and how far it is paved there, both 0 to 1. */
export type Worn = (point: number) => readonly [worn: number, laid: number];

/** Gives a mesh of earth its paint and its painted normals. A mesh that says how it is `worn` keeps its points, and any other is cut as finely as its colors need. Most meshes become one wash. */
export function skinOf(
  field: Field,
  mesh: Pick<Mesh, "positions" | "index">,
  worn?: Worn,
): Wash[] {
  const whole: Sheet = {
    positions: Float32Array.from(mesh.positions),
    index: mesh.index,
  };
  const sheet = worn === undefined ? refined(whole) : whole;
  const dress = new Dress(field, sheet.positions, worn);
  const { index } = sheet;
  for (let t = 0; t < index.length; t += 3) dress.settle(index.slice(t, t + 3));
  const groups = new Map<string, { readonly ramps: Row[]; list: number[] }>();
  for (let t = 0; t < index.length; t += 3) {
    const three = index.slice(t, t + 3);
    const ramps = dress.ramps(three);
    const key = ramps.join();
    const had = groups.get(key);
    if (had === undefined) groups.set(key, { ramps, list: three });
    else had.list.push(...three);
  }
  return [...groups.values()].map(({ ramps, list }) =>
    washOf(sheet, dress, ramps, list),
  );
}
