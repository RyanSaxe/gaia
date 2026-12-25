// Keeps a yard to its budget of marks: some go, evenly, and the others grow to cover
// for them.

import type { Bag, Paint } from "@gaia/forms";

/** The share of its marks that each bag keeps from across the way and from far off. A yard paints into no others. */
const KEEP = {
  leaves: [0.42, 0.065],
  bloom: [0.4, 0.05],
  canopy: [0.7, 0.3],
  solids: [0.5, 0.1],
  grass: [0.3, 0],
  stains: [0.5, 0],
} as const satisfies Partial<Record<Bag, readonly [near: number, far: number]>>;
type Used = keyof typeof KEEP;
const USED = Object.keys(KEEP) as Used[];

/** What a bag keeps at a distance. */
export const keptAt = (bag: Used, detail: 0 | 1 | 2): number =>
  detail === 0 ? 1 : KEEP[bag][detail === 1 ? 0 : 1];

/** Leaves each bag the share of its marks that `share` gives it. The rest grow to cover for them, up to `most` times their size. The bags go one after another, and `share` may ask what is left. */
export function thin(
  paint: Paint,
  share: (bag: Used) => number,
  most: number,
): void {
  const growth = (keep: number): number => Math.min(most, 1 / Math.sqrt(keep));
  paint.placeAgain(
    paint.placed.flatMap((at) => {
      const keep = share(at.bag as Used);
      if (keep >= 1) return [at];
      if (keep <= 0) return [];
      return [
        {
          ...at,
          full: (at.full ?? 1) * keep,
          marks: Math.round(at.marks * keep),
          mark: (at.mark ?? at.size) * growth(keep),
        },
      ];
    }),
  );
  for (const bag of USED) {
    const keep = share(bag);
    if (keep >= 1) continue;
    const stays = (i: number): boolean =>
      Math.floor((i + 1) * keep) > Math.floor(i * keep);
    paint.bags[bag].thin(stays, keep > 0 ? growth(keep) : 1);
  }
}

const append = <T>(to: T[], from: readonly T[]): void => {
  for (const one of from) to.push(one);
};

/** Lays all of one paint over another as it is. */
export function join(to: Paint, from: Paint): void {
  for (const bag of USED) append(to.bags[bag].numbers, from.bags[bag].numbers);
  for (const solid of ["wood", "built"] as const) {
    append(to[solid].positions, from[solid].positions);
    append(to[solid].normals, from[solid].normals);
    append(to[solid].rows, from[solid].rows);
    append(to[solid].tone, from[solid].tone);
    append(to[solid].sweeps, from[solid].sweeps);
  }
  append(to.washes, from.washes);
  to.placeAgain([...to.placed, ...from.placed]);
}
