// Records that lie one after another in a few large files, each zipped by itself, so
// that anybody who knows where one lies can read it alone (`RecordIndex`).

import { closeSync, openSync, readFileSync, readSync } from "node:fs";
import { type FileHandle, open } from "node:fs/promises";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import type { LaidRecord } from "./laid.ts";
import { PLACE, type RecordIndex, type WorldRecord } from "./records.ts";
import { recordsIn } from "./shelved.ts";

export interface ZippedRecord extends Pick<
  LaidRecord,
  "name" | "print" | "bytes"
> {
  readonly zipped: Uint8Array;
}

/** Where a record lies: the number of the file, the first byte, and how many there are. */
export type Stretch = readonly [file: number, from: number, length: number];

/** Files with records of one sort. */
export class Stretches {
  readonly #folder: string;
  readonly #sort: string;
  readonly #full: number;
  readonly #names: string[] = [];
  readonly #places: number[] = [];
  readonly #files: string[] = [];
  #file: FileHandle | undefined;
  #at = 0;

  /** The files are called after their `sort`, and another is begun once one holds `full` bytes. */
  constructor(folder: string, sort: string, full: number) {
    this.#folder = folder;
    this.#sort = sort;
    this.#full = full;
  }

  /** Writes a record behind the last one. */
  async put({ name, print, bytes, zipped }: ZippedRecord): Promise<Stretch> {
    const file = await this.#next();
    const place = [this.#files.length - 1, this.#at, zipped.length] as const;
    await file.appendFile(zipped);
    this.#at += zipped.length;
    this.#names.push(name);
    this.#places.push(...place, bytes, ...print);
    return place;
  }

  async #next(): Promise<FileHandle> {
    if (this.#file !== undefined && this.#at < this.#full) return this.#file;
    await this.rest();
    const name = `${this.#sort}.${this.#files.length}.bin`;
    this.#file = await open(join(this.#folder, name), "w");
    this.#files.push(name);
    this.#at = 0;
    return this.#file;
  }

  get index(): RecordIndex {
    const places = Uint32Array.from(this.#places);
    return { files: this.#files, names: this.#names, places };
  }

  /** Lets go of the file. A folder that somebody still writes to can't be removed. */
  async rest(): Promise<void> {
    const file = this.#file;
    this.#file = undefined;
    await file?.close();
  }
}

/** One index for several. */
export function joined(all: readonly RecordIndex[]): RecordIndex {
  const files: string[] = [];
  const places = all.flatMap((index) => {
    const first = files.length;
    files.push(...index.files);
    return Array.from(index.places, (number, k) =>
      k % PLACE === 0 ? first + number : number,
    );
  });
  const names = all.flatMap((index) => index.names);
  return { files, names, places: Uint32Array.from(places) };
}

/** The zipped record that lies in a stretch of a file. It throws if the record is damaged. */
export function bytesAt(
  path: string,
  from: number,
  length: number,
): Uint8Array {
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

/** All records that an index names. */
export function indexedIn(
  folder: string,
  { files, places }: RecordIndex,
): readonly WorldRecord[] {
  const all = files.map((file) => readFileSync(join(folder, file)));
  return Array.from({ length: places.length / PLACE }, (_, k) => {
    const [file = 0, from = 0, length = 0] = places.subarray(k * PLACE);
    const zipped = (all[file] as Uint8Array).subarray(from, from + length);
    return recordsIn(gunzipSync(zipped));
  }).flat();
}
