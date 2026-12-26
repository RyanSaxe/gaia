// All that is drawn of one piece of the world, as it lies in the files.

import type { Bag } from "@gaia/forms";
import type { Vec3 } from "@gaia/numbers";
import type { ClumpSet, UsedClumps } from "./clumps/index.ts";
import type { Packed, PackedBag } from "./pack.ts";
import type { Placements } from "./placements.ts";
import type { Shapes } from "./shapes/index.ts";
import type { Index } from "./skins.ts";

export interface Look extends Pick<Packed, "sweeps">, Shapes {
  readonly bags: Partial<Record<Bag, Omit<PackedBag, "farStrokes">>>;
  readonly low: Vec3;
  readonly high: Vec3;
  readonly placements?: Placements;
}

/** The surface of a water. Every list has its numbers for one corner after another. */
export interface WaterSheet {
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly index: Index;
  readonly depth: Float32Array;
  readonly openness: Float32Array;
  readonly bank: Float32Array;
  readonly falling: Float32Array;
  readonly flow: Float32Array;
  /** The palette of the land under its middle: water runs into water and is one paint. */
  readonly palette: number;
  readonly low: Vec3;
  readonly high: Vec3;
}

/** Uses of clumps. Their numbers count through the clumps of `builds`, one after another, and then through `own`. */
export interface CellClumps extends UsedClumps {
  readonly builds: readonly string[];
  readonly own?: ClumpSet;
}
