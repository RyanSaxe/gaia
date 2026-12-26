// What the files say about where everything is and how far it reaches. It is all that
// a lookout has to know, and it stays when what is drawn is let go.

import type {
  Bounds,
  BuildFacts,
  CellFacts,
  PieceFacts,
  SceneFacts,
} from "@gaia/draw";
import type { Block, Post } from "@gaia/forms";
import type { Vec3 } from "@gaia/numbers";
import { CHUNK } from "@gaia/land";
import { Box, type Look } from "@gaia/pieces";
import {
  CELL,
  type CellRecord,
  type CoverRecord,
  type HillsRecord,
  type SquareRecord,
  type ThingRecord,
  type TileRecord,
  type WaterRecord,
  type WoodsRecord,
  type WorldRecord,
  type YardRecord,
} from "../../../builder/records.ts";
import { nameOf } from "./names.ts";

const isSoft = (bag: string): boolean => bag === "stains" || bag === "beams";

const isBlock = (solid: Post | Block): solid is Block => "half" in solid;

function buildFacts({
  build,
  kind,
  radius,
  height,
  front,
  look,
  solids,
  isSoftNear,
}: ThingRecord): BuildFacts {
  const limbs = look.sweeps.map(({ packed: { low, high } }) => ({
    radius: Math.hypot(Math.max(-low[0], high[0]), Math.max(-low[2], high[2])),
    height: high[1],
  }));
  return {
    name: build,
    kind,
    radius,
    height,
    front,
    // The wood of a tree is drawn by its cell.
    hasSurfaces: kind !== "tree" && look.shapes.length > 0,
    hasSoft:
      isSoftNear ||
      Object.keys(look.bags).some(isSoft) ||
      (look.placements?.runs ?? []).some(({ bag }) => isSoft(bag)),
    ...(limbs.length > 0 && {
      limbs: {
        radius: Math.max(...limbs.map((own) => own.radius)),
        height: Math.max(...limbs.map((own) => own.height)),
      },
    }),
    walls: solids.filter(isBlock),
  };
}

/** The least box round others, if there is anything in them. */
function around(boxes: readonly Bounds[]): Bounds | undefined {
  const box = new Box();
  for (const { low, high } of boxes) {
    if (low[0] > high[0]) continue;
    box.hold(...low);
    box.hold(...high);
  }
  return box.low[0] > box.high[0] ? undefined : box;
}

/** What marks or placements lie in, with the size of the largest of them. */
function boxOf(
  { low, size }: { readonly low: Vec3; readonly size: Vec3 },
  reach = 0,
): Bounds {
  const box = new Box();
  box.hold(...low, reach);
  box.hold(low[0] + size[0], low[1] + size[1], low[2] + size[2], reach);
  return box;
}

/** The cell that draws parts of a piece from afar. A piece without parts has none. */
const sharedWith = (
  { placements }: Look,
  x: number,
  z: number,
): Pick<PieceFacts, "cell"> =>
  placements?.runs.some(({ bag }) => !isSoft(bag))
    ? { cell: cellAt(x, z) }
    : {};

const cellAt = (x: number, z: number): Pick<CellFacts, "i" | "j"> => ({
  i: Math.floor(x / CELL),
  j: Math.floor(z / CELL),
});

/** A piece, if anything is painted in it. */
const pieceOf = (
  piece: Omit<PieceFacts, "bounds">,
  bounds: Bounds | undefined,
): PieceFacts[] => (bounds ? [{ ...piece, bounds }] : []);

const waterFacts = ({ number, sheet, look }: WaterRecord): PieceFacts[] =>
  pieceOf(
    { name: nameOf.water({ number }), kind: "water" },
    around([sheet, look]),
  );

const yardFacts = ({ id, x, z, look }: YardRecord): PieceFacts[] =>
  pieceOf(
    { name: nameOf.yard({ id }), kind: "yard", ...sharedWith(look, x, z) },
    around([look]),
  );

const tileFacts = ({ i, j, low, high, surfaces }: TileRecord): PieceFacts[] =>
  surfaces.length > 0
    ? pieceOf({ name: nameOf.tile({ i, j }), kind: "tile" }, { low, high })
    : [];

const canopyFacts = ({ canopy }: WoodsRecord): PieceFacts[] =>
  canopy.flatMap(({ near }, slice) =>
    pieceOf(
      { name: nameOf.canopy(slice), kind: "woods" },
      near && around([boxOf(near, near.most.radius)]),
    ),
  );

const squareFacts = ({ i, j, look }: SquareRecord): PieceFacts[] =>
  pieceOf(
    {
      name: nameOf.square({ i, j }),
      kind: "square",
      ...sharedWith(look, (i + 0.5) * CHUNK, (j + 0.5) * CHUNK),
    },
    around([look]),
  );

const coverFacts = ({ i, j, look }: CoverRecord): PieceFacts[] =>
  pieceOf({ name: nameOf.cover({ i, j }), kind: "cover" }, around([look]));

const hillsFacts = ({ look }: HillsRecord): PieceFacts[] =>
  pieceOf({ name: nameOf.hills(), kind: "hills" }, around([look]));

const woodsFacts = (record: WoodsRecord): PieceFacts[] => [
  ...pieceOf({ name: nameOf.woods(), kind: "woods" }, around([record.look])),
  ...canopyFacts(record),
];

/** How to find the pieces in a record. The others hold none. */
const PIECES: {
  readonly [Type in WorldRecord["type"]]?: (
    record: Extract<WorldRecord, { readonly type: Type }>,
  ) => readonly PieceFacts[];
} = {
  square: squareFacts,
  cover: coverFacts,
  tile: tileFacts,
  yard: yardFacts,
  water: waterFacts,
  hills: hillsFacts,
  woods: woodsFacts,
};

const pieceFacts = (record: WorldRecord): readonly PieceFacts[] =>
  // Every type has its own function, which takes its records.
  (PIECES[record.type] as ((own: WorldRecord) => PieceFacts[]) | undefined)?.(
    record,
  ) ?? [];

const cellFacts = ({ i, j, low, high, clumps }: CellRecord): CellFacts => ({
  i,
  j,
  bounds: { low, high },
  hasRest: clumps?.follows.some(Boolean) ?? false,
});

/** Gathers the facts of a world from its records. */
export class Facts {
  readonly #builds: BuildFacts[] = [];
  readonly #pieces: PieceFacts[] = [];
  readonly #cells: CellFacts[] = [];

  take(record: WorldRecord): void {
    if (record.type === "thing") this.#builds.push(buildFacts(record));
    if (record.type === "cell") this.#cells.push(cellFacts(record));
    this.#pieces.push(...pieceFacts(record));
  }

  get known(): Pick<SceneFacts, "builds" | "pieces" | "cells"> {
    return {
      builds: this.#builds,
      pieces: this.#pieces,
      cells: this.#cells,
    };
  }
}
