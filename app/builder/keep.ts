// Finished pieces on the disk. Each lies under a name of all that it was made of,
// so whoever is to make the same again takes it from there. All worlds share
// them: the same bush may stand in two.

import { createHash } from "node:crypto";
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

/** Height of the ground at a point, or whatever else a piece asks of the place it is made for. */
export type Ask = (u: number, v: number) => number;

/** A piece as it is stored, with what it had asked while it was made and the answers, three numbers for each question. */
interface Stored<Made> {
  readonly asked: Float64Array;
  readonly made: Made;
}

export interface KeepOptions {
  readonly folder: string;
  /** Names the code that makes the pieces (`codeVersion`). */
  readonly version: string;
  /** Whether there is room for more. */
  readonly takesNew: boolean;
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

export class Keep {
  readonly #folder: string;
  readonly #version: string;

  readonly #takesNew: boolean;

  constructor({ folder, version, takesNew }: KeepOptions) {
    this.#takesNew = takesNew;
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
    const name = createHash("sha256")
      .update(this.#version)
      .update(serialize(from))
      .digest("hex");
    const path = join(this.#folder, name);
    const had = this.#read<Made>(path);
    if (had !== undefined && isAnswered(had.asked, ask)) return had.made;
    const asked: number[] = [];
    const made = make((u, v) => {
      const answer = ask(u, v);
      asked.push(u, v, answer);
      return answer;
    });
    if (this.#takesNew) {
      this.#write(path, { asked: Float64Array.from(asked), made });
    }
    return made;
  }

  #read<Made>(path: string): Stored<Made> | undefined {
    try {
      const file = readFileSync(path);
      const now = new Date();
      utimesSync(path, now, now);
      return deserialize(zstdDecompressSync(file)) as Stored<Made>;
    } catch {
      // It isn't there or it is broken, and is made anew either way.
      return undefined;
    }
  }

  #write(path: string, stored: Stored<unknown>): void {
    const fresh = `${path}.${process.pid}-${threadId}`;
    try {
      writeFileSync(fresh, zstdCompressSync(serialize(stored), PACKING));
      renameSync(fresh, path);
    } catch {
      // It is only made anew another time. On Windows this happens when somebody else has the file open, and what is left goes with the pieces that nobody uses.
    }
  }
}

/** Whether all that a piece had asked would be answered in the same way here. */
function isAnswered(asked: Float64Array, ask: Ask): boolean {
  for (let i = 0; i < asked.length; i += 3) {
    const answer = ask(asked[i] as number, asked[i + 1] as number);
    if (!Object.is(answer, asked[i + 2])) return false;
  }
  return true;
}

/** Removes the pieces that nobody has used for the longest time, until all of them together have at most so many bytes. */
export async function trim(folder: string, most: number): Promise<void> {
  if (!existsSync(folder)) return;
  const files = await Promise.all(
    (await readdir(folder)).map(async (name) => {
      const path = join(folder, name);
      const { size, mtimeMs } = await stat(path);
      return { path, size, used: mtimeMs };
    }),
  );
  let left = files.reduce((sum, { size }) => sum + size, 0);
  for (const { path, size } of files.toSorted((a, b) => a.used - b.used)) {
    if (left <= most) return;
    await rm(path, { force: true });
    left -= size;
  }
}
