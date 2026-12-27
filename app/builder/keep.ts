// Finished pieces on the disk. Each lies under a name of all that it was made of,
// so whoever is to make the same again takes it from there. All worlds share
// them: the same bush may stand in two.

import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { readdir, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { deserialize, serialize } from "node:v8";
import { threadId } from "node:worker_threads";
import { constants, zstdCompressSync, zstdDecompressSync } from "node:zlib";
import { type ClosePiece, Lent } from "./close.ts";
import { digestOf } from "./digest.ts";
import type { ZippedRecord } from "./stretches.ts";

/** Height of the ground at a point, or whatever else a piece asks of the place it is made for. */
export type Ask = (u: number, v: number) => number;

/** A piece as it is stored, with what it had asked while it was made and the answers, three numbers for each question. */
interface Stored<Made> {
  readonly asked: Float64Array;
  readonly made: Made;
}

/** A piece with records that are only read from close by. Those lie apart from it. */
export interface WithClose<Made> {
  readonly made: Made;
  readonly close: readonly ZippedRecord[];
}
interface Apart<Made> {
  readonly made: Made;
  readonly close: readonly Omit<ZippedRecord, "zipped">[];
}

export interface KeepOptions {
  readonly folder: string;
  /** Names the code that makes the pieces (`codeVersion`). */
  readonly version: string;
  /** The folder of the project's last world, which has the close records of its pieces. */
  readonly last?: string | undefined;
}

const PACKING = {
  params: {
    [constants.ZSTD_c_compressionLevel]: 1,
    // Unpacking then notices a broken file.
    [constants.ZSTD_c_checksumFlag]: 1,
  },
};

const NOTHING: Ask = () => {
  throw new Error("This piece has nothing to ask.");
};

/** The file name of a piece that is made of this by this version. */
const nameOf = (version: string, from: readonly unknown[]): string =>
  digestOf([version, from]);

/** Whether a piece lies there. It may still be broken, and is made anew then. */
export const isKept = (
  { folder, version }: KeepOptions,
  from: readonly unknown[],
): boolean => existsSync(join(folder, nameOf(version, from)));

export class Keep {
  readonly #folder: string;
  readonly #version: string;
  readonly #last: Lent | undefined;

  constructor({ folder, version, last }: KeepOptions) {
    this.#last = last === undefined ? undefined : new Lent(last);
    this.#folder = folder;
    this.#version = version;
    mkdirSync(folder, { recursive: true });
  }

  /** Gives what `make` makes, from the disk if it was made before. `from` is all that it depends on, except for what it asks by `ask`. */
  piece<Made>(
    from: readonly unknown[],
    make: (ask: Ask) => Made,
    ask: Ask = NOTHING,
  ): Made {
    const path = join(this.#folder, this.#nameOf(from));
    const had = this.#read(path) as Stored<Made> | undefined;
    if (had !== undefined && isAnswered(had.asked, ask)) return had.made;
    const { asked, made } = answeredBy(ask, make);
    this.#write(path, zstdCompressSync(serialize({ asked, made }), PACKING));
    return made;
  }

  /** The same for a piece with close records. They are taken from the last world if it has them, and lie beside the piece until its own world is finished. */
  withClose<Made>(
    from: readonly unknown[],
    make: () => WithClose<Made>,
  ): Made & { readonly close: ClosePiece } {
    const piece = this.#nameOf(from);
    const path = join(this.#folder, piece);
    const had = this.#read(path) as Apart<Made> | undefined;
    if (had !== undefined) {
      const { made, close } = had;
      const zipped = close.length === 0 ? [] : this.#zippedOf(piece);
      if (zipped?.length === close.length) {
        const records = close.map((own, k) => ({
          ...own,
          zipped: zipped[k] as Uint8Array,
        }));
        return { ...made, close: { piece, records } };
      }
    }
    const { made, close: records } = make();
    const close = records.map(({ zipped: _, ...own }) => own);
    // Whoever finds the piece may count on what lies beside it.
    if (records.length > 0) {
      const zipped = serialize(records.map((record) => record.zipped));
      this.#write(besides(path), zipped);
    }
    const stored: Apart<Made> = { made, close };
    this.#write(path, zstdCompressSync(serialize(stored), PACKING));
    return { ...made, close: { piece, records } };
  }

  #nameOf(from: readonly unknown[]): string {
    return nameOf(this.#version, from);
  }

  #zippedOf(piece: string): readonly Uint8Array[] | undefined {
    const lent = this.#last?.of(piece);
    if (lent !== undefined) return lent;
    try {
      const file = readFileSync(besides(join(this.#folder, piece)));
      // Each has memory of its own, which can be handed on.
      return (deserialize(file) as Uint8Array[]).map((one) =>
        Uint8Array.from(one),
      );
    } catch {
      return undefined;
    }
  }

  #read(path: string): unknown {
    try {
      const file = readFileSync(path);
      const now = new Date();
      utimesSync(path, now, now);
      return deserialize(zstdDecompressSync(file));
    } catch {
      // It isn't there or it is broken, and is made anew either way.
      return undefined;
    }
  }

  #write(path: string, bytes: Uint8Array): void {
    const fresh = `${path}.${process.pid}-${threadId}`;
    try {
      writeFileSync(fresh, bytes);
      renameSync(fresh, path);
    } catch {
      // It is only made anew another time. On Windows this happens when somebody else has the file open, and what is left goes with the pieces that nobody uses.
    }
  }
}

/** Where the close records of a piece lie until a finished world has them. */
const besides = (path: string): string => `${path}.close`;

/** Makes something and notes what it asks. */
function answeredBy<Made>(ask: Ask, make: (ask: Ask) => Made): Stored<Made> {
  const asked: number[] = [];
  const made = make((u, v) => {
    const answer = ask(u, v);
    asked.push(u, v, answer);
    return answer;
  });
  return { asked: Float64Array.from(asked), made };
}

/** Whether all that a piece had asked would be answered in the same way here. */
function isAnswered(asked: Float64Array, ask: Ask): boolean {
  for (let i = 0; i < asked.length; i += 3) {
    const answer = ask(asked[i] as number, asked[i + 1] as number);
    if (!Object.is(answer, asked[i + 2])) return false;
  }
  return true;
}

/** Removes the close records of pieces, because a finished world has them. */
export async function handOver(
  folder: string,
  pieces: readonly string[],
): Promise<void> {
  for (const piece of pieces) {
    await rm(besides(join(folder, piece)), { force: true });
  }
}

interface File {
  readonly path: string;
  readonly size: number;
  readonly used: number;
}

/** All pieces in a folder, those first that nobody has used for the longest time. */
async function filesIn(folder: string): Promise<readonly File[]> {
  if (!existsSync(folder)) return [];
  const files = await Promise.all(
    (await readdir(folder)).map(async (name): Promise<File[]> => {
      const path = join(folder, name);
      // A thread may just have finished and renamed it.
      const now = await stat(path).catch(() => undefined);
      return now ? [{ path, size: now.size, used: now.mtimeMs }] : [];
    }),
  );
  return files.flat().toSorted((a, b) => a.used - b.used);
}

const sizeOf = (files: readonly File[]): number =>
  files.reduce((sum, { size }) => sum + size, 0);

/** Removes files from the first one on, until so many bytes are free. Gives how many were. */
async function remove(files: readonly File[], bytes: number): Promise<number> {
  let gone = 0;
  for (const { path, size } of files) {
    if (gone >= bytes) break;
    await rm(path, { force: true });
    gone += size;
  }
  return gone;
}

/** Removes the pieces that nobody has used for the longest time, until so many bytes are free or none is left. Gives how many were freed. */
export const freePieces = async (
  folder: string,
  bytes: number,
): Promise<number> => remove(await filesIn(folder), bytes);

/** Removes the pieces that nobody has used for the longest time, until all of them together have at most so many bytes. */
export async function trim(folder: string, most: number): Promise<void> {
  const files = await filesIn(folder);
  await remove(files, sizeOf(files) - most);
}
