// The code that a painted world shows, packed beside its files. An older world can so be
// opened with the code that belongs to its houses, although the folder has other code by
// now.

import { readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { gunzip, gzip } from "node:zlib";

const [zipped, unzipped] = [promisify(gzip), promisify(gunzip)];

/** Which code it is. A folder that was read from the disk has no commit. */
export interface CodeNote {
  /** The name of the codebase. */
  readonly name: string;
  readonly commit?: string;
}

/** It gets a new name when `packCode` packs something else, so that nobody reads code in an older form. */
const NOTE = "code-2.json";
const FILE = "code.bin.gz";

async function noteIn(folder: string): Promise<CodeNote | undefined> {
  try {
    const note = await readFile(join(folder, NOTE), "utf8");
    return JSON.parse(note) as CodeNote;
  } catch {
    // None is there yet, and one that can't be read is written again.
    return undefined;
  }
}

/** Keeps the packed code (`packCode`) of a world, unless it lies there already. That of one commit changes as Jev judges more of it. */
export async function keepCode(
  folder: string,
  { name, commit }: CodeNote,
  code: Uint8Array,
): Promise<void> {
  const last = await codeIn(folder);
  const isSame = last !== undefined && Buffer.compare(last.code, code) === 0;
  if (isSame && last.commit === commit) return;
  const write = async (file: string, bytes: Uint8Array): Promise<void> => {
    const path = join(folder, file);
    await writeFile(`${path}.new`, bytes);
    await rename(`${path}.new`, path);
  };
  await write(FILE, await zipped(code));
  const note: CodeNote = { name, ...(commit !== undefined && { commit }) };
  await write(NOTE, Buffer.from(JSON.stringify(note)));
}

/** The code of a world, or nothing if it was never kept or can't be read. */
export async function codeIn(
  folder: string,
): Promise<(CodeNote & { readonly code: Uint8Array }) | undefined> {
  const note = await noteIn(folder);
  if (note === undefined) return undefined;
  try {
    const code = await unzipped(await readFile(join(folder, FILE)));
    return { ...note, code: Uint8Array.from(code) };
  } catch (error) {
    console.error(`gaia: the code of a world can't be read:`, error);
    return undefined;
  }
}
