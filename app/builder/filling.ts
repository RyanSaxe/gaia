// Puts records together into a file. A file is the length of its list, the list as
// JSON, and streams of bytes. The list has the records, with an object `Laid` for
// every array of numbers, and the table of the streams. `shelved.ts` reads it.

import { Planes } from "@gaia/pieces";
import type { LaidRecord } from "./laid.ts";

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
