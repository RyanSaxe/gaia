// Cuts a sheet by a field and gives it thickness. The cut edge is as deep as the wall,
// so a doorway, a breach and the broken top of a ruin all show how thick it is.

import {
  type Vec3,
  along,
  cross,
  lerp,
  scale,
  smooth,
  sub,
} from "@gaia/numbers";
import type { Mesh } from "../mesh.ts";
import { normalized } from "../paint/turns.ts";
import { Surface } from "../surface.ts";
import { type Field, type Opening, type Sheet, turned } from "./sheet.ts";
import type { Site } from "./site.ts";

/** The value of a place, and how far it drifts to the second ramp. */
export type Shade = (
  t: number,
  v: number,
) => readonly [tone: number, mix: number];

interface Skinning {
  /** How wide its squares are, in meters. */
  readonly cell: number;
  readonly field?: Field | undefined;
  readonly thick?: number;
  readonly row: number;
  /** What it drifts to. */
  readonly second: number;
  readonly shade: Shade;
  /** Openings that the squares keep to. */
  readonly lines?: readonly Opening[];
  /** Its inner side: whether it has one, its ramp and how much darker it is. */
  readonly hasInside?: boolean;
  readonly innerRow?: number;
  readonly innerTone?: number;
  /** Whether both sides are painted alike. */
  readonly isTwin?: boolean;
  readonly rimTone?: number;
  readonly rough?: number;
  readonly patch?: number;
  /** Whether it is seen from its other side. */
  readonly isFlipped?: boolean;
  readonly casts?: boolean;
  /** Whether what no longer reaches the ground through its neighbors has fallen. */
  readonly hasFallen?: boolean;
}

const SKIN = {
  thick: 0,
  lines: [],
  hasInside: false,
  innerTone: -0.14,
  isTwin: false,
  rimTone: 0.02,
  rough: 0.045,
  patch: 2.6,
  isFlipped: false,
  casts: true,
  hasFallen: false,
} as const;

/** A place on a sheet. */
export interface Spot {
  readonly t: number;
  readonly v: number;
}
export type Edge = readonly [Spot, Spot];

export interface Skin {
  /** Its outer side, for leaves to climb. */
  readonly outside: Mesh;
  /** The cut edges, with the wall to their left. */
  readonly rims: readonly Edge[];
  /** Whether anything still stands there, where some of it has fallen. */
  readonly stands?: (t: number, v: number) => boolean;
  /** Whether it is really there at a place. Its squares follow the field only as closely as they are wide. */
  readonly covers: (t: number, v: number) => boolean;
}

/** Lines across a sheet, sorted, with none too close to another. */
const apart = (of: readonly number[], gap: number): number[] =>
  of
    .toSorted((a, b) => a - b)
    .filter(
      (x, i, all) =>
        i === 0 || x - (all[i - 1] as number) > gap || i === all.length - 1,
    );

const isBetween = (x: number, a: number, b: number): boolean => x > a && x < b;

/** The lines a sheet is cut into squares by, with some along the openings. */
function linesOf(
  sheet: Sheet,
  {
    cell,
    lines,
  }: { readonly cell: number; readonly lines: readonly Opening[] },
): readonly [ts: readonly number[], vs: readonly number[]] {
  const { low, high, isClosed, isRound } = sheet;
  const long = Math.max(sheet.long(low), sheet.long((low + high) / 2));
  const nu = Math.max(isRound ? 14 : 2, Math.round(long / cell));
  const nv = Math.max(2, Math.round((high - low) / cell));
  const ts = Array.from({ length: nu + 1 }, (_, i) => i / nu);
  const vs = Array.from({ length: nv + 1 }, (_, i) => lerp(low, high, i / nv));
  const spans: (readonly [left: number, right: number])[] = [];
  for (const { t: middle, v: foot, w, h, isArched } of lines) {
    const half = (w / 2 + 0.05) / sheet.long(foot + h / 2);
    const across = [-1, 0, 1].map((k) => middle + k * half);
    ts.push(
      ...across.filter((t) => isClosed || isBetween(t, 0, 1)).map(turned),
    );
    spans.push([middle - half, middle + half]);
    const spring = foot + h - (isArched ? w / 2 : 0);
    const up = [foot - 0.05, spring, foot + h + 0.05];
    vs.push(...up.filter((v) => isBetween(v, low, high)));
  }
  // Ensure narrow piers between adjacent openings always keep an interior grid column.
  spans.sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < spans.length; i++) {
    const prevRight = (spans[i - 1] as readonly [number, number])[1];
    const nextLeft = (spans[i] as readonly [number, number])[0];
    const gap = (nextLeft - prevRight) * long;
    if (gap > 0.06 && gap < cell * 2) {
      const mid = (prevRight + nextLeft) * 0.5;
      if (isClosed || isBetween(mid, 0, 1)) ts.push(turned(mid));
    }
  }
  return [apart(ts, 0.04 / long), apart(vs, 0.05)];
}

/** The two lines that a place lies between. */
function about(lines: readonly number[], x: number): readonly [number, number] {
  let [low, high] = [0, lines.length - 1];
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if ((lines[middle] as number) <= x) low = middle;
    else high = middle;
  }
  return [low, high];
}

interface Corner extends Spot {
  /** Meters to the edge. */
  readonly d: number;
}

/** On which side of the line from `a` to `b` a place lies. */
const sideOf = (a: Spot, b: Spot, { t, v }: Spot): number =>
  (b.t - a.t) * (v - a.v) - (b.v - a.v) * (t - a.t);

/** The squares of a sheet, and what is left of them once the field has cut it. */
class Cut {
  readonly triangles: (readonly [Spot, Spot, Spot])[] = [];
  readonly rims: Edge[] = [];
  readonly #ts: readonly number[];
  readonly #vs: readonly number[];
  readonly #room: Float32Array;
  readonly #isClosed: boolean;

  constructor(
    sheet: Sheet,
    lines: readonly [readonly number[], readonly number[]],
    field: Field | undefined,
  ) {
    const [ts, vs] = lines;
    this.#ts = ts;
    this.#vs = vs;
    this.#isClosed = sheet.isClosed;
    this.#room = Float32Array.from(
      vs.flatMap((v) => ts.map((t) => (field === undefined ? 1 : field(t, v)))),
    );
  }

  #beside(k: number): number[] {
    const wide = this.#ts.length;
    const i = k % wide;
    const left = this.#isClosed ? k + wide - 1 : -1;
    const right = this.#isClosed ? k - wide + 1 : -1;
    const all = [i > 0 ? k - 1 : left, i < wide - 1 ? k + 1 : right];
    return [...all, k - wide, k + wide].filter(
      (j) => j >= 0 && j < this.#room.length,
    );
  }

  /** Takes down what no longer reaches the ground. */
  fall(low: number): (t: number, v: number) => boolean {
    const room = this.#room;
    const wide = this.#ts.length;
    const stands = new Uint8Array(room.length);
    const todo: number[] = [];
    const visit = (k: number): void => {
      if ((room[k] as number) <= 0 || stands[k] === 1) return;
      stands[k] = 1;
      todo.push(k);
    };
    for (const [j, v] of this.#vs.entries()) {
      if (v >= Math.max(0, low) + 0.6) break;
      for (let i = 0; i < wide; i++) visit(j * wide + i);
    }
    for (let k = todo.pop(); k !== undefined; k = todo.pop()) {
      for (const j of this.#beside(k)) visit(j);
    }
    for (const [k, d] of room.entries()) {
      if (d > 0 && stands[k] === 0) room[k] = -0.1;
    }
    return (t, v) => {
      const columns = about(this.#ts, t);
      const rows = about(this.#vs, v);
      return rows.some((j) => columns.some((i) => stands[j * wide + i] === 1));
    };
  }

  #corner(i: number, j: number): Corner {
    return {
      t: this.#ts[i] as number,
      v: this.#vs[j] as number,
      d: this.#room[j * this.#ts.length + i] as number,
    };
  }

  cut(): void {
    for (let j = 0; j + 1 < this.#vs.length; j++) {
      for (let i = 0; i + 1 < this.#ts.length; i++) {
        const [a, b] = [this.#corner(i, j), this.#corner(i + 1, j)];
        const [c, d] = [this.#corner(i, j + 1), this.#corner(i + 1, j + 1)];
        this.#clip([a, b, c]);
        this.#clip([b, d, c]);
      }
    }
  }

  covers(spot: Spot): boolean {
    return this.triangles.some(([a, b, c]) => {
      const whole = sideOf(a, b, c);
      const parts = [
        sideOf(a, b, spot),
        sideOf(b, c, spot),
        sideOf(c, a, spot),
      ];
      return whole !== 0 && parts.every((part) => part / whole >= 0);
    });
  }

  #clip(corners: readonly [Corner, Corner, Corner]): void {
    const inside = corners.filter(({ d }) => d > 0).length;
    if (inside === 3) this.triangles.push(corners);
    else if (inside > 0) this.#split(corners);
  }

  /** Keeps the part of a triangle that lies inside the edge. */
  #split(corners: readonly [Corner, Corner, Corner]): void {
    const out: Spot[] = [];
    const cuts: { readonly at: Spot; readonly isLeaving: boolean }[] = [];
    for (const [i, p] of corners.entries()) {
      const q = corners[(i + 1) % 3] as Corner;
      if (p.d > 0) out.push(p);
      if (p.d > 0 === q.d > 0) continue;
      const k = p.d / (p.d - q.d);
      const at = { t: lerp(p.t, q.t, k), v: lerp(p.v, q.v, k) };
      cuts.push({ at, isLeaving: p.d > 0 });
      out.push(at);
    }
    const [first, ...rest] = out as [Spot, ...Spot[]];
    for (const [i, b] of rest.slice(1).entries()) {
      this.triangles.push([first, rest[i] as Spot, b]);
    }
    const [one, two] = cuts;
    if (one === undefined || two === undefined) return;
    this.rims.push(one.isLeaving ? [one.at, two.at] : [two.at, one.at]);
  }
}

/** How a place looks: where it lies, the way it faces, its value and its drift. */
type Look = readonly [p: Vec3, n: Vec3, tone: number, mix: number];

/** Gathers the corners of a wash. */
export class Corners {
  readonly positions: number[] = [];
  readonly normals: number[] = [];
  readonly rows: number[] = [];
  readonly tone: number[] = [];
  readonly mix: number[] = [];

  add(p: Vec3, n: Vec3, row: number, tone: number, mix: number): void {
    this.positions.push(p[0], p[1], p[2]);
    this.normals.push(n[0], n[1], n[2]);
    this.rows.push(row);
    this.tone.push(tone);
    this.mix.push(mix);
  }

  get count(): number {
    return this.rows.length;
  }

  /** The first `count` corners, three to a triangle. */
  mesh(count = this.count): Surface {
    return new Surface(
      Float32Array.from(this.positions.slice(0, count * 3)),
      Float32Array.from(this.normals.slice(0, count * 3)),
      Array.from({ length: count }, (_, i) => i),
    );
  }
}

/** Looks at each place once. */
function looksOf(
  sheet: Sheet,
  shade: Shade,
  isFlipped: boolean,
): (spot: Spot) => Look {
  const looks = new Map<number, Look>();
  return ({ t, v }) => {
    const key = t * 1e6 + v * 7.13;
    const had = looks.get(key);
    if (had !== undefined) return had;
    const p = sheet.at(t, v);
    const n = sheet.normal(t, v);
    const look = [p, isFlipped ? scale(n, -1) : n, ...shade(t, v)] as const;
    looks.set(key, look);
    return look;
  };
}

export function skin(site: Site, sheet: Sheet, asked: Skinning): Skin {
  const how = { ...SKIN, innerRow: asked.row, ...asked };
  const { field, thick, row, second, shade, isFlipped } = how;
  const cut = new Cut(sheet, linesOf(sheet, how), field);
  const stands = how.hasFallen ? { stands: cut.fall(sheet.low) } : {};
  cut.cut();
  const lookAt = looksOf(sheet, shade, isFlipped);
  const corners = new Corners();
  for (const spot of cut.triangles.flat()) {
    const [p, n, tone, mix] = lookAt(spot);
    corners.add(p, n, row, tone, mix);
  }
  const outer = corners.count;
  for (const [a, b] of thick > 0 ? cut.rims : []) {
    rim(corners, lookAt(a), lookAt(b), how);
  }
  for (const [a, b, c] of how.hasInside ? cut.triangles : []) {
    for (const spot of [a, c, b]) behind(corners, lookAt(spot), how);
  }
  site.paint.washes.push({
    mesh: corners.mesh(),
    row: corners.rows,
    second: { row: second, mix: corners.mix },
    tone: corners.tone,
    patch: how.patch,
    rough: how.rough,
    cast: how.casts,
  });
  return {
    outside: corners.mesh(outer),
    rims: cut.rims,
    covers: (t, v) => cut.covers({ t, v }),
    ...stands,
  };
}

type Inner = Readonly<Record<"thick" | "innerRow" | "innerTone", number>> & {
  readonly isTwin: boolean;
};

/** The inner side of a place. */
function behind(
  corners: Corners,
  [p, n, tone, mix]: Look,
  { thick, innerRow, innerTone, isTwin }: Inner,
): void {
  const own = isTwin ? tone : tone * 0.7 + innerTone;
  const back = along(p, n, -thick);
  corners.add(back, scale(n, -1), innerRow, own, isTwin ? mix : 0);
}

/** The cut edge between two places, as deep as the wall. */
function rim(
  corners: Corners,
  a: Look,
  b: Look,
  {
    thick,
    row,
    rimTone,
    isFlipped,
  }: Readonly<Record<"thick" | "row" | "rimTone", number>> & {
    readonly isFlipped: boolean;
  },
): void {
  const across = normalized(cross(sub(b[0], a[0]), a[1]));
  const n = isFlipped ? scale(across, -1) : across;
  const a1 = along(a[0], a[1], -thick);
  const b1 = along(b[0], b[1], -thick);
  const up = 0.05 * smooth(0.2, 0.9, n[1]);
  for (const [p, look] of [
    [a[0], a],
    [a1, a],
    [b[0], b],
    [b[0], b],
    [a1, a],
    [b1, b],
  ] as const) {
    corners.add(p, n, row, look[2] + rimTone + up, look[3]);
  }
}
