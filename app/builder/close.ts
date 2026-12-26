// What the page only reads when a person comes near: the marks of a tree as painted,
// and the finer clumps. That is more than half of a world. Every record is zipped by
// itself by the thread that makes it, and lies behind the others in a few large files,
// so the page can ask for just one (`CloseIndex`).
//
// A list beside them says which kept piece each belongs to. The project's next world
// takes the same bytes from there, so they aren't kept twice.

import { closeSync, openSync, readFileSync, readSync } from "node:fs";
import { type FileHandle, open, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { Filling } from "./filling.ts";
import { laid } from "./laid.ts";
import type { CloseIndex, WorldRecord } from "./records.ts";
import { recordsIn } from "./shelved.ts";

/** A record that is only read from close by. */
export interface CloseRecord {
  readonly name: string;
  readonly zipped: Uint8Array;
  /** The bytes of its arrays. */
  readonly bytes: number;
}

/** The close records of a piece, and the name under which it is kept. */
export interface ClosePiece {
  readonly piece: string;
  readonly records: readonly CloseRecord[];
}

export function closeRecord(name: string, record: WorldRecord): CloseRecord {
  const filling = new Filling();
  filling.add(laid(record));
  // Node gives a part of memory that is larger, and only whole memory can be handed on.
  const zipped = Uint8Array.from(gzipSync(filling.whole()));
  return { name, zipped, bytes: filling.bytes };
}

/** A file is full with so many bytes, and another is begun. */
const FULL = 256 * 2 ** 20;
const fileName = (number: number): string => `close.${number}.bin`;
/** The file with the list for the builder. */
const LIST = "close.json";

/** For each piece the places of its records: the file, the first byte and how many. */
type Places = Readonly<
  Record<
    string,
    readonly (readonly [file: number, from: number, length: number])[]
  >
>;

/** Writes the close records of a world, in the order in which they come. */
export class CloseShelf {
  readonly #folder: string;
  readonly #names: string[] = [];
  readonly #places: number[] = [];
  readonly #pieces: Record<string, [number, number, number][]> = {};
  readonly #files: string[] = [];
  #file: FileHandle | undefined;
  #at = 0;

  constructor(folder: string) {
    this.#folder = folder;
  }

  async put({ piece, records }: ClosePiece): Promise<void> {
    const places: [number, number, number][] = [];
    for (const { name, zipped, bytes } of records) {
      const file = await this.#next();
      const place = [this.#files.length - 1, this.#at, zipped.length] as const;
      await file.appendFile(zipped);
      this.#at += zipped.length;
      this.#names.push(name);
      this.#places.push(...place, bytes);
      places.push([...place]);
    }
    if (places.length > 0) this.#pieces[piece] = places;
  }

  async #next(): Promise<FileHandle> {
    if (this.#file !== undefined && this.#at < FULL) return this.#file;
    await this.rest();
    const name = fileName(this.#files.length);
    this.#file = await open(join(this.#folder, name), "w");
    this.#files.push(name);
    this.#at = 0;
    return this.#file;
  }

  get index(): CloseIndex {
    return { names: this.#names, places: Uint32Array.from(this.#places) };
  }

  /** Writes the list for the next world, and names all files that the page reads. */
  async done(): Promise<readonly string[]> {
    await this.rest();
    await writeFile(join(this.#folder, LIST), JSON.stringify(this.#pieces));
    return this.#files;
  }

  /** Lets go of the file. A folder that somebody still writes to can't be removed. */
  async rest(): Promise<void> {
    const file = this.#file;
    this.#file = undefined;
    await file?.close();
  }
}

const listIn = (folder: string): Places =>
  JSON.parse(readFileSync(join(folder, LIST), "utf8")) as Places;

/** The names of all pieces that have close records in a world. */
export const piecesOf = (folder: string): readonly string[] =>
  Object.keys(listIn(folder));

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
        bytesAt(join(this.#folder, fileName(file)), from, length),
      );
    } catch {
      // The world may just be removed. Whatever is missing is made anew.
      this.#places = {};
      return undefined;
    }
  }
}

function bytesAt(path: string, from: number, length: number): Uint8Array {
  const file = openSync(path, "r");
  try {
    const bytes = new Uint8Array(length);
    if (readSync(file, bytes, 0, length, from) !== length) {
      throw new Error(`${path} was cut short.`);
    }
    // A zip has a checksum. Damaged bytes would be copied into every world after this one.
    gunzipSync(bytes);
    return bytes;
  } finally {
    closeSync(file);
  }
}

/** All close records of a world in the order of its index. */
export function closeRecordsIn(
  folder: string,
  { places }: CloseIndex,
): readonly WorldRecord[] {
  const files = new Map<number, Uint8Array>();
  return Array.from({ length: places.length / 4 }, (_, k) => {
    const [file, from, length] = places.subarray(k * 4) as unknown as [
      number,
      number,
      number,
    ];
    const all = files.get(file) ?? readFileSync(join(folder, fileName(file)));
    files.set(file, all);
    return recordsIn(gunzipSync(all.subarray(from, from + length)));
  }).flat();
}
