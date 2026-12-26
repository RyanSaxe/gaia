// Where the records of a world lie in its files, by the index in the record of the land.

import { PLACE, type RecordIndex } from "../../../builder/records.ts";

/** Some bytes of a file, which are zipped by themselves. */
export interface Stretch {
  readonly from: number;
  readonly length: number;
}

/** Where one record lies. */
export interface Lying {
  readonly name: string;
  /** The address of its file. */
  readonly address: string;
  readonly stretch: Stretch;
  /** Bytes of its arrays. */
  readonly bytes: number;
  /** The same in two worlds only if the record is. */
  readonly print: string;
}

/** Some records of one file, one behind the other. */
export interface Reading {
  readonly address: string;
  readonly stretches: readonly Stretch[];
}

const nameIn = (address: string): string =>
  address.slice(address.lastIndexOf("/") + 1);

/** Files with what is read before the world opens. */
const isLand = (address: string): boolean => /^land\.\d/.test(nameIn(address));

export class Lie {
  readonly #byName: ReadonlyMap<string, Lying>;

  /** `addresses` are those of all files of the world. One that isn't among them is found when somebody reads it. */
  constructor(
    { files, names, places }: RecordIndex,
    addresses: readonly string[],
  ) {
    const byFile = new Map(addresses.map((own) => [nameIn(own), own]));
    const all = names.map((name, i): Lying => {
      const [file, from, length, bytes, ...print] = places.subarray(
        i * PLACE,
        (i + 1) * PLACE,
      ) as unknown as readonly [number, number, number, number, number, number];
      const own = files[file] ?? "";
      return {
        name,
        address: byFile.get(own) ?? own,
        stretch: { from, length },
        bytes,
        print: print.join(","),
      };
    });
    this.#byName = new Map(all.map((lying) => [lying.name, lying]));
  }

  find(name: string): Lying | undefined {
    return this.#byName.get(name);
  }

  /** The records that are read before the world opens, in their order. */
  get land(): readonly Lying[] {
    return [...this.#byName.values()].filter(({ address }) => isLand(address));
  }
}

/** Puts records together that lie in the same file, in their order. */
export function readingsOf(all: readonly Lying[]): readonly Reading[] {
  const byFile = new Map<string, Stretch[]>();
  for (const { address, stretch } of all) {
    const own = byFile.get(address) ?? [];
    byFile.set(address, own);
    own.push(stretch);
  }
  return [...byFile].map(([address, stretches]) => ({ address, stretches }));
}
