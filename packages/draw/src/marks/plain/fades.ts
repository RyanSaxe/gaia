// At which distances the levels of a bag take over from each other. In between both
// are drawn, and each mark goes or comes by its own rank.

/** From, in full, until, gone: meters from the eye. */
export type Fade = readonly [
  from: number,
  whole: number,
  until: number,
  gone: number,
];

export const ALWAYS: Fade = [-10, -5, 99_999, 99_999];
/** A bed of flowers goes as a whole, long before its cell takes over. */
export const FLOWERS: Fade = [-10, -5, 75, 105];

/** Half the size of a usual mark in CSS pixels, below which the next level is enough, and the least distance for that. */
const MIDDLE = 5.5;
const FAR = 3.1;
const NEAREST = { building: 32, other: 24 } as const;
const LEAST_RADIUS = 0.088;
const EASE = { from: 0.86, to: 1.14 } as const;

export type Rank = "near" | "middle" | "far";

/** What the levels of a bag go by. */
export interface Fading {
  /** Half the size of a usual mark, as large as the largest thing has it. */
  readonly radius: number;
  /** CSS pixels of a meter at a distance of one. */
  readonly pixels: number;
  readonly isBuilding: boolean;
}

/** Where a level begins, but for the first of a bag. */
const beginsOf = (
  { radius, pixels, isBuilding }: Fading,
  rank: Rank,
): number => {
  const size = Math.max(LEAST_RADIUS, radius) * pixels;
  const nearest = isBuilding ? NEAREST.building : NEAREST.other;
  const middle = Math.max(nearest, size / MIDDLE);
  return rank === "far" ? Math.max(middle * 1.5, size / FAR) : middle;
};

/** The distances for a level, which comes after `was` and before `next` where there are such. */
export function fadeOf(
  fading: Fading,
  was: Rank | undefined,
  rank: Rank,
  next: Rank | undefined,
): Fade {
  let [from, whole, until, gone] = ALWAYS;
  if (was !== undefined) {
    const begins = beginsOf(fading, rank);
    [from, whole] = [begins * EASE.from, begins * EASE.to];
  }
  if (next !== undefined) {
    const ends = beginsOf(fading, next);
    [until, gone] = [ends * EASE.from, ends * EASE.to];
    if (until < whole) {
      // Two changes that would overlap follow each other.
      whole = Math.max(from + 2, (whole + until) * 0.5);
      until = whole;
      gone = Math.max(gone, until + 6);
    }
  }
  return [from, whole, until, gone];
}
