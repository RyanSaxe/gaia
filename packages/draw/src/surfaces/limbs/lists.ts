// Which parts of a build's limbs are drawn from how far. The words of the limbs never
// change. A list only names blocks, each a few quads in a row on one piece, so a
// coarser one costs next to nothing. The vertex shader moves corners a little at a time,
// so which list is drawn never shows.
//
// A block is 32 bits: its piece 12, how many steps coarser it is 3, how it is drawn 2,
// and its place in the piece 15.

import {
  type Growth,
  HALVE,
  type PackedSweeps,
  type Ring,
  growthOf,
  headOf,
  ringOf,
} from "@gaia/pieces";
import { smooth } from "@gaia/numbers";
import { FAINT, FLAT, HOW, LEAVES, STRAY } from "./measure.ts";

/** Quads in a block. Near the eye a limb takes large ones, and from afar one or two. */
export const QUADS = [16, 4, 2, 1] as const;
export type Quads = (typeof QUADS)[number];

/** Blocks of one size that lie one after another. */
export interface Blocks {
  readonly start: number;
  readonly count: number;
  readonly quads: Quads;
}

export interface List {
  /** How far a corner may stray for this list to be enough, in meters. */
  readonly stray: number;
  /** Limbs that cover all their pixels, up to `solidTo` meters of stray. */
  readonly solid: Blocks;
  readonly solidTo: number;
  /** Limbs that may be growing pale. */
  readonly fading: Blocks;
}

export interface Lists {
  readonly blocks: readonly number[];
  /** The finest comes first. */
  readonly seen: readonly List[];
  /** What throws the shadow. */
  readonly shade: Blocks;
  /** Whether its free limbs are ropes. They hold things, so they don't leave early. */
  readonly hasRopes: boolean;
}

/** So few of its limbs are free where they are ropes. */
const ROPES = 0.1;

/** Bands that widen faster than this along their length may show their far half, near the eye and farther off: there nobody looks along a limb so steeply that more shows than its flare or the disc of a break. */
const STEEP = { near: 0.15, far: 1.2, from: 0.01 } as const;

/** Each list strays more than the last by this much, finer steps from the second number on. */
const LADDER = { first: 0.001, coarse: 1.5, fine: 1.15, from: 0.03, end: 4 };
/** A list is kept only where it saves three tenths of the last. */
const WORTH = 0.7;

const kept = (count: number, halved: number): number =>
  (count + (1 << halved) - 1) >> halved;

/** How many quads round a limb are drawn: the half that is seen, and some more, as limbs are fluted and taper. */
const front = (sides: number): number =>
  Math.min(sides, (sides >> 1) + 2 + (sides >> 3));

/** What a list has to know of a piece. */
interface Piece extends Growth {
  readonly id: number;
  readonly sides: number;
  readonly radius: number;
  /** Bands that widen fast, each with how fast. */
  readonly steep: readonly (readonly [band: number, slope: number])[];
  /** Up to so many meters of stray all of it covers its pixels. */
  readonly solidTo: number;
}

const far = (
  { middle: [x, y, z] }: Ring,
  { middle: [u, v, w] }: Ring,
): number => Math.hypot(x - u, y - v, z - w);

/** The least girth along a piece, as the vertex shader finds it. */
function leastGirth(rings: readonly Ring[]): number {
  let least = Infinity;
  for (const [i, ring] of rings.entries()) {
    const beside = [rings[i - 1], rings[i + 1]].map((other) =>
      other ? other.radius - far(other, ring) : 0,
    );
    least = Math.min(least, Math.max(ring.radius, ...beside));
  }
  return least;
}

const steepOf = (rings: readonly Ring[]): Piece["steep"] =>
  rings.slice(1).flatMap((ring, band) => {
    const before = rings[band] as Ring;
    const wider = Math.abs(ring.radius - before.radius) - 0.002;
    const slope = wider / Math.max(1e-6, far(ring, before));
    return slope > STEEP.near ? [[band, slope] as const] : [];
  });

function pieceOf(words: Uint32Array, id: number, hasRopes: boolean): Piece {
  const head = headOf(words, id);
  const growth = growthOf(words, id);
  const { from, to, isFree, steps } = growth;
  const rings = Array.from({ length: to - from + 1 }, (_, i) =>
    ringOf(words, head, from + i),
  );
  const last = steps.at(-1);
  const bare = hasRopes ? LEAVES.free : LEAVES.bare;
  const leave = isFree ? bare : LEAVES.usual;
  // When its first limb may begin to go, and when it is thinner than a pixel, each with some to spare.
  const goes =
    last?.halve === HALVE.gone ? (0.7 * last.stray) / leave / 1.41 : 1e9;
  const thins = leastGirth(rings) * (STRAY.pixels / 0.5);
  return {
    ...growth,
    id,
    sides: head.sides,
    radius: head.radius,
    steep: head.sides > 4 ? steepOf(rings) : [],
    solidTo: Math.min(goes, thins) * 0.8,
  };
}

/** Quads of a piece from `from` to `to`, drawn as `name` says. */
interface Need {
  readonly name: number;
  readonly from: number;
  readonly to: number;
}

/** How often the sides and rings of a piece are halved for some stray, or nothing where it is gone. */
function halvedFor(
  { steps }: Piece,
  stray: number,
  leave: number,
):
  | { readonly step: number; readonly sides: number; readonly rings: number }
  | undefined {
  let [sides, rings] = [0, 0];
  for (const [step, { halve, stray: own }] of steps.entries()) {
    const isLast = halve === HALVE.gone;
    if (own > stray * (isLast ? leave : 1)) return { step, sides, rings };
    if (isLast) return undefined;
    sides += halve & 1;
    rings += halve >> 1;
  }
  return { step: steps.length, sides, rings };
}

/** Runs of bands that are drawn whole and by half in turn. The next step may stretch a band over the one beside it, so they are told apart in pairs. */
function runsOf(
  { steep }: Piece,
  stray: number,
  halved: number,
  bands: number,
): readonly { from: number; to: number; isWhole: boolean }[] {
  const isWhole = new Uint8Array(bands + 1);
  for (const [band, slope] of steep) {
    if (stray >= STEEP.from && slope <= STEEP.far) continue;
    const pair = (band >> (halved + 1)) << 1;
    isWhole.fill(1, pair, Math.min(pair + 2, bands));
    isWhole[pair] = 1;
  }
  const runs = [];
  let from = 0;
  for (let band = 1; band <= bands; band++) {
    if (band < bands && isWhole[band] === isWhole[from]) continue;
    runs.push({ from, to: band, isWhole: isWhole[from] === 1 });
    from = band;
  }
  return runs;
}

/** What of a piece is drawn when corners may stray so far. */
function needsOf(piece: Piece, stray: number, leave: number): readonly Need[] {
  const halved = halvedFor(piece, stray, leave);
  if (!halved) return [];
  const { sides: s, rings: r, step } = halved;
  const sides = kept(piece.sides, s);
  const bands = kept(piece.to - piece.from, r);
  const named = (how: number): number => piece.id | (step << 12) | (how << 15);
  if (sides <= FLAT.sides && stray >= FLAT.narrow * piece.radius) {
    return [{ name: named(HOW.strip), from: 0, to: bands }];
  }
  const whole = sides + 1;
  const half = front(sides);
  if (half === sides) {
    return [{ name: named(HOW.whole), from: 0, to: bands * whole - 1 }];
  }
  return runsOf(piece, stray, r, bands).map(({ from, to, isWhole }) => {
    const row = isWhole ? whole : half + 1;
    const how = isWhole ? HOW.whole : HOW.half;
    return { name: named(how), from: from * row, to: to * row - 1 };
  });
}

/** The shadow of a piece is its outline alone. */
function shadeOf(piece: Piece): readonly Need[] {
  const halved = halvedFor(piece, STRAY.shade, LEAVES.shade);
  if (!halved) return [];
  const { rings, step } = halved;
  const outline = piece.id | (step << 12) | (HOW.strip << 15);
  const bands = kept(piece.to - piece.from, rings);
  return [{ name: outline, from: 0, to: bands }];
}

/** The size of blocks that takes the fewest corners. A small block costs somewhat more than its corners, more so where a limb is near. */
function sizeFor(needs: readonly Need[], extra: number): Quads {
  let [best, least]: [Quads, number] = [QUADS[0], Infinity];
  for (const quads of QUADS) {
    const blocks = needs.reduce(
      (n, { from, to }) => n + Math.ceil(to / quads) - Math.floor(from / quads),
      0,
    );
    const cost = blocks * (quads + 1) * (quads === QUADS[0] ? 1 : extra);
    if (cost < least) [best, least] = [quads, cost];
  }
  return best;
}

/** Names the blocks of what is needed at the end of a list. */
function name(into: number[], needs: readonly Need[], extra: number): Blocks {
  const start = into.length;
  const quads = sizeFor(needs, extra);
  for (const need of needs) {
    const first = Math.floor(need.from / quads);
    for (let q = first; q * quads < need.to; q++) {
      into.push((need.name | (q << 17)) >>> 0);
    }
  }
  return { start, count: into.length - start, quads };
}

const EXTRA = { near: 1.7, far: 1.1, from: 0.02 } as const;

/** Whether a piece covers all its pixels for as long as this list is drawn, and some more. What is flat is far away and thin. */
function isSolid(
  { solidTo }: Piece,
  [first]: readonly Need[],
  stray: number,
): boolean {
  const isFlat = first !== undefined && first.name >> 15 === HOW.strip;
  return !isFlat && stray < 1.5 && stray * 2.2 < solidTo;
}

function seenList(
  into: number[],
  pieces: readonly Piece[],
  stray: number,
  hasRopes: boolean,
): List {
  const faint = hasRopes ? 0 : smooth(FAINT[0], FAINT[1], stray);
  const free = LEAVES.free + (LEAVES.bare - LEAVES.free) * faint;
  const solid: Need[] = [];
  const fading: Need[] = [];
  let solidTo = Infinity;
  for (const piece of pieces) {
    const needs = needsOf(piece, stray, piece.isFree ? free : LEAVES.usual);
    if (needs.length === 0) continue;
    if (isSolid(piece, needs, stray)) {
      solidTo = Math.min(solidTo, piece.solidTo);
      solid.push(...needs);
    } else fading.push(...needs);
  }
  const extra = stray < EXTRA.from ? EXTRA.near : EXTRA.far;
  return {
    stray,
    solid: name(into, solid, extra),
    solidTo,
    fading: name(into, fading, extra),
  };
}

const quadsIn = ({ solid, fading }: List): number =>
  solid.count * solid.quads + fading.count * fading.quads;

/** All lists of a build's limbs. */
export function listsOf({
  words,
  pieces: count,
}: Pick<PackedSweeps, "pieces" | "words">): Lists {
  const ids = Array.from({ length: count }, (_, id) => id);
  const free = ids.filter((id) => growthOf(words, id).isFree).length;
  const hasRopes = free < ROPES * count;
  const pieces = ids.map((id) => pieceOf(words, id, hasRopes));
  const blocks: number[] = [];
  const seen: List[] = [];
  const { first, coarse, fine, from, end } = LADDER;
  let stray: number = first;
  while (stray < end) {
    const start = blocks.length;
    const list = seenList(blocks, pieces, stray, hasRopes);
    const last = seen.at(-1);
    if (last && quadsIn(list) > WORTH * quadsIn(last)) blocks.length = start;
    else seen.push(list);
    // Once all is gone, no farther one has anything.
    if (list.solid.count + list.fading.count === 0) break;
    stray *= stray < from ? coarse : fine;
  }
  const shade = name(blocks, pieces.flatMap(shadeOf), EXTRA.far);
  return { blocks, seen, shade, hasRopes };
}
