// Hands every record to those who draw it: marks to `Marks`, and surfaces to `Surfaces`.

import type { Marks, Patch, Surfaces } from "@gaia/draw";
import type { Look } from "@gaia/pieces";
import {
  CELL,
  COVER,
  type CellRecord,
  type CoverRecord,
  type FineRecord,
  type ThingRecord,
  type WaterRecord,
  type WoodsRecord,
  type WorldRecord,
} from "../../../builder/records.ts";
import { nameOf, nameOfRecord } from "./names.ts";
import type { Drawers } from "./opening.ts";

type Box = Pick<CellRecord, "high" | "low">;

/** Bytes of a mark in a set of clumps. */
const PER_MARK = 16;

type Holding = {
  readonly [Type in WorldRecord["type"]]: (
    record: Extract<WorldRecord, { readonly type: Type }>,
    name: string,
  ) => number;
};

/** The colors of a cell are told at the corners of its square of the land. */
const cellPatch = ({ i, j, colors }: CellRecord): Patch => ({
  ...colors,
  low: [i * CELL, j * CELL],
  high: [(i + 1) * CELL, (j + 1) * CELL],
});
const coverPatch = ({ x, z, colors }: CoverRecord): Patch => ({
  ...colors,
  low: [x - COVER / 2, z - COVER / 2],
  high: [x + COVER / 2, z + COVER / 2],
});

function holdingOf(marks: Marks, surfaces: Surfaces): Holding {
  /** The boxes of cells. Their finer clumps come later and don't tell them. */
  const boxes = new Map<string, Box>();
  const holdPiece = (
    { look }: { readonly look: Look },
    name: string,
    patch?: Patch,
  ): number =>
    marks.holdPiece(name, { look, ...(patch && { patch }) }) +
    surfaces.holdStill(name, { shapes: look, box: look });
  const holdThing = (record: ThingRecord): number =>
    marks.holdThing(record.build, record) +
    surfaces.holdThing(record.build, record);
  const holdCell = (record: CellRecord, name: string): number => {
    const { low, high, wood } = record;
    boxes.set(nameOf.fine(record), { low, high });
    return (
      marks.holdCell(record, { ...record, patch: cellPatch(record) }) +
      surfaces.holdStill(name, { shapes: wood, box: { low, high } })
    );
  };
  const holdFine = (record: FineRecord, name: string): number => {
    const box = boxes.get(name);
    if (box === undefined) throw new Error(`${name} came before its cell.`);
    return marks.holdFine(record, record.clumps, box);
  };
  const holdWater = ({ look, sheet }: WaterRecord, name: string): number =>
    marks.holdPiece(name, { look }) +
    surfaces.holdStill(name, { shapes: look, sheet, box: sheet });
  const holdWoods = (record: WoodsRecord, name: string): number =>
    record.canopy.reduce(
      (sum, far, slice) =>
        sum +
        marks.holdPiece(nameOf.canopy(slice), {
          look: { ...record.look, bags: { far } },
        }),
      holdPiece(record, name),
    );
  return {
    parts: (record) => marks.holdParts(record.marks, record.heads),
    thing: holdThing,
    near: ({ build, bags }) => marks.holdNear(build, bags),
    clumps: (record) => marks.holdClumps(record.build, record.range, record),
    cell: holdCell,
    fine: holdFine,
    square: holdPiece,
    yard: holdPiece,
    cover: (record, name) => holdPiece(record, name, coverPatch(record)),
    tile: ({ surfaces: own, low, high }, name) =>
      surfaces.holdStill(name, { surfaces: own, box: { low, high } }),
    water: holdWater,
    // They lie all around, so they are drawn in full wherever somebody is.
    hills: ({ look }, name) =>
      marks.holdPiece(name, { look }) +
      surfaces.holdStill(name, { shapes: look }),
    woods: holdWoods,
    land: () => 0,
    // It is for the ear.
    earshot: () => 0,
  };
}

export function handsOf(marks: Marks, surfaces: Surfaces): Drawers {
  const holding = holdingOf(marks, surfaces);
  return {
    hold: (record): number =>
      // Every type has its own function, which takes its records.
      (holding[record.type] as (own: WorldRecord, name: string) => number)(
        record,
        nameOfRecord(record),
      ),
    release: (name): void => {
      marks.release(name);
      surfaces.release(name);
    },
    makeRoom: (clumps): void => marks.makeRoom(Math.ceil(clumps / PER_MARK)),
    get clumpRoom(): number {
      return marks.clumpRoom * PER_MARK;
    },
    arrange: (names): void => marks.arrange(names),
  };
}
