// The ground of a project's land as it was measured for its last world. It lies
// beside `land.json`, and the next land keeps each value of it that is still as good.

import { readFileSync } from "node:fs";
import { rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { deserialize, serialize } from "node:v8";
import { constants, zstdCompressSync, zstdDecompressSync } from "node:zlib";
import type { Settled } from "@gaia/land";

/** Goes up whenever `Settled` gets another form. */
const FORM = 1;
const PACKING = {
  params: {
    [constants.ZSTD_c_compressionLevel]: 3,
    // Unpacking then notices a broken file.
    [constants.ZSTD_c_checksumFlag]: 1,
  },
};

interface Stored {
  readonly form: number;
  readonly ground: Settled;
}

/** The file for the project whose worlds lie in a folder. */
export const groundFile = (worlds: string): string =>
  join(dirname(worlds), "ground.bin");

/** Undefined where no ground is remembered, or in another form. The land is then measured as if it were new, which moves it by less than anybody sees. */
export function rememberedGround(path: string): Settled | undefined {
  try {
    const stored = deserialize(
      zstdDecompressSync(readFileSync(path)),
    ) as Stored;
    return stored.form === FORM ? stored.ground : undefined;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      console.error("gaia: could not read how the ground lay:", error);
    }
    return undefined;
  }
}

export async function rememberGround(
  worlds: string,
  ground: Settled,
): Promise<void> {
  const path = groundFile(worlds);
  const fresh = `${path}.${process.pid}`;
  const stored: Stored = { form: FORM, ground };
  await writeFile(fresh, zstdCompressSync(serialize(stored), PACKING));
  await rename(fresh, path);
}
