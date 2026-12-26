// Plain marks as they lie on the chip, and how many of them show from some distance.

import type { PackedMarks } from "@gaia/pieces";
import { type Layout, Pages, type Spot, bytesOf } from "../chip/strip.ts";

const MARKS: Layout = { texels: 3, across: 512, format: "RGBA16UI" };
/** 50 MB each. */
const ROWS = 4096;

export const pagesOfMarks = (gl: WebGL2RenderingContext): Pages =>
  new Pages(gl, MARKS, ROWS);

/** One bag of marks at one level of detail. */
export interface Level extends Omit<PackedMarks, "words"> {
  readonly spot: Spot;
}

export const bytesOfLevel = ({ count }: Level): number =>
  count * bytesOf(MARKS);

export function holdLevel(
  pages: Pages,
  { words, ...marks }: PackedMarks,
): Level {
  const spot = pages.put(words, marks.count);
  return { ...marks, spot };
}

/** How many marks can be seen from where one of `reach` can. They are sorted by that, so these are the first. */
export function shownOf(
  { count, reach: reaches }: Pick<Level, "count" | "reach">,
  reach: number,
): number {
  if (reaches === undefined || reach <= 0) return count;
  if ((reaches[0] as number) < reach) return 0;
  let [low, high] = [0, reaches.length];
  while (low + 1 < high) {
    const middle = (low + high) >> 1;
    if ((reaches[middle] as number) >= reach) low = middle;
    else high = middle;
  }
  if (high >= reaches.length) return count;
  const share = high / reaches.length;
  return Math.min(count, Math.max(1, Math.ceil(count * share * share)));
}
