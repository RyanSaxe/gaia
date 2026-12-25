// The earth of one square as a surface with the lawn's painted normals. At its finest
// it is exactly the land's own height, because things stand on that, save behind the
// rock of a cliff.

import { type Mesh, type Wash, normalized } from "@gaia/forms";
import { smooth } from "@gaia/numbers";
import { SKIRT, SPURS } from "@gaia/plan";
import { CHUNK } from "./laid.ts";
import type { Land } from "./land.ts";
import { SIDE } from "./squares.ts";
import type { Fine, Near } from "./stones.ts";

/** What the earth wears: the washes that color a surface lying on the ground. */
export type Skin = (mesh: Mesh, detail: Near) => readonly Wash[];

/** Every square that holds near ground, by its place in the grid of squares. */
export function squaresOf({
  plan: { size },
  past,
  wild,
}: Land): (readonly [i: number, j: number])[] {
  const m = Math.ceil((size / 2 + SKIRT + SPURS) / CHUNK);
  const quarters = [0, 0.25, 0.5, 0.75, 1];
  const isNear = (x: number, z: number): boolean => {
    const off = past(x, z);
    return off < SKIRT || (off < SKIRT + SPURS && off < wild.fineTo(x, z));
  };
  const out: (readonly [number, number])[] = [];
  for (let j = -m; j < m; j++) {
    for (let i = -m; i < m; i++) {
      const holds = quarters.some((u) =>
        quarters.some((v) => isNear((i + u) * CHUNK, (j + v) * CHUNK)),
      );
      if (holds) out.push([i, j]);
    }
  }
  return out;
}

/** A square of earth while it is laid. */
class Earth {
  readonly positions: number[] = [];
  readonly normals: number[] = [];
  readonly index: number[] = [];
  readonly #land: Land;
  readonly #n: number;
  readonly #cell: number;
  readonly #fine: Fine;
  readonly #x0: number;
  readonly #z0: number;
  /** The heights, with one row more on every side. */
  readonly #h: Float32Array;

  constructor(land: Land, i: number, j: number, fine: Fine) {
    this.#land = land;
    this.#fine = fine;
    // Colors change along the edges of this mesh, so even far squares keep it fine enough that no triangle can be seen.
    this.#n = SIDE >> ([0, 1, 1, 2][fine] as number);
    this.#cell = CHUNK / this.#n;
    this.#x0 = i * CHUNK;
    this.#z0 = j * CHUNK;
    this.#h = land.grid(i, j, this.#cell);
    this.#points();
    this.#faces();
  }

  /** How far a point of the mesh lies past the land's edge. */
  #past(k: number): number {
    const at = (of: number): number => this.positions[k * 3 + of] as number;
    return this.#land.past(at(0), at(2));
  }

  /** Under a cliff nothing stands on the earth, and there it lies back, so that no corner of a coarse square comes through the rock. It takes the height of its lowest neighbor, which moves a wall back by a whole cell. */
  #behindRock(q: number, x: number, z: number): number {
    const p = this.#n + 3;
    const own = this.#h[q] as number;
    const least = Math.min(
      ...[-1, 1, -p, p, -p - 1, -p + 1, p - 1, p + 1].map(
        (d) => this.#h[q + d] as number,
      ),
    );
    const land = this.#land;
    return (
      smooth(0.4, 0.9, land.face(x, z)) *
      land.wild.rocky(x, z) *
      (0.4 + 0.5 * this.#fine + own - least)
    );
  }

  #points(): void {
    const cell = this.#cell;
    const n = this.#n;
    const p = n + 3;
    const h = (q: number): number => this.#h[q] as number;
    for (let b = 0; b <= n; b++) {
      for (let a = 0; a <= n; a++) {
        const q = (b + 1) * p + a + 1;
        const x = this.#x0 + a * cell;
        const z = this.#z0 + b * cell;
        const gx = (h(q - 1) - h(q + 1)) / (2 * cell);
        const gz = (h(q - p) - h(q + p)) / (2 * cell);
        const g = Math.hypot(gx, gz);
        // An easy slope is overstated, as a painter does it. A steep bank is not, or its shade side would be a dark stain in the green.
        const much = g < 0.2 ? 1.5 : Math.min(0.45, 0.3 + 0.35 * (g - 0.2)) / g;
        const back = g > 0.55 ? this.#behindRock(q, x, z) : 0;
        this.positions.push(x, h(q) - back, z);
        this.normals.push(...normalized([gx * much, 1, gz * much]));
      }
    }
  }

  #quad(a: number, b: number, c: number, d: number): void {
    this.index.push(a, c, b, b, c, d);
  }

  /** On a bank a square is folded along the line that keeps its height, or its folds would run down the bank like pleats. */
  #folded(a: number, b: number, c: number, d: number): void {
    const apart = (k: number, l: number): number =>
      Math.abs(
        (this.positions[k * 3 + 1] as number) -
          (this.positions[l * 3 + 1] as number),
      );
    if (apart(a, d) + 0.12 * this.#cell < apart(b, c)) {
      this.index.push(a, c, d, a, d, b);
    } else this.#quad(a, b, c, d);
  }

  #faces(): void {
    const n = this.#n;
    const w = n + 1;
    const { wild } = this.#land;
    const farthest = Math.max(
      ...[0, n, n * w, n * w + n].map((k) => this.#past(k)),
    );
    const isOuter = farthest > SKIRT - 4;
    const isIn = (k: number): boolean =>
      this.#past(k) <=
      wild.fineTo(
        this.positions[k * 3] as number,
        this.positions[k * 3 + 2] as number,
      );
    for (let b = 0; b < n; b++) {
      for (let a = 0; a < n; a++) {
        const k = b * w + a;
        if (!isOuter || isIn(k)) this.#folded(k, k + 1, k + w, k + w + 1);
      }
    }
    if (!isOuter) this.#hem();
  }

  /** A hem that hangs from every side, so squares of unlike fineness never part. Squares near the edge of the land have none. */
  #hem(): void {
    const n = this.#n;
    const w = n + 1;
    const base = w * w;
    const sides: readonly ((a: number) => number)[] = [
      (a): number => a,
      (a): number => n * w + a,
      (a): number => a * w,
      (a): number => a * w + n,
    ];
    for (const side of sides) {
      for (let a = 0; a <= n; a++) {
        const k = side(a) * 3;
        const [x, y, z] = this.positions.slice(k, k + 3) as [
          number,
          number,
          number,
        ];
        this.positions.push(x, y - 0.3 - this.#cell * 0.3, z);
        this.normals.push(...this.normals.slice(k, k + 3));
      }
    }
    for (let a = 0; a < n; a++) {
      const [north, south] = [base + a, base + w + a];
      const [west, east] = [base + 2 * w + a, base + 3 * w + a];
      this.#quad(north, north + 1, a, a + 1);
      this.#quad(n * w + a, n * w + a + 1, south, south + 1);
      this.#quad(west, a * w, west + 1, (a + 1) * w);
      this.#quad(a * w + n, east, (a + 1) * w + n, east + 1);
    }
  }
}

/** The earth of the square (i, j), with a point every 0.75 m to every 3 m. */
export function earthOf(land: Land, i: number, j: number, fine: Fine): Mesh {
  const { positions, normals, index } = new Earth(land, i, j, fine);
  return { positions, normals, index };
}
