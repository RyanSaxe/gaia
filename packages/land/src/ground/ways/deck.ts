// The decks on which a way passes over water: where their boards lie, for whoever
// builds them and for whoever walks on them.

import { clamp, lerp } from "@gaia/numbers";
import type { MeasuredLand } from "../../held.ts";
import type { Crossing } from "./tracks.ts";

/** How far a deck runs onto dry earth past the water, in meters. */
export const ASHORE = 0.95;

/** The boards of a bridge, in meters. */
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

/** All decks of a land. */
export const decksOf = ({ held, height }: MeasuredLand): Deck[] =>
  held.tracks.crossings
    .filter(({ by }) => by === "planks")
    .map((crossing) => deckOf(crossing, height));
