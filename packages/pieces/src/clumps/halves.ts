// Parts marks by where they stand.

import { PER_MARK } from "@gaia/forms";
import type { Few, Marks } from "./parents.ts";

/** The longest side of the box some marks lie in, their height counting `flat` times. */
function longestOf(d: Marks, few: Few, flat: number): 0 | 1 | 2 {
  let [x0, y0, z0] = [1e9, 1e9, 1e9];
  let [x1, y1, z1] = [-1e9, -1e9, -1e9];
  for (let k = 0; k < few.length; k++) {
    const o = (few[k] as number) * PER_MARK;
    const [x, y, z] = [d[o] as number, d[o + 1] as number, d[o + 2] as number];
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
    z0 = Math.min(z0, z);
    z1 = Math.max(z1, z);
  }
  const [wide, high, deep] = [x1 - x0, (y1 - y0) * flat, z1 - z0];
  if (wide >= high && wide >= deep) return 0;
  return high >= deep ? 1 : 2;
}

/** Sorts some marks in place just so far that the first `first` of them lie before the rest along an axis. */
function parted(d: Marks, few: Few, axis: number, first: number): void {
  const along = (k: number): number =>
    d[(few[k] as number) * PER_MARK + axis] as number;
  let [low, high] = [0, few.length - 1];
  while (low < high) {
    const middle = along((low + high) >> 1);
    let [l, h] = [low, high];
    while (l <= h) {
      while (along(l) < middle) l++;
      while (along(h) > middle) h--;
      if (l > h) break;
      const other = few[l] as number;
      few[l++] = few[h] as number;
      few[h--] = other;
    }
    if (first <= h) high = h;
    else if (first >= l) low = l;
    else return;
  }
}

/** Parts marks across the longest side of their box, in place, so that the first `first` lie on one side. */
export function halves(
  d: Marks,
  few: Few,
  flat: number,
  first = Math.ceil(few.length / 2),
): readonly [Few, Few] {
  parted(d, few, longestOf(d, few, flat), first);
  return [few.subarray(0, first), few.subarray(first)];
}

/** Parts marks at the widest gap there is between them sideways, so that no stem is cut in two. */
export function apart(d: Marks, few: Few): readonly [Few, Few] {
  let [best, wide, at] = [few, -1, 0];
  for (const axis of [0, 2]) {
    const along = (i: number): number => d[i * PER_MARK + axis] as number;
    const sorted = few.toSorted((a, b) => along(a) - along(b));
    for (let k = 1; k < sorted.length; k++) {
      const gap = along(sorted[k] as number) - along(sorted[k - 1] as number);
      if (gap <= wide) continue;
      [best, wide, at] = [sorted, gap, k];
    }
  }
  return [best.subarray(0, at), best.subarray(at)];
}

export const allOf = (count: number): Few =>
  Uint32Array.from({ length: count }, (_, i) => i);

/** Cuts marks into groups of at most `most` neighbors, all but the last of a branch full. */
export function groupsOf(
  d: Marks,
  few: Few,
  flat: number,
  most: number,
): Few[] {
  if (few.length === 0) return [];
  if (few.length <= most) return [few];
  const half = Math.max(1, Math.round(few.length / most / 2)) * most;
  const parts = halves(d, few, flat, Math.min(half, few.length - 1));
  return parts.flatMap((part) => groupsOf(d, part, flat, most));
}
