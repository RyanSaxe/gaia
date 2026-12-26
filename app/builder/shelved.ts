// Reads the files that `shelf.ts` writes, wherever they are read.

import { type Kept, PlanesReader } from "@gaia/pieces";
import type { WorldRecord } from "./records.ts";

/** What stands for an array of numbers in the list of a file. */
export interface Laid {
  readonly $: Kept;
}

const isLaid = (value: object): value is Laid => "$" in value;

/** The records of a file, which has to be unzipped. */
export function recordsIn(file: Uint8Array): readonly WorldRecord[] {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const first = 4 + view.getUint32(0, true);
  const { records, streams } = JSON.parse(
    new TextDecoder().decode(file.subarray(4, first)),
  ) as {
    readonly records: unknown;
    readonly streams: readonly (readonly [name: string, length: number])[];
  };
  const reader = new PlanesReader(streams, file.subarray(first));
  // The arrays have to be read in the order in which they were laid, which is that of the list.
  const whole = (value: unknown, key: string): unknown => {
    if (typeof value !== "object" || value === null) return value;
    if (Array.isArray(value)) return value.map((one) => whole(one, key));
    if (isLaid(value)) return reader.read(key, value.$);
    return Object.fromEntries(
      Object.entries(value).map(([name, one]) => [name, whole(one, name)]),
    );
  };
  return whole(records, "") as readonly WorldRecord[];
}
