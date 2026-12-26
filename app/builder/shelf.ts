// The files that hold a world's records. A file is the length of its list, the list
// as JSON, and streams of bytes, all of it zipped. The list has the records, with an
// object `Laid` for every array of numbers, and the table of the streams.
// `shelved.ts` reads it.

import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { gzip } from "node:zlib";
import { type Kept, Planes } from "@gaia/pieces";
import type { Laid } from "./shelved.ts";
import type { Files } from "./world.ts";

const zipped = promisify(gzip);

/** The bytes that a record of an array has, by what the array is called. Lists of corners say it themselves, and all else are single numbers, or four bytes of small ones. */
const STRIDES: Readonly<Record<string, number>> = {
  marks: 16,
  // Three texels tell of a part, but a row of the picture may end between them.
  heads: 16,
  words: 24,
  mixes: 12,
  positions: 12,
  normals: 12,
  bank: 12,
  flow: 8,
};
/** Limbs are told in pairs of words. */
const LIMBS = 8;

function strideOf(key: string, owner: object, numbers: Numbers): number {
  if ("stride" in owner && key === "corners") return Number(owner.stride);
  if (key === "words" && "pieces" in owner) return LIMBS;
  if (numbers instanceof Int16Array) return 2;
  return STRIDES[key] ?? Math.max(4, numbers.BYTES_PER_ELEMENT);
}

/** A single number as a file holds it: in 32 bits, unless it is whole. The digits past those are not the same on every system. */
const rounded = (value: number): number =>
  Number.isInteger(value) ? value : Math.fround(value);

type Numbers = Parameters<Planes["add"]>[1];

const isIndex = (
  key: string,
  numbers: Numbers,
): numbers is Uint16Array | Uint32Array =>
  key === "index" && numbers.constructor.name.startsWith("Uint");

/** One file that is being filled. */
class Filling {
  readonly #records: unknown[] = [];
  readonly #planes = new Planes();
  bytes = 0;

  add(record: object): void {
    this.#records.push(this.#listed(record));
  }

  /** The record with its arrays laid into streams. */
  #listed(value: unknown, key = "", owner: object = {}): unknown {
    if (typeof value === "number") return rounded(value);
    if (typeof value !== "object" || value === null) return value;
    if (Array.isArray(value)) {
      return value.map((one) => this.#listed(one, key, owner));
    }
    if (ArrayBuffer.isView(value)) {
      return { $: this.#laid(value as Numbers, key, owner) } satisfies Laid;
    }
    return Object.fromEntries(
      Object.entries(value).map(([name, one]) => [
        name,
        this.#listed(one, name, value),
      ]),
    );
  }

  #laid(numbers: Numbers, key: string, owner: object): Kept {
    // The last digits of a power differ between systems, and nobody draws or stands by them.
    const kept =
      numbers instanceof Float64Array ? numbers.map(Math.fround) : numbers;
    this.bytes += kept.byteLength;
    if (isIndex(key, kept)) return this.#planes.addIndex(key, kept);
    return this.#planes.add(key, kept, strideOf(key, owner, kept));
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
/** The file that records go into unless somebody says otherwise. */
const USUAL = "land";

/** Files with names, each of them in as many parts as it needs. */
export class Shelf implements Files {
  readonly #folder: string;
  readonly #open = new Map<string, Filling>();
  readonly #parts = new Map<string, number>();
  readonly #files: string[] = [];

  constructor(folder: string) {
    this.#folder = folder;
  }

  readonly put = async (record: object, file = USUAL): Promise<void> => {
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
    await writeFile(join(this.#folder, name), await zipped(filling.whole()));
    this.#files.push(name);
  }

  /** Writes what is left and names all files. */
  async done(): Promise<readonly string[]> {
    await this.close([...this.#open.keys()]);
    return this.#files;
  }
}
