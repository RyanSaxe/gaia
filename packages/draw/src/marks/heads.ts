// What a head of a part or of a clump says. The heads of clumps also say how far from
// their count the marks lie.
//
// The marks of a clump are counted through the cell that uses it, while its set lies
// on the chip once for all cells. The shader works out a mark's chance from its count,
// and a float has no fraction left at the large numbers of the whole picture: whole
// clumps would change their look at once. So the count stays small, and the levels
// carry the distance to where the set really lies.

/** Numbers of a head (parts/library.ts in `@gaia/pieces`). */
export const HEAD_NUMBERS = 12;
/** Levels are told in three bits, and above them the distance in steps of so many marks. */
export const LEVELS = 8;
export const FAR_STEP = 16;
/** A float says whole numbers up to 2 ** 24 exactly. So many marks can lie on the chip. */
export const MOST_MARKS = (2 ** 24 / LEVELS) * FAR_STEP;

/** A head whose marks are counted from `count` on, and lie `distance` further. */
export function placed(
  heads: Float32Array,
  h: number,
  count: number,
  distance: number,
): void {
  heads[h + 3] = (heads[h + 3] as number) + count;
  heads[h + 7] = (heads[h + 7] as number) + (distance / FAR_STEP) * LEVELS;
}
