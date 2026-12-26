// Puts the records of a world into its files. Most lie in `land.*` and `close.*`, each
// zipped by itself (`stretches.ts`). A few that the page always reads whole have files of
// their own.

import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { gzip } from "node:zlib";
import { type ClosePiece, CloseShelf } from "./close.ts";
import { Filling } from "./filling.ts";
import type { LaidRecord } from "./laid.ts";
import type { RecordIndex } from "./records.ts";
import { Stretches, joined } from "./stretches.ts";
import type { Files } from "./world.ts";

const zipped = promisify(gzip);

/** Small enough that the page can show how far it has read. */
const FULL = 24 * 2 ** 20;
/** So many records are zipped at the same time while others come. Each has to be held until it is written. */
const AT_ONCE = 16;

function fileOf(record: LaidRecord): Uint8Array {
  const filling = new Filling();
  filling.add(record);
  return filling.whole();
}

export class Shelf implements Files {
  readonly #folder: string;
  readonly #land: Stretches;
  readonly #close: CloseShelf;
  readonly #apart = new Map<string, Filling>();
  /** What is being written, in the order of the records. */
  readonly #writing: Promise<unknown>[] = [];

  constructor(folder: string) {
    this.#folder = folder;
    this.#land = new Stretches(folder, "land", FULL);
    this.#close = new CloseShelf(folder);
  }

  readonly put = async (record: LaidRecord): Promise<void> => {
    const { name, print, bytes } = record;
    const own = zipped(fileOf(record));
    const last = this.#writing.at(-1);
    const written = Promise.all([own, last]).then(([zip]) =>
      this.#land.put({ name, print, bytes, zipped: zip }),
    );
    // Whoever waits for it hears of a failure. Until then nobody may be there to hear.
    written.catch(() => {});
    this.#writing.push(written);
    if (this.#writing.length > AT_ONCE) await this.#writing.shift();
  };

  readonly putClose = (piece: ClosePiece): Promise<void> =>
    this.#close.put(piece);

  readonly putApart = (record: LaidRecord, file: string): void => {
    const filling = this.#apart.get(file) ?? new Filling();
    this.#apart.set(file, filling);
    filling.add(record);
  };

  readonly index = async (): Promise<RecordIndex> => {
    await Promise.all(this.#writing);
    return joined([this.#land.index, this.#close.index]);
  };

  /** Writes what is left and names all files that the page reads. */
  async done(): Promise<readonly string[]> {
    const { files } = await this.index();
    await this.#land.rest();
    await this.#close.done();
    const apart = [...this.#apart].map(async ([file, filling]) => {
      const name = `${file}.0.bin.gz`;
      await writeFile(join(this.#folder, name), await zipped(filling.whole()));
      return name;
    });
    return [...(await Promise.all(apart)), ...files];
  }

  /** Waits until nothing more is written, whatever became of it. */
  async rest(): Promise<void> {
    await Promise.allSettled(this.#writing);
    await Promise.allSettled([this.#land.rest(), this.#close.rest()]);
  }
}
