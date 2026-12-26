// What the page only reads when a person comes near: the marks of a tree as painted,
// and the finer clumps. That is more than half of a world. The thread that makes such
// a record zips it as well.
//
// A list beside the files says which kept piece each belongs to. The project's next
// world takes the same bytes from there, so they aren't kept twice.

import { existsSync, readFileSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { Filling } from "./filling.ts";
import { laid } from "./laid.ts";
import type { RecordIndex, WorldRecord } from "./records.ts";
import {
  type Stretch,
  Stretches,
  type ZippedRecord,
  bytesAt,
} from "./stretches.ts";

/** The close records of a piece, and the name under which it is kept. */
export interface ClosePiece {
  readonly piece: string;
  readonly records: readonly ZippedRecord[];
}

export function closeRecord(record: WorldRecord): ZippedRecord {
  const own = laid(record);
  const filling = new Filling();
  filling.add(own);
  // Node gives a part of memory that is larger, and only whole memory can be handed on.
  const zipped = Uint8Array.from(gzipSync(filling.whole()));
  return { name: own.name, print: own.print, bytes: own.bytes, zipped };
}

const SORT = "close";
const FULL = 256 * 2 ** 20;
/** The file with the list for the builder. */
const LIST = "close.json";

/** The places of the records of each piece. */
type Places = Readonly<Record<string, readonly Stretch[]>>;

/** Writes the close records of a world, in the order in which they come. */
export class CloseShelf {
  readonly #folder: string;
  readonly #stretches: Stretches;
  readonly #pieces: Record<string, readonly Stretch[]> = {};

  constructor(folder: string) {
    this.#folder = folder;
    this.#stretches = new Stretches(folder, SORT, FULL);
  }

  async put({ piece, records }: ClosePiece): Promise<void> {
    const places: Stretch[] = [];
    for (const record of records) {
      places.push(await this.#stretches.put(record));
    }
    if (places.length > 0) this.#pieces[piece] = places;
  }

  get index(): RecordIndex {
    return this.#stretches.index;
  }

  /** Writes the list for the next world. */
  async done(): Promise<void> {
    await this.rest();
    await writeFile(join(this.#folder, LIST), JSON.stringify(this.#pieces));
  }

  rest(): Promise<void> {
    return this.#stretches.rest();
  }
}

const listIn = (folder: string): Places =>
  JSON.parse(readFileSync(join(folder, LIST), "utf8")) as Places;

/** The names of all pieces that have close records in a world. What the page makes of a world that came with the app lies in a folder without any. */
export const piecesOf = (folder: string): readonly string[] =>
  existsSync(join(folder, LIST)) ? Object.keys(listIn(folder)) : [];

/** The close records that lie in a finished world, by the pieces they belong to. */
export class Lent {
  readonly #folder: string;
  #places: Places | undefined;

  constructor(folder: string) {
    this.#folder = folder;
  }

  /** The zipped records of a piece, or nothing if one of them isn't there or is damaged. */
  of(piece: string): readonly Uint8Array[] | undefined {
    try {
      this.#places ??= listIn(this.#folder);
      return this.#places[piece]?.map(([file, from, length]) =>
        bytesAt(join(this.#folder, `${SORT}.${file}.bin`), from, length),
      );
    } catch {
      // The world may just be removed. Whatever is missing is made anew.
      this.#places = {};
      return undefined;
    }
  }
}
