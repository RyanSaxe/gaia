// A row of the marks of parts or clumps: so many uses of one run, for one thing.

import { PER_STAND } from "../../view/stand.ts";
import { LEAST, MOST } from "../chip/calls.ts";
import type { Country } from "../patch.ts";
import type { HeldRun, HeldUses } from "./uses.ts";

/** Numbers of a row, eight attributes of four:
 *   0  the stand
 *   8  low corner 3, the height up to which it leans
 *  12  size of the box 3, the pixels at which marks leave
 *  16  its first use, how many, marks of each, row of the picture * 8 + level
 *  20  two palettes or -1, where it hands over, its first head
 *  24  rectangle of the palettes and their shares, or in 25 how much larger the marks of a crown join */
export const ROW = 32;
export const AT = { start: 16, count: 17, slots: 18 } as const;

/** How a run is drawn. */
export interface Drawing {
  readonly drape: number;
  readonly isShaded: boolean;
  /** Marks shrink away round so many pixels, and flowers round so many below zero. 0 leaves all. */
  readonly leave: number;
  /** The least distance to reckon with. */
  readonly near: number;
  readonly country?: Country | undefined;
  /** Above zero only what lies beyond about so many meters is drawn, below zero only what lies nearer, and between them both. */
  readonly cut: number;
  /** How many times larger the marks of a crown join than others near by, and more so with distance. 0 for all that is no crown. */
  readonly crown: number;
}

/** Some uses of a run that show the same: from which on, how many, how many marks of each, and of which level. */
export interface Share {
  readonly from: number;
  readonly count: number;
  readonly slots: number;
  readonly level: number;
}

/** Writes row `i` of a list, for the stand whose eight numbers begin at `at`. */
export function writeRow(
  rows: Float32Array,
  i: number,
  { uses, run }: { readonly uses: HeldUses; readonly run: HeldRun },
  { stands, at }: { readonly stands: Float32Array; readonly at: number },
  { drape, leave, country, cut, crown }: Drawing,
  { from, count, slots, level }: Share,
): void {
  const o = i * ROW;
  for (let k = 0; k < PER_STAND; k++) rows[o + k] = stands[at + k] as number;
  rows.set(uses.low, o + 8);
  rows[o + 11] = drape;
  rows.set(uses.size, o + 12);
  rows[o + 15] = leave;
  rows[o + AT.start] = run.start + from;
  rows[o + AT.count] = count;
  rows[o + AT.slots] = slots;
  rows[o + 19] = uses.spot.at * 8 + level;
  rows[o + 20] = country?.first ?? -1;
  rows[o + 21] = country?.second ?? -1;
  rows[o + 22] = cut;
  rows[o + 23] = uses.table?.at ?? 0;
  if (country) {
    rows.set(country.box, o + 24);
    rows.set(country.shares, o + 28);
  } else {
    rows.fill(0, o + 24, o + ROW);
    rows[o + 25] = crown;
  }
}

/** How many marks a row has room for that shows `slots` marks of each of so many uses, or of the first of them. */
export function squaresFor(count: number, slots: number): number {
  let room = LEAST;
  while (room < MOST && room < count * slots) room *= 4;
  // One that would be half empty is cut in two.
  return room > LEAST && count * slots < 0.6 * room ? room / 4 : room;
}
