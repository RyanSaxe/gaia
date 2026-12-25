// Broken stone: pieces about one unit wide in every direction, each a plane tipped
// its own way.

import { lerp, smooth } from "@gaia/numbers";

/** The number of a piece along each side. */
export type Cell = readonly [p: number, q: number, s: number];

export type Place = readonly [u: number, v: number, w: number];

/** A fixed random number, 0 to 1, for three numbers. */
export function chanceAt(a: number, b: number, c: number, k: number): number {
  const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7 + k * 41.3) * 43758.5453;
  return s - Math.floor(s);
}

/** Where the middle of a piece lies along one side. */
const middle = (p: number, q: number, s: number, k: number): number =>
  p + 0.5 + 0.7 * (chanceAt(p, q, s, k) - 0.5);

export interface Tipped {
  /** Where in the piece the point lies from its foot to its head, about -0.5 to 0.5. */
  readonly up: number;
  /** How far the piece stands out there. */
  readonly out: number;
}

/** How a piece lies at a point. `over` is how far its lower edge hangs out before its upper one, as slates do. */
export function tipped(
  [u, v, w]: Place,
  k: number,
  [p, q, s]: Cell,
  over: number,
): Tipped {
  const chance = (n: number): number => chanceAt(p, q, s, k + n) - 0.5;
  const up = v - middle(q, p, s, k + 1);
  return {
    up,
    out:
      chance(6) +
      0.9 *
        (chance(7) * (u - middle(p, q, s, k)) +
          chance(8) * up +
          chance(9) * (w - middle(s, q, p, k + 2))) -
      over * (0.55 + 0.9 * (chance(10) + 0.5)) * up,
  };
}

export interface Piece {
  readonly cell: Cell;
  /** Its own chance number. */
  readonly own: number;
  /** How far the point is from its nearest joint. */
  readonly gap: number;
  /** How far a great mass stands out here, with its joints rounded over. */
  readonly out: number;
}

/** The piece a point lies in, of the breaking that is called `k`. */
export function pieceAt(at: Place, k: number): Piece {
  const [u, v, w] = at;
  const i = Math.floor(u - 0.5);
  const j = Math.floor(v - 0.5);
  const l = Math.floor(w - 0.5);
  let nearest = 9;
  let next = 9;
  let cell: Cell = [i, j, l];
  let beside: Cell = cell;
  for (let n = 0; n < 8; n++) {
    const p = i + (n >> 2);
    const q = j + ((n >> 1) & 1);
    const s = l + (n & 1);
    const d =
      (u - middle(p, q, s, k)) ** 2 +
      (v - middle(q, p, s, k + 1)) ** 2 +
      (w - middle(s, q, p, k + 2)) ** 2;
    if (d < nearest) {
      next = nearest;
      beside = cell;
      nearest = d;
      cell = [p, q, s];
    } else if (d < next) {
      next = d;
      beside = [p, q, s];
    }
  }
  const gap = Math.sqrt(next) - Math.sqrt(nearest);
  const { out } = tipped(at, k, cell, 0);
  return {
    cell,
    own: chanceAt(cell[0], cell[1], cell[2], k + 5),
    gap,
    out:
      gap < 0.2
        ? lerp(
            (out + tipped(at, k, beside, 0).out) / 2,
            out,
            smooth(0, 0.2, gap),
          )
        : out,
  };
}
