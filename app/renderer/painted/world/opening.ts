// Loads what has to be there before anybody sees the world: all of it as it is seen
// from afar, and every thing but its finest marks.

import type {
  LandRecord,
  PartsRecord,
  WorldRecord,
} from "../../../builder/records.ts";
import type { Scene } from "@gaia/draw";
import { Gathered, sceneOf, shellOf } from "./known.ts";
import { Lie, type Reading, type Stretch, readingsOf } from "./lying.ts";
import { nameOfRecord } from "./names.ts";

/** Those who draw. They get every record that has something to draw, and know nothing of files. */
export interface Drawers {
  /** Puts what a record holds on the chip, and says how many bytes it takes there. The shared parts come before all else, and the clumps that a cell names before the cell. */
  readonly hold: (record: WorldRecord) => number;
  /** Gives back what was held under a name of `names.ts`. */
  readonly release: (name: string) => void;
  /** Makes sure that so many bytes of clumps can still come without anything having to grow. */
  readonly makeRoom: (clumps: number) => void;
  /** Bytes of clumps that can still fit on the chip before reaching its limit. */
  readonly clumpRoom?: number;
  /** Draws pieces in this order from now on, as if they had come in it. */
  readonly arrange: (names: readonly string[]) => void;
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

/** A world that lies on the chip, but for what comes and goes. */
export interface Opened {
  readonly land: LandRecord;
  readonly lie: Lie;
  readonly gathered: Gathered;
  readonly scene: Scene;
  /** The shared parts by the numbers that they have on the chip. */
  readonly parts: PartsRecord;
  readonly drawers: Drawers;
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
export async function* inOrder(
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

/** What is read before all else: where everything stands and lies, and the shared parts. */
export interface First {
  readonly land: LandRecord;
  readonly lie: Lie;
  readonly parts: PartsRecord;
}

export async function firstOf({
  files,
  read,
}: Pick<OpeningOptions, "files" | "read">): Promise<First> {
  const address = files.find((own) => own.endsWith(FIRST));
  if (address === undefined) throw new BrokenWorld(FIRST, "It isn't there.");
  try {
    const records = await read(address);
    const land = records.find((own) => own.type === "land");
    const parts = records.find((own) => own.type === "parts");
    if (!land || !parts) throw new Error("It has no land or no parts.");
    return { land, parts, lie: new Lie(land.index, files) };
  } catch (error) {
    throw new BrokenWorld(address, error);
  }
}

/** Lets the page draw whenever its turn is over. It is asked between two pieces of work. */
export function pausing({
  clock,
  rest,
  turn,
}: Pace): () => Promise<void> | undefined {
  let since = clock();
  return () => {
    if (clock() - since < turn) return undefined;
    return rest().then(() => {
      since = clock();
    });
  };
}

export async function opened(options: OpeningOptions): Promise<Opened> {
  const { read, drawers: made, progress, pace } = options;
  const { land, lie, parts } = await firstOf(options);
  const rest = readingsOf(lie.land);
  const drawers = made(land);
  const gathered = new Gathered();
  const pause = pausing(pace);
  drawers.hold(parts);
  let done = 0;
  for await (const records of inOrder(rest, read)) {
    for (const record of records) {
      const bytes = drawers.hold(record);
      gathered.take(nameOfRecord(record), { shell: shellOf(record), bytes });
      await pause();
    }
    progress(++done / rest.length);
  }
  const scene = sceneOf(land, gathered);
  return { land, lie, parts, gathered, scene, drawers };
}
