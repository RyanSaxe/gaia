// How a sweep gives up its sides and rings as it goes away.

import type { Vec3 } from "@gaia/numbers";
import { HALVE, type Halve, STEPS } from "./format.ts";

/** A sweep thinner than a pixel is drawn a pixel wide in a paler color. It has gone when its width is this part of half a pixel. Then it covers a quarter of its pixel. */
const FAINT = 0.5;

/** A sweep as it will be drawn, measured. */
export interface Measured {
  readonly sides: number;
  /** Its corners, all of one ring after another. */
  readonly corners: Float64Array;
  readonly middles: readonly Vec3[];
  /** How far along the line each ring lies, and how wide it is, in meters. */
  readonly along: readonly number[];
  readonly wide: readonly number[];
}

export interface Step {
  readonly halve: Halve;
  /** How far the surface strays from here on, in meters. */
  readonly error: number;
}

/** A run of rings that grows coarser by itself. */
export interface Piece {
  readonly from: number;
  readonly to: number;
  readonly steps: readonly Step[];
}

const kept = (count: number, halvings: number): number =>
  Math.ceil(count / 2 ** halvings);

/** The round of a ring with so many corners beside a circle's. Fewer corners make a ring thinner, so it is widened by as much, and a limb keeps its mean width at every distance. */
const roundOf = (sides: number): number => sides * Math.sin(Math.PI / sides);

/** Halvings of sides and rings. */
interface Halved {
  readonly sides: number;
  readonly rings: number;
}

/** The farthest any corner of a piece lies from the same surface with its sides and rings halved. */
function strays(
  { sides, corners, middles, along }: Measured,
  { from, to }: Pick<Piece, "from" | "to">,
  halved: Halved,
): number {
  const [byRing, bySide] = [2 ** halved.rings, 2 ** halved.sides];
  const wide = roundOf(sides) / roundOf(kept(sides, halved.sides));
  let most = 0;
  for (let i = from; i <= to; i++) {
    const i0 = i === to ? to : i - ((i - from) % byRing);
    const i1 = Math.min(i0 + byRing, to);
    const [begin, end] = [along[i0] as number, along[i1] as number];
    const u = ((along[i] as number) - begin) / Math.max(1e-9, end - begin);
    const [c0, c1] = [middles[i0] as Vec3, middles[i1] as Vec3];
    for (let k = 0; k < sides; k++) {
      const k0 = k - (k % bySide);
      const k1 = Math.min(k0 + bySide, sides);
      const v = (k - k0) / (k1 - k0);
      const next = k1 === sides ? 0 : k1;
      const a = (i0 * sides + k0) * 3;
      const b = (i0 * sides + next) * 3;
      const f = (i1 * sides + k0) * 3;
      const e = (i1 * sides + next) * 3;
      const p = (i * sides + k) * 3;
      let square = 0;
      for (let x = 0; x < 3; x++) {
        const m0 = c0[x] as number;
        const m1 = c1[x] as number;
        const ax = corners[a + x] as number;
        const fx = corners[f + x] as number;
        const bx = corners[b + x] as number;
        const ex = corners[e + x] as number;
        const l = m0 + (ax + (bx - ax) * v - m0) * wide;
        const m = m1 + (fx + (ex - fx) * v - m1) * wide;
        const d = l + (m - l) * u - (corners[p + x] as number);
        square += d * d;
      }
      if (square > most) most = square;
    }
  }
  return Math.sqrt(most);
}

/** How many halvings a piece needs until nothing is left to halve. */
function halvingsOf(sides: number, rings: number): number {
  let need = 0;
  for (let s = sides; kept(s, 1) >= 3; s = kept(s, 1)) need++;
  for (let r = rings; r > 1; r = kept(r, 1)) need++;
  return need;
}

/** A ring keeps three sides at least. */
const canHalve = (sides: number, halvings: number): boolean =>
  kept(sides, halvings + 1) >= 3;

/** What to halve next so that a piece strays least. `isShort` allows both at once. */
function cheapest(
  sweep: Measured,
  piece: Pick<Piece, "from" | "to">,
  { sides, rings }: Halved,
  isShort: boolean,
): { readonly halve: Halve; readonly stray: number } | undefined {
  const more = (s: number, r: number): number =>
    strays(sweep, piece, { sides: sides + s, rings: rings + r });
  const canSides = canHalve(sweep.sides, sides);
  const canRings = kept(piece.to - piece.from, rings) > 1;
  if (!canSides && !canRings) return undefined;
  const bySides = canSides ? more(1, 0) : 1e9;
  const byRings = canRings ? more(0, 1) : 1e9;
  const byBoth = canSides && canRings && isShort ? more(1, 1) : 1e9;
  const least = Math.min(bySides, byRings);
  if (byBoth < 1.6 * least) return { halve: HALVE.both, stray: byBoth };
  const halve = bySides <= byRings ? HALVE.sides : HALVE.rings;
  return { halve, stray: least };
}

/** In what order a piece gives up its sides and rings, and how far it strays each time. Last it leaves itself, once it is as thin as that. */
function stepsOf(
  sweep: Measured,
  piece: Pick<Piece, "from" | "to">,
): readonly Step[] {
  const { sides, wide } = sweep;
  const { from, to } = piece;
  const gone = Math.max(...wide.slice(from, to + 1)) / FAINT;
  const steps: Step[] = [];
  let halved: Halved = { sides: 0, rings: 0 };
  let need = halvingsOf(sides, to - from);
  let last = 0;
  while (steps.length < STEPS - 1) {
    const isShort = need > STEPS - 1 - steps.length;
    const found = cheapest(sweep, piece, halved, isShort);
    if (found === undefined) break;
    const { halve, stray } = found;
    const error = Math.max(stray, last * 1.4);
    if (error >= gone) break;
    halved = {
      sides: halved.sides + (halve & 1),
      rings: halved.rings + (halve >> 1),
    };
    need -= (halve & 1) + (halve >> 1);
    steps.push({ error, halve });
    last = error;
  }
  return [...steps, { error: Math.max(gone, last * 1.4), halve: HALVE.gone }];
}

/** How many triangles a piece takes where it may stray by `error` meters. */
function trianglesOf(
  { from, to, steps }: Piece,
  sides: number,
  error: number,
): number {
  let [s, r] = [0, 0];
  for (const { halve, error: since } of steps) {
    if (since > error) break;
    if (halve === HALVE.gone) return 0;
    s += halve & 1;
    r += halve >> 1;
  }
  return 2 * kept(sides, s) * kept(to - from, r);
}

/** Where a sweep may be cut, in shares of its rings. */
const CUTS = [0.1, 0.17, 0.25, 0.35, 0.5, 0.65, 0.75, 0.83, 0.9] as const;

/** A piece more has to earn its place. */
const priceOf = (pieces: readonly { readonly sum: number }[]): number =>
  pieces.reduce((n, { sum }) => n + sum, 0) * (1 + 0.12 * (pieces.length - 1));

/** Cuts a sweep in two or three where that saves a good part of its triangles over a whole wood: roots, bole and torn top each go their own way. Pieces lap by one ring, so no gap opens where they grow coarser at different times. */
export function piecesOf(sweep: Measured): readonly Piece[] {
  const last = sweep.along.length - 1;
  const known = new Map<number, { piece: Piece; sum: number }>();
  const costOf = (from: number, to: number): { piece: Piece; sum: number } => {
    const had = known.get(from * 64 + to);
    if (had !== undefined) return had;
    const piece = { from, to, steps: stepsOf(sweep, { from, to }) };
    const sum = [4, 8, 16, 32, 64].reduce(
      (n, mm) => n + trianglesOf(piece, sweep.sides, mm / 1000),
      0,
    );
    known.set(from * 64 + to, { piece, sum });
    return { piece, sum };
  };
  const cuts =
    last < 11 ? [] : [...new Set(CUTS.map((t) => Math.round(t * last)))];
  const tries = [
    [costOf(0, last)],
    ...cuts.flatMap((a, i) => [
      [costOf(0, a + 1), costOf(a, last)],
      ...cuts
        .slice(i + 2)
        .map((b) => [costOf(0, a + 1), costOf(a, b + 1), costOf(b, last)]),
    ]),
  ];
  return tries
    .reduce((a, b) => (priceOf(b) < priceOf(a) ? b : a))
    .map(({ piece }) => piece);
}
