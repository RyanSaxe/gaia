// The cheapest way over the cells of the land, from one place toward another.

import type { Flat } from "../walk/ground.ts";
import {
  type Bit,
  CELL,
  type Cell,
  type Chart,
  type Kind,
  cellOf,
  keyOf,
} from "./chart.ts";
import { Heap } from "./heap.ts";

/** How much longer a meter counts: over something low, so that a gate close by is taken instead, and in water. */
const COSTS: Readonly<Record<Kind, number>> = {
  free: 1,
  low: 7,
  deep: 2.3,
  shut: Infinity,
};
const MORE = { wades: 1.5, close: 2, climb: 1.2 } as const;
/** How strongly the search is drawn toward the goal. */
const DRAWN = 1.6;
/** How many cells it looks at without coming nearer, and in all, before it takes the nearest place it knows. */
const PATIENCE = 7000;
const MOST = 60_000;

/** The searching asks this hundreds of thousands of times, and `hypot` is slow. */
const span = (x: number, z: number): number => Math.sqrt(x * x + z * z);

const STEPS: readonly (readonly [number, number])[] = [
  [-1, -1],
  [-1, 0],
  [-1, 1],
  [0, -1],
  [0, 1],
  [1, -1],
  [1, 0],
  [1, 1],
];

export interface Aim {
  readonly to: Flat;
  /** How near one has to come to it, in meters. */
  readonly within: number;
  readonly isClosed: (at: Flat) => boolean;
}

/** One search. */
class Search {
  readonly #chart: Chart;
  readonly #from: Flat;
  readonly #aim: Aim;
  readonly #start: number;
  readonly #costs = new Map<number, number>();
  readonly #came = new Map<number, number>();
  readonly #done = new Set<number>();
  readonly #open = new Heap();
  best: number;
  nearest: number;

  constructor(chart: Chart, from: Flat, aim: Aim) {
    this.#chart = chart;
    this.#from = from;
    this.#aim = aim;
    this.#start = keyOf(Math.round(from.x / CELL), Math.round(from.z / CELL));
    this.#costs.set(this.#start, 0);
    this.#open.push(this.#start, 0);
    this.best = this.#start;
    this.nearest = this.#far(from);
  }

  #far({ x, z }: Flat): number {
    const { to } = this.#aim;
    return span(x - to.x, z - to.z);
  }

  *run(): Bit<void> {
    let idle = 0;
    while (idle < PATIENCE && this.#done.size < MOST) {
      const key = this.#open.pop();
      if (key === undefined) return;
      if (this.#done.has(key)) continue;
      this.#done.add(key);
      const [i, j] = cellOf(key);
      const cell = yield* this.#chart.cell(i, j);
      const far = this.#far(key === this.#start ? this.#from : cell);
      idle++;
      if (far < this.nearest - 0.05 && cell.kind !== "low") {
        this.nearest = far;
        this.best = key;
        idle = 0;
        if (far <= this.#aim.within) return;
      }
      for (const [a, b] of STEPS) yield* this.#try(key, cell, i + a, j + b);
      yield;
    }
  }

  *#try(from: number, cell: Cell, i: number, j: number): Bit<void> {
    const key = keyOf(i, j);
    if (this.#done.has(key)) return;
    const next = yield* this.#chart.cell(i, j);
    if (next.kind === "shut" || this.#aim.isClosed(next)) return;
    // Whoever stands pressed against something begins at whatever place about them has room.
    if (from !== this.#start && !(yield* this.#isOpen(from, cell, next, key))) {
      return;
    }
    const total =
      (this.#costs.get(from) as number) + this.#cost(cell, next, i, j);
    if (total >= (this.#costs.get(key) ?? Infinity)) return;
    this.#costs.set(key, total);
    this.#came.set(key, from);
    this.#open.push(key, total + DRAWN * this.#far(next));
  }

  /** Whether nothing thin stands between two cells beside each other. */
  *#isOpen(from: number, cell: Cell, next: Cell, to: number): Bit<boolean> {
    // They were pushed apart.
    if (cell.px * next.px + cell.pz * next.pz < 0) return false;
    const [i, j] = cellOf(from);
    const [p, q] = cellOf(to);
    if (p === i || q === j) return true;
    const beside = yield* this.#chart.cell(p, j);
    if (beside.kind === "shut") return false;
    return (yield* this.#chart.cell(i, q)).kind !== "shut";
  }

  #cost(cell: Cell, next: Cell, i: number, j: number): number {
    const chart = this.#chart;
    const long = span(next.x - cell.x, next.z - cell.z) || CELL;
    const isWading = next.kind === "free" && next.wades;
    const each = isWading ? MORE.wades : COSTS[next.kind];
    const isClose =
      next.px !== 0 ||
      next.pz !== 0 ||
      chart.isFirm(i + 1, j) ||
      chart.isFirm(i - 1, j) ||
      chart.isFirm(i, j + 1) ||
      chart.isFirm(i, j - 1);
    const up = Math.max(0, next.y - cell.y);
    return long * (each + (isClose ? MORE.close : 0)) + up * MORE.climb;
  }

  /** The cells from the start to the best place. */
  *line(): Bit<Cell[]> {
    const line: Cell[] = [];
    let key: number | undefined = this.best;
    while (key !== undefined && key !== this.#start) {
      line.unshift(yield* this.#chart.cell(...cellOf(key)));
      key = this.#came.get(key);
    }
    return line;
  }
}

/** The cells of the cheapest way, and whether it comes to the goal. Otherwise it ends as near as one gets. */
export function* searched(
  chart: Chart,
  from: Flat,
  aim: Aim,
): Bit<{ readonly line: readonly Cell[]; readonly isReached: boolean }> {
  const search = new Search(chart, from, aim);
  yield* search.run();
  const line = yield* search.line();
  const isReached = search.nearest <= aim.within;
  if (!isReached || line.length === 0) return { line, isReached };
  const end = chart.look(aim.to.x, aim.to.z);
  if (end && end.kind === line.at(-1)?.kind) line.push(end);
  return { line, isReached };
}
