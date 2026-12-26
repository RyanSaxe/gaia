import { type Index, indexOf } from "../skins.ts";
import { EDGE } from "./triangle.ts";

/** Between two strips. */
export const CUT = 0xffffffff;

/** For every edge of every triangle, the edge of the triangle beside it, or -1. Edges are counted three to a triangle. */
function besideOf(index: readonly number[]): Int32Array {
  const beside = new Int32Array(index.length).fill(-1);
  const open = new Map<number, number>();
  for (let e = 0; e < index.length; e++) {
    const first = e - (e % 3);
    const a = index[e] as number;
    const b = index[first + ((e + 1 - first) % 3)] as number;
    const other = open.get(b * EDGE + a);
    if (other !== undefined && (beside[other] as number) < 0) {
      beside[other] = e;
      beside[e] = other;
    } else if (!open.has(a * EDGE + b)) open.set(a * EDGE + b, e);
  }
  return beside;
}

/** Lays triangles as strips. */
class Laying {
  readonly #index: readonly number[];
  readonly #beside: Int32Array;
  readonly #used: Uint8Array;
  /** Triangles by how many free neighbors they had when they were put here. */
  readonly #waiting: readonly number[][] = [[], [], [], []];

  constructor(index: readonly number[]) {
    this.#index = index;
    this.#beside = besideOf(index);
    this.#used = new Uint8Array(index.length / 3);
    for (let t = this.#used.length - 1; t >= 0; t--) this.#wait(t);
  }

  #free(t: number): number {
    let free = 0;
    for (let k = 0; k < 3; k++) {
      const other = this.#beside[t * 3 + k] as number;
      if (other >= 0 && this.#used[Math.trunc(other / 3)] === 0) free++;
    }
    return free;
  }

  #wait(t: number): void {
    (this.#waiting[this.#free(t)] as number[]).push(t);
  }

  /** The next triangle to begin at: one with as few free neighbors as there are. */
  next(): number | undefined {
    for (let free = 0; free < 4; free++) {
      const list = this.#waiting[free] as number[];
      while (list.length > 0) {
        const t = list.pop() as number;
        if (this.#used[t] === 1) continue;
        const now = this.#free(t);
        if (now === free) return t;
        this.#wait(t);
        if (now < free) return this.next();
      }
    }
    return undefined;
  }

  /** The strip that begins at corner `k` of a triangle, and the triangles it takes. */
  strip(
    t: number,
    k: number,
  ): { readonly corners: number[]; readonly takes: number[] } {
    const index = this.#index;
    const used = this.#used;
    const corner = (i: number): number => index[t * 3 + (i % 3)] as number;
    const corners = [corner(k), corner(k + 1), corner(k + 2)];
    const takes = [t];
    used[t] = 1;
    // The edge a strip leaves by runs from its second newest corner to its newest, turned over at every other step.
    let edge = t * 3 + ((k + 1) % 3);
    let isOdd = true;
    for (;;) {
      const other = this.#beside[edge] as number;
      const u = Math.trunc(other / 3);
      if (other < 0 || used[u] === 1) break;
      const i = other % 3;
      corners.push(index[u * 3 + ((i + 2) % 3)] as number);
      used[u] = 1;
      takes.push(u);
      edge = u * 3 + ((i + (isOdd ? 2 : 1)) % 3);
      isOdd = !isOdd;
    }
    for (const u of takes) used[u] = 0;
    return { corners, takes };
  }

  /** Takes triangles away and looks at their neighbors again. */
  take(triangles: readonly number[]): void {
    for (const u of triangles) this.#used[u] = 1;
    for (const u of triangles) {
      for (let k = 0; k < 3; k++) {
        const other = this.#beside[u * 3 + k] as number;
        const q = Math.trunc(other / 3);
        if (other >= 0 && this.#used[q] === 0) this.#wait(q);
      }
    }
  }
}

/** What a draw reads: as strips, given in `runs`, where that is shorter than its triangles. */
export function drawnBy(
  triangles: readonly number[],
  runs: readonly number[] = stripsOf(triangles),
): {
  readonly index: Index;
  readonly isStrip: boolean;
  /** It uses no corner from this one on. */
  readonly corners: number;
} {
  const isStrip = runs.length < triangles.length;
  const corners = triangles.reduce((most, c) => Math.max(most, c), 0) + 1;
  return {
    index: indexOf(isStrip ? runs : triangles, corners),
    isStrip,
    corners,
  };
}

/** The triangles of a draw, three corners each. */
export function trianglesIn({
  index,
  isStrip,
}: {
  readonly index: Index;
  readonly isStrip: boolean;
}): number[] {
  if (!isStrip) return [...index];
  const end = index instanceof Uint16Array ? 0xffff : CUT;
  const at = (i: number): number => index[i] as number;
  const out: number[] = [];
  let first = 0;
  for (let i = 0; i < index.length; i++) {
    if (at(i) === end) first = i + 1;
    if (i - first < 2) continue;
    // Every other triangle of a strip runs the other way round.
    const odd = (i - first) & 1;
    const [a, b, c] = [at(i - 2 + odd), at(i - 1 - odd), at(i)];
    if (a !== b && b !== c && a !== c) out.push(a, b, c);
  }
  return out;
}

/** The same triangles as strips with `CUT` between them. */
export function stripsOf(index: readonly number[]): number[] {
  const laying = new Laying(index);
  const out: number[] = [];
  for (;;) {
    const t = laying.next();
    if (t === undefined) return out;
    const { corners, takes } = [0, 1, 2]
      .map((k) => laying.strip(t, k))
      .reduce((a, b) => (b.corners.length > a.corners.length ? b : a));
    if (out.length > 0) out.push(CUT);
    for (const corner of corners) out.push(corner);
    laying.take(takes);
  }
}

/** The triangles of a draw, three corners each, in the order they were laid. */
export function trianglesOf({
  index,
  isStrip,
}: {
  readonly index: Index;
  readonly isStrip: boolean;
}): ArrayLike<number> {
  if (!isStrip) return index;
  const cut = index instanceof Uint16Array ? 0xffff : CUT;
  const all: number[] = [];
  let first = 0;
  for (const [i, corner] of index.entries()) {
    if (corner === cut) {
      first = i + 1;
      continue;
    }
    if (i - first < 2) continue;
    // Every other triangle of a strip runs the other way round.
    const odd = (i - first) % 2;
    const a = index[i - 2 + odd] as number;
    const b = index[i - 1 - odd] as number;
    if (a !== b && b !== corner && a !== corner) all.push(a, b, corner);
  }
  return all;
}
