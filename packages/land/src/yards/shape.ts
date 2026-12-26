import { NO_NOTES, type Point } from "@gaia/plan";
import { type PackedYards, yardsOf } from "./packed.ts";
import { type Yard, isWithin } from "./yard.ts";

/** What somebody who walks or reads the map has to know of a yard. */
export interface YardShape extends Pick<
  Yard,
  "id" | "rim" | "signs" | "turn" | "x" | "z"
> {
  /** Before the door, where its path begins. */
  readonly door?: Point;
}

export function shapesOf(yards: PackedYards): YardShape[] {
  const yardAt = yardsOf(yards, NO_NOTES);
  return yards.places.map((_, i) => {
    const { id, x, z, turn, rim, signs, path } = yardAt(i);
    const door = path?.[0];
    return {
      id,
      x,
      z,
      turn,
      rim,
      ...(signs && { signs }),
      ...(door && { door }),
    };
  });
}

/** Whether a place lies in a yard or within so many meters of its edge. */
export const isInYard = (
  yard: YardShape,
  x: number,
  z: number,
  spare = 0,
): boolean => isWithin(yard, x, z, -spare);
