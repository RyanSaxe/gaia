// The files that hold a world's records (`filling.ts`), all of them zipped.

import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { gzip } from "node:zlib";
import { type ClosePiece, CloseShelf } from "./close.ts";
import { Filling } from "./filling.ts";
import type { LaidRecord } from "./laid.ts";
import type { CloseIndex } from "./records.ts";
import type { Files } from "./world.ts";

const zipped = promisify(gzip);

/** A file is written once it holds so many bytes, and another begun. */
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

  readonly #close: CloseShelf;

  constructor(folder: string) {
    this.#folder = folder;
    this.#close = new CloseShelf(folder);
  }

  readonly put = async (record: LaidRecord, file = USUAL): Promise<void> => {
    const filling = this.#open.get(file) ?? new Filling();
    this.#open.set(file, filling);
    filling.add(record);
    if (filling.bytes >= FULL) await this.#write(file);
  };

  readonly putClose = (piece: ClosePiece): Promise<void> =>
    this.#close.put(piece);
  readonly index = (): CloseIndex => this.#close.index;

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
    for (const file of this.#open.keys()) await this.#write(file);
    await Promise.all(this.#writing);
    return [...this.#files, ...(await this.#close.done())];
  }

  /** Waits until nothing more is written, whatever became of it. */
  async rest(): Promise<void> {
    await Promise.allSettled([...this.#writing, this.#close.rest()]);
  }
}
