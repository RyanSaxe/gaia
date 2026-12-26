// Tells plain data apart by a checksum of all that is in it. `v8.serialize` would not
// do: it writes a whole number in one of two ways, by how the engine happens to hold
// it, which depends on what else the thread has seen.

import { type Hash, createHash } from "node:crypto";

const TAGS = {
  number: 1,
  string: 2,
  boolean: 3,
  undefined: 4,
  null: 5,
  numbers: 6,
  list: 7,
  object: 8,
  again: 9,
} as const;

/** So many bytes are gathered before the checksum takes them. */
const ROOM = 2 ** 16;

class Digest {
  readonly #hash: Hash = createHash("sha256");
  readonly #bytes = Buffer.alloc(ROOM);
  #at = 0;
  /** The number of every object that was told already. A thing that stands in many places is told once. */
  readonly #told = new Map<object, number>();

  add(value: unknown): void {
    switch (typeof value) {
      case "number":
        this.#tag("number", value);
        break;
      case "string":
        this.#text(value);
        break;
      case "boolean":
        this.#tag("boolean", Number(value));
        break;
      case "undefined":
        this.#tag("undefined");
        break;
      case "object":
        this.#object(value);
        break;
      case "bigint":
      case "function":
      case "symbol":
        throw new Error(`A ${typeof value} is no plain data.`);
    }
  }

  get name(): string {
    this.#flush();
    return this.#hash.digest("hex");
  }

  #object(value: object | null): void {
    if (value === null) {
      this.#tag("null");
      return;
    }
    const known = this.#told.get(value);
    if (known !== undefined) {
      this.#tag("again", known);
      return;
    }
    this.#told.set(value, this.#told.size);
    if (ArrayBuffer.isView(value)) {
      this.#tag("numbers", value.byteLength);
      this.#text(value.constructor.name);
      this.#raw(
        new Uint8Array(value.buffer, value.byteOffset, value.byteLength),
      );
    } else if (Array.isArray(value)) {
      this.#tag("list", value.length);
      for (const one of value) this.add(one);
    } else {
      const entries = Object.entries(value);
      this.#tag("object", entries.length);
      for (const [key, one] of entries) {
        this.#text(key);
        this.add(one);
      }
    }
  }

  /** What follows, with its size or its value. */
  #tag(tag: keyof typeof TAGS, number = 0): void {
    if (this.#at + 9 > ROOM) this.#flush();
    this.#bytes[this.#at] = TAGS[tag];
    this.#bytes.writeDoubleLE(number, this.#at + 1);
    this.#at += 9;
  }

  #text(text: string): void {
    const bytes = Buffer.from(text);
    this.#tag("string", bytes.length);
    this.#raw(bytes);
  }

  #raw(bytes: Uint8Array): void {
    if (this.#at + bytes.length > ROOM) this.#flush();
    if (bytes.length > ROOM) {
      this.#hash.update(bytes);
      return;
    }
    this.#bytes.set(bytes, this.#at);
    this.#at += bytes.length;
  }

  #flush(): void {
    this.#hash.update(this.#bytes.subarray(0, this.#at));
    this.#at = 0;
  }
}

/** The checksum of some plain data. The same data gives the same one in every thread. */
export function digestOf(value: unknown): string {
  const digest = new Digest();
  digest.add(value);
  return digest.name;
}
