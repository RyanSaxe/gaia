// Loads what has to be there before anybody sees the world: all of it as it is seen
// from afar, and every thing but its finest marks.

import type {
  CellRecord,
  LandRecord,
  WorldRecord,
} from "../../../builder/records.ts";
import { Facts } from "./facts.ts";
import { Heights } from "./heights.ts";
import { Lie, type Reading, type Stretch, readingsOf } from "./lying.ts";

/** Those who draw. They get every record that has something to draw, and know nothing of files. */
export interface Drawers {
  /** Puts what a record holds on the chip, and says how many bytes it takes there. The shared parts come before all else, and the clumps that a cell names before the cell. */
  readonly hold: (record: WorldRecord) => number;
  /** Gives back what was held under a name of `names.ts`. */
  readonly release: (name: string) => void;
  /** Makes sure that so many bytes of clumps can still come without anything having to grow. */
  readonly makeRoom: (clumps: number) => void;
}

/** Works through something without keeping the page from drawing. */
export interface Pace {
  /** Milliseconds that it may take before the page draws again. */
  readonly turn: number;
  /** Lets the page draw. */
  readonly rest: () => Promise<void>;
  readonly clock: () => number;
}

export interface OpeningOptions {
  /** The addresses of the files, as the world service names them. */
  readonly files: readonly string[];
  /** Reads the records of a file, or of some stretches of it that are zipped by themselves. */
  readonly read: (
    address: string,
    stretches?: readonly Stretch[],
  ) => Promise<readonly WorldRecord[]>;
  /** Makes those who draw, once it is known what the land is like. */
  readonly drawers: (land: LandRecord) => Drawers;
  /** Is told which share of the world is there. */
  readonly progress: (share: number) => void;
  readonly pace: Pace;
}

export interface Opened {
  readonly land: LandRecord;
  readonly lie: Lie;
  readonly cells: readonly Pick<CellRecord, "i" | "j" | "clumps">[];
  readonly facts: Facts;
  readonly heights: Heights;
  readonly drawers: Drawers;
  /** Bytes that all of it takes on the chip. */
  readonly bytes: number;
}

/** A file of the world can't be read, so the world has to be built anew. */
export class BrokenWorld extends Error {
  readonly file: string;

  constructor(file: string, cause: unknown) {
    super(`${file} can't be read: ${String(cause)}`, { cause });
    this.file = file;
  }
}

/** Files that are read while another is put on the chip. A large world would pile up in the page's memory if all were. */
const AHEAD = 3;

/** Reads files one after the other, some ahead. */
async function* inOrder(
  files: readonly Reading[],
  read: OpeningOptions["read"],
): AsyncGenerator<readonly WorldRecord[]> {
  const coming: Promise<readonly WorldRecord[]>[] = [];
  const readOne = async ({
    address,
    stretches,
  }: Reading): Promise<readonly WorldRecord[]> => {
    try {
      return await read(address, stretches);
    } catch (error) {
      throw new BrokenWorld(address, error);
    }
  };
  for (const i of files.keys()) {
    for (const file of files.slice(coming.length, i + 1 + AHEAD)) {
      const own = readOne(file);
      // It is thrown when its turn comes, and until then nobody waits for it.
      own.catch(() => {});
      coming.push(own);
    }
    yield await (coming[i] as Promise<readonly WorldRecord[]>);
    coming[i] = Promise.resolve([]);
  }
}

/** The file that tells where everything stands and lies, with the parts that all marks point at. */
const FIRST = "/first.0.bin.gz";

async function firstOf({
  files,
  read,
}: OpeningOptions): Promise<readonly WorldRecord[]> {
  const address = files.find((own) => own.endsWith(FIRST));
  if (address === undefined) throw new BrokenWorld(FIRST, "It isn't there.");
  try {
    return await read(address);
  } catch (error) {
    throw new BrokenWorld(address, error);
  }
}

/** Hands records to those who draw, and keeps what the page itself has to know. */
class Filling {
  readonly facts = new Facts();
  readonly heights = new Heights();
  readonly cells: Opened["cells"][number][] = [];
  bytes = 0;
  readonly #pace: Pace;
  #since: number;

  constructor(pace: Pace) {
    this.#pace = pace;
    this.#since = pace.clock();
  }

  async take(records: readonly WorldRecord[], drawers: Drawers): Promise<void> {
    const { clock, rest, turn } = this.#pace;
    for (const record of records) {
      this.bytes += drawers.hold(record);
      this.#keep(record);
      if (clock() - this.#since < turn) continue;
      await rest();
      this.#since = clock();
    }
  }

  #keep(record: WorldRecord): void {
    this.facts.take(record);
    if (record.type === "square") this.heights.take(record);
    if (record.type !== "cell") return;
    const { i, j, clumps } = record;
    this.cells.push({ i, j, ...(clumps && { clumps }) });
  }
}

export async function opened(options: OpeningOptions): Promise<Opened> {
  const { files, read, drawers: made, progress, pace } = options;
  const start = await firstOf(options);
  const land = start.find((own) => own.type === "land");
  if (!land) throw new BrokenWorld(FIRST, "It has no land.");
  const lie = new Lie(land.index, files);
  const rest = readingsOf(lie.land);
  const drawers = made(land);
  const filling = new Filling(pace);
  await filling.take(start, drawers);
  let done = 0;
  for await (const records of inOrder(rest, read)) {
    await filling.take(records, drawers);
    progress(++done / rest.length);
  }
  const { cells, facts, heights, bytes } = filling;
  return { land, lie, cells, facts, heights, drawers, bytes };
}
