// A record as it goes into a file: its arrays of numbers laid out in streams, which
// a zip makes small, and the rest as a list. The threads do this, because it takes
// long, and there is only one main thread to fill all files.

import {
  type Kept,
  type Placements,
  Planes,
  type StreamsOf,
} from "@gaia/pieces";
import { digestOf } from "./digest.ts";
import { nameOfRecord } from "./record-names.ts";
import type { Print, WorldRecord } from "./records.ts";
import type { Laid } from "./shelved.ts";

export interface LaidRecord {
  readonly name: string;
  readonly print: Print;
  readonly list: object;
  readonly streams: StreamsOf;
  /** The bytes of its arrays. */
  readonly bytes: number;
  /** The shared parts that are drawn of it, while they still go by their names. */
  readonly placements?: Placements;
}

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

class Laying {
  readonly #planes = new Planes();
  bytes = 0;

  get streams(): StreamsOf {
    return this.#planes.streams;
  }

  /** The value with its arrays laid into streams. */
  listed(value: unknown, key = "", owner: object = {}): unknown {
    if (typeof value === "number") return rounded(value);
    if (typeof value !== "object" || value === null) return value;
    if (Array.isArray(value)) {
      return value.map((one) => this.listed(one, key, owner));
    }
    if (ArrayBuffer.isView(value)) {
      return { $: this.#laid(value as Numbers, key, owner) } satisfies Laid;
    }
    return Object.fromEntries(
      Object.entries(value).map(([name, one]) => [
        name,
        this.listed(one, name, value),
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
}

type LaidOut = Pick<LaidRecord, "list" | "streams" | "bytes">;

function laidOut(value: object): LaidOut {
  const laying = new Laying();
  const list = laying.listed(value) as object;
  return { list, streams: laying.streams, bytes: laying.bytes };
}

/** The print of anything that a record is made of. */
export function printOf(value: unknown): Print {
  const digest = Buffer.from(digestOf(value), "hex");
  return [digest.readUInt32LE(0), digest.readUInt32LE(4)];
}

/** Lays out a record. What it draws of shared parts is set aside until they have numbers. */
export function laid(record: WorldRecord): LaidRecord {
  const name = nameOfRecord(record);
  if (!("look" in record) || record.look.placements === undefined) {
    const out = laidOut(record);
    return { name, print: printOf(out), ...out };
  }
  const { placements, ...look } = record.look;
  const out = laidOut({ ...record, look });
  // The print is of what a file holds. With all digits it would differ from system to system.
  const print = printOf([out, laidOut({ placements })]);
  return { name, print, ...out, placements };
}

/** The record with what is drawn of shared parts, now by their numbers. */
export function withPlacements(
  { name, print, list, streams, bytes }: LaidRecord,
  placements: Placements,
): LaidRecord {
  const drawn = laidOut({ placements });
  const { look } = list as { readonly look: object };
  const planes = new Planes();
  for (const own of [streams, drawn.streams]) planes.join(own);
  return {
    name,
    print,
    list: { ...list, look: { ...look, ...drawn.list } },
    streams: planes.streams,
    bytes: bytes + drawn.bytes,
  };
}
