// What the parts of a home are painted with. A part that lies on something has y up
// the surface and z out of it. One that stands has y up and nothing else fixed.

import type { Vec3 } from "@gaia/numbers";
import { ACROSS } from "../beds/chance.ts";
import type { Mark, Marks } from "../paint/marks.ts";
import { type PaintsPart, type Place, rankOf } from "../paint/paint.ts";

/** Once round, as the shared parts of a home count it. */
export const ROUND = 6.2832;

export const OUT: Vec3 = [0, 0, 1];
export const RIGHT: Vec3 = [1, 0, 0];

/** How far the marks of such a mass keep the way they face themselves, for a form that is kept by `k`. */
export const calm = (k: number): Pick<Place, "light" | "own"> => ({
  light: ACROSS,
  own: k / (k + 0.85),
});

/**
 * Adds marks so that the first in the list are the last to go when a use shows
 * only a share of them. So every part lists first what should outlast the rest. In
 * a clump of leaves that is its middle: a clump at the edge of a climber is a
 * smaller clump, and never a thinner one that reaches as far.
 */
export function lay(marks: Marks, list: readonly Mark[]): void {
  const slots = list.map((_, i) => i).toSorted((a, b) => rankOf(a) - rankOf(b));
  const out: Mark[] = [];
  for (const [i, mark] of list.entries()) out[slots[i] as number] = mark;
  for (const mark of out) marks.add(mark);
}

/** Those nearest the middle first, for a part that lies, and for one on the ground. */
export const inward = (list: readonly Mark[]): Mark[] => fromMiddle(list, 1);
export const inwardOnGround = (list: readonly Mark[]): Mark[] =>
  fromMiddle(list, 2);

const fromMiddle = (list: readonly Mark[], k: 1 | 2): Mark[] =>
  list.toSorted(
    ({ p: a }, { p: b }) => a[0] ** 2 + a[k] ** 2 - b[0] ** 2 - b[k] ** 2,
  );

/** A part, how many ways it is painted, and the bag that says how it takes the light. */
export interface Kind {
  readonly many: number;
  readonly bag: Place["bag"];
  readonly paintIt: PaintsPart;
}
export const leafy = (many: number, paintIt: PaintsPart): Kind => ({
  many,
  bag: "leaves",
  paintIt,
});
export const blooming = (many: number, paintIt: PaintsPart): Kind => ({
  many,
  bag: "bloom",
  paintIt,
});
export const solid = (many: number, paintIt: PaintsPart): Kind => ({
  many,
  bag: "solids",
  paintIt,
});
