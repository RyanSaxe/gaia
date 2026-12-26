// The files that hold a world's records. A file is the length of its list, the list
// as JSON, and streams of bytes, all of it zipped. The list has the records, with an
// object `Laid` for every array of numbers, and the table of the streams.
// `shelved.ts` reads it.

import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { gzip } from "node:zlib";
import { Planes } from "@gaia/pieces";
import type { LaidRecord } from "./laid.ts";
import type { Files } from "./world.ts";

const zipped = promisify(gzip);

/** One file that is being filled. */
export class Filling {
  readonly #records: unknown[] = [];
  readonly #planes = new Planes();
  bytes = 0;

  add({ list, streams, bytes }: LaidRecord): void {
    this.#records.push(list);
    this.#planes.join(streams);
    this.bytes += bytes;
  }

  whole(): Uint8Array {
    const { table, bytes } = this.#planes.streams;
    const all = { records: this.#records, streams: table };
    const list = Buffer.from(JSON.stringify(all));
    const length = Buffer.alloc(4);
    length.writeUInt32LE(list.length);
    return Buffer.concat([length, list, ...bytes]);
  }
}

/** A file is closed once it holds so many bytes, and another begun. */
const FULL = 48 * 2 ** 20;
/** So many files are zipped at the same time while others are filled. Each has to be held until it is written. */
const AT_ONCE = 3;
/** The file that records go into unless somebody says otherwise. */
const USUAL = "land";

/** Files with names, each of them in as many parts as it needs. */
export class Shelf implements Files {
  readonly #folder: string;
  readonly #open = new Map<string, Filling>();
  readonly #parts = new Map<string, number>();
  readonly #files: string[] = [];
  readonly #writing: Promise<void>[] = [];

  constructor(folder: string) {
    this.#folder = folder;
  }

  readonly put = async (record: LaidRecord, file = USUAL): Promise<void> => {
    const filling = this.#open.get(file) ?? new Filling();
    this.#open.set(file, filling);
    filling.add(record);
    if (filling.bytes >= FULL) await this.#write(file);
  };

  readonly close = async (files: readonly string[]): Promise<void> => {
    for (const file of files) await this.#write(file);
  };

  async #write(file: string): Promise<void> {
    const filling = this.#open.get(file);
    if (filling === undefined) return;
    this.#open.delete(file);
    const part = this.#parts.get(file) ?? 0;
    this.#parts.set(file, part + 1);
    const name = `${file}.${part}.bin.gz`;
    this.#files.push(name);
    const written = this.#zip(name, filling.whole());
    // Whoever waits for it hears of a failure. Until then nobody may be there to hear.
    written.catch(() => {});
    this.#writing.push(written);
    if (this.#writing.length > AT_ONCE) await this.#writing.shift();
  }

  async #zip(name: string, file: Uint8Array): Promise<void> {
    await writeFile(join(this.#folder, name), await zipped(file));
  }

  /** Writes what is left and names all files. */
  async done(): Promise<readonly string[]> {
    await this.close([...this.#open.keys()]);
    await Promise.all(this.#writing);
    return this.#files;
  }

  /** Waits until nothing more is written, whatever became of it. */
  async rest(): Promise<void> {
    await Promise.allSettled(this.#writing);
  }
}
