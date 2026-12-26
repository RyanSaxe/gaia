// Uses of parts and of clumps as they lie on the chip, with what has to be known of
// them to choose their marks.

import type { Placements, Run, UsedClumps } from "@gaia/pieces";
import { LOOK_OF, type Look } from "../bags.ts";
import { type Layout, Pages, type Spot, bytesOf } from "../chip/strip.ts";
import { FACTS, type Library, blocksOf } from "./blocks.ts";
import type { Table } from "./clumps.ts";
import { Kept } from "./kept.ts";

/** Uses are packed in whole rows of 256, and the shader asks for a row, so a row is what is given out. */
const ROW = 256;
const USES: Layout = { texels: 3 * ROW, across: 1, format: "RGBA16UI" };
/** 50 MB each. */
const ROWS = 8192;

export const pagesOfUses = (gl: WebGL2RenderingContext): Pages =>
  new Pages(gl, USES, ROWS);

/** Uses that choose their level together. A clump has as many marks as many parts. */
const TOGETHER = { parts: 64, clumps: 8 } as const;

export interface HeldRun extends Pick<Run, "start" | "count" | "ball"> {
  readonly look: Look;
  /** Whether its clumps take over from parts, by distance. */
  readonly isFollowing: boolean;
  /** How often its marks join, and how many a use shows at most. */
  readonly levels: number;
  readonly most: number;
  /** Its largest mark, and the largest narrow side among them, in meters. */
  readonly radius: number;
  readonly stem: number;
  readonly blocks: Float32Array;
  /** The rows of a run that lies in the world's own meters. */
  readonly kept: Kept;
}

export interface HeldUses extends Pick<Placements, "low" | "size"> {
  readonly spot: Spot;
  /** Uses in a block. */
  readonly each: number;
  /** The heads that they count through. Parts have one library for all. */
  readonly table?: Table;
  readonly runs: readonly HeldRun[];
}

function stemOf(blocks: Float32Array): number {
  let stem = 0;
  for (let o = 0; o < blocks.length; o += FACTS) {
    stem = Math.max(stem, blocks[o + 7] as number);
  }
  return stem;
}

function holdUses(
  pages: Pages,
  placements: Placements,
  library: Library,
  { table, follows }: { table?: Table; follows?: readonly boolean[] } = {},
): HeldUses {
  const { words, count, low, size } = placements;
  const each = table ? TOGETHER.clumps : TOGETHER.parts;
  const numbers = new Uint16Array(
    words.buffer,
    words.byteOffset,
    words.length * 2,
  );
  const spot = pages.put(numbers, Math.max(1, Math.ceil(count / ROW)));
  const runs = placements.runs.map((run, i): HeldRun => {
    const { start, ball, levels, most, radius } = run;
    const blocks = blocksOf(placements, run, library, each);
    return {
      start,
      count: run.count,
      ball,
      levels,
      most,
      radius,
      look: LOOK_OF[run.bag],
      isFollowing: follows?.[i] ?? false,
      stem: stemOf(blocks),
      blocks,
      kept: new Kept(),
    };
  });
  return { spot, low, size, each, ...(table && { table }), runs };
}

export const holdParts = (
  pages: Pages,
  placements: Placements,
  library: Library,
): HeldUses => holdUses(pages, placements, library);

export const holdClumps = (
  pages: Pages,
  { placements, follows }: UsedClumps,
  table: Table,
): HeldUses => holdUses(pages, placements, table, { table, follows });

export const bytesOfUses = ({ spot, table }: HeldUses): number =>
  spot.count * bytesOf(USES) + (table?.bytes ?? 0);
