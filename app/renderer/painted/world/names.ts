// The name of every record that holds something to draw. Pieces are named as `Seen`
// names them.

import {
  CLOSE,
  type Range,
  type WorldRecord,
} from "../../../builder/records.ts";

interface InCells {
  readonly i: number;
  readonly j: number;
}

export const nameOf = {
  square: ({ i, j }: InCells): string => `square ${i},${j}`,
  cover: ({ i, j }: InCells): string => `cover ${i},${j}`,
  tile: ({ i, j }: InCells): string => `tile ${i},${j}`,
  cell: ({ i, j }: InCells): string => `cell ${i},${j}`,
  /** The finer clumps of a cell. */
  fine: ({ i, j }: InCells): string => CLOSE.fine(i, j),
  yard: ({ id }: { readonly id: string }): string => `yard ${id}`,
  water: ({ number }: { readonly number: number }): string => `water ${number}`,
  hills: (): string => "hills",
  /** The surfaces of the woods. */
  woods: (): string => "woods",
  /** One slice of their canopy. */
  canopy: (slice: number): string => `woods ${slice}`,
  thing: ({ build }: { readonly build: string }): string => build,
  near: ({ build }: { readonly build: string }): string => CLOSE.near(build),
  clumps: ({
    build,
    range,
  }: {
    readonly build: string;
    readonly range: Range | "own";
  }): string =>
    // The coarse ones are always there, and no index names them.
    range === "coarse" ? `coarse ${build}` : CLOSE.clumps(range, build),
  land: (): string => "land",
  earshot: (): string => "earshot",
  parts: (): string => "parts",
} as const;

export const nameOfRecord = (record: WorldRecord): string =>
  // Every type has its own function, which takes its records.
  (nameOf[record.type] as (own: WorldRecord) => string)(record);
