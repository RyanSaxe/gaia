// Smooth sheets of paint gathered into one wash: broad leaves, petals and stems.

import { type Vec3, along, clamp, cross, dot, scale, sub } from "@gaia/numbers";
import type { Line } from "../lines.ts";
import type { Paint, Wash } from "../paint/paint.ts";
import { normalized } from "../paint/turns.ts";
import { UP, calm } from "./chance.ts";

/** How a sheet takes the light, and its value at `t` from foot to tip and `s` from edge to edge. */
interface Look {
  readonly row: number;
  readonly tone: (t: number, s: number) => number;
  /** The way it is turned, and how far its light follows that. */
  readonly toward: Vec3;
  readonly soft: number;
  /** How much of its form it keeps. Left out, it takes the sun as it lies. */
  readonly keep?: number;
  /** Wind flex weight from foot (`t = 0`) to tip (`t = 1`). */
  readonly flex?: (t: number, s: number) => number;
}

/** Shares of the way, in `n` even steps. */
export const steps = (n: number): number[] =>
  Array.from({ length: n + 1 }, (_, i) => i / n);

/** Half a turn, and places round a stem as shares of it. */
const HALF = 6.2832 / 2;
const ROUND = [-1, -0.67, -0.33, 0, 0.33, 0.67, 1] as const;

export class Sheets {
  readonly #positions: number[] = [];
  readonly #normals: number[] = [];
  readonly #row: number[] = [];
  readonly #tone: number[] = [];
  readonly #flex: number[] = [];
  readonly #index: number[] = [];
  #hasFlex = false;

  /** A sheet through a place for every `t` and `s`. */
  add(
    at: (t: number, s: number) => Vec3,
    ts: readonly number[],
    ss: readonly number[],
    look: Look,
  ): void {
    this.#lay(
      ts.map((t) => ss.map((s) => at(t, s))),
      ts,
      ss,
      look,
      () => look.toward,
    );
  }

  /** A round stem or a closed bud along a line. */
  round(line: Line, radius: (t: number) => number, look: Look): void {
    const ts = steps(line.length - 1);
    const way = normalized(sub(line.at(-1) as Vec3, line[0] as Vec3));
    const u = normalized(cross(way, Math.abs(way[1]) > 0.9 ? [1, 0, 0] : UP));
    const w = cross(way, u);
    const rings = line.map((p, j) => {
      const thick = radius(ts[j] as number);
      return ROUND.map((s) =>
        along(
          along(p, u, Math.cos(s * HALF) * thick),
          w,
          Math.sin(s * HALF) * thick,
        ),
      );
    });
    // It faces out from its middle, so it has no crease where the light turns.
    this.#lay(rings, ts, ROUND, look, (p, j) => sub(p, line[j] as Vec3));
  }

  #lay(
    rows: readonly (readonly Vec3[])[],
    ts: readonly number[],
    ss: readonly number[],
    { row, tone, toward, soft, keep, flex }: Look,
    outAt: (p: Vec3, j: number) => Vec3,
  ): void {
    const first = this.#positions.length / 3;
    const wide = ss.length;
    if (flex !== undefined) this.#hasFlex = true;
    const point = (j: number, i: number): Vec3 =>
      rows[clamp(j, 0, ts.length - 1)]?.[clamp(i, 0, wide - 1)] as Vec3;
    for (const [j, t] of ts.entries()) {
      for (const [i, s] of ss.entries()) {
        const p = point(j, i);
        const a = sub(point(j + 1, i), point(j - 1, i));
        const b = sub(point(j, i + 1), point(j, i - 1));
        const flat = normalized(cross(a, b));
        const n = dot(flat, outAt(p, j)) < 0 ? scale(flat, -1) : flat;
        const lit = normalized(along(n, toward, soft));
        this.#positions.push(...p);
        this.#normals.push(...(keep === undefined ? lit : calm(lit, keep)));
        this.#row.push(row);
        this.#tone.push(tone(t, s));
        this.#flex.push(flex === undefined ? 0 : clamp(flex(t, s)));
        if (j === 0 || i === 0) continue;
        const k = first + j * wide + i;
        this.#index.push(k, k - 1, k - wide, k - 1, k - wide - 1, k - wide);
      }
    }
  }

  /** Lays them all on a paint as one wash. */
  wash(paint: Paint, look: Pick<Wash, "patch" | "rough">): void {
    if (this.#index.length === 0) return;
    paint.washes.push({
      mesh: {
        positions: this.#positions,
        normals: this.#normals,
        index: this.#index,
        ...(this.#hasFlex ? { flex: this.#flex } : {}),
      },
      row: this.#row,
      tone: this.#tone,
      ...look,
    });
  }
}
