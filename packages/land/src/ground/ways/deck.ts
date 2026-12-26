// What a way passes over water on: where the boards of a bridge lie, for whoever builds
// them and for whoever walks on them, and how a row of stones is walked.

import { clamp, lerp } from "@gaia/numbers";
import type { MeasuredLand } from "../../held.ts";
import type { Crossing } from "./tracks.ts";

/** How far a deck runs onto dry earth past the water, in meters. */
export const ASHORE = 0.95;

/** What one walks on over water, in meters: the boards of a bridge, or a row of stones as if it had no gaps. */
export interface Deck {
  readonly x: number;
  readonly z: number;
  /** Which way it leads. */
  readonly turn: number;
  /** Half its length and half its width. */
  readonly reach: number;
  readonly wide: number;
  /** The height of its top at both ends, and how far it rises between them. */
  readonly ends: readonly [number, number];
  readonly camber: number;
}

/** Where a point lies against something that a way leads over, in meters along the way and across it. */
export function against(
  { x: ox, z: oz, turn }: Pick<Crossing, "turn" | "x" | "z">,
  x: number,
  z: number,
): readonly [along: number, across: number] {
  const dx = x - ox;
  const dz = z - oz;
  const s = Math.sin(turn);
  const k = Math.cos(turn);
  return [dx * s + dz * k, dx * k - dz * s];
}

/** Half the width of a deck. */
export const broadOf = ({ halfWay }: Pick<Crossing, "halfWay">): number =>
  clamp(halfWay * 0.92, 0.6, 1.5);

/** The deck of a crossing: from bank to bank, clear of the water, with a small camber. */
export function deckOf(
  c: Crossing,
  height: (x: number, z: number) => number,
): Deck {
  const { x, z, turn, half, level } = c;
  const reach = half + ASHORE;
  const end = (e: number): number =>
    Math.max(
      height(x + Math.sin(turn) * e * reach, z + Math.cos(turn) * e * reach) +
        0.05,
      level + 0.16,
    );
  return {
    x,
    z,
    turn,
    reach,
    wide: broadOf(c),
    ends: [end(-1), end(1)],
    camber: 0.05 + 0.05 * half,
  };
}

/** How far a row of stones runs onto dry earth, how wide it is walked, and how far the stones stand out of the water, in meters. */
const STONES = { ashore: 0.35, wide: 0.45, clear: 0.095 } as const;

/** A row of stepping stones, walked on the level from one to the next. */
function rowOf(
  { x, z, turn, half, level }: Crossing,
  height: (x: number, z: number) => number,
): Deck {
  const reach = half + STONES.ashore;
  const end = (e: number): number =>
    Math.max(
      height(x + Math.sin(turn) * e * reach, z + Math.cos(turn) * e * reach),
      level + STONES.clear,
    );
  const ends = [end(-1), end(1)] as const;
  return { x, z, turn, reach, wide: STONES.wide, ends, camber: 0 };
}

/** The top of a deck, so many meters along it. */
export function topAt({ reach, ends, camber }: Deck, along: number): number {
  const u = clamp(along / reach, -1, 1);
  return lerp(...ends, (u + 1) / 2) + camber * Math.cos(u * 1.5708);
}

/** The top of a deck at a place, or nothing beside it. */
export function onDeck(deck: Deck, x: number, z: number): number | undefined {
  const [u, v] = against(deck, x, z);
  if (Math.abs(u) > deck.reach || Math.abs(v) > deck.wide) return undefined;
  return topAt(deck, u);
}

/** What one walks on at all crossings of a land. */
export const decksOf = ({ held, height }: MeasuredLand): Deck[] =>
  held.tracks.crossings.map((crossing) =>
    (crossing.by === "planks" ? deckOf : rowOf)(crossing, height),
  );
