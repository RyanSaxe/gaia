// Pictures that the page makes of a painted world, such as its map. They lie
// beside the world's files and go away with them, since they show this world and
// no other.

import { existsSync } from "node:fs";
import { readdir, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";

const FIRST = "picture.";
const NAME = /^[a-z0-9]{1,40}$/;

/** Keeps a picture in the folder of its world. A picture is whole or not there. */
export async function keepPicture(
  folder: string,
  name: string,
  bytes: Uint8Array,
): Promise<void> {
  if (!NAME.test(name)) throw new Error(`Not a name for a picture: ${name}`);
  const path = join(folder, FIRST + name);
  const fresh = join(folder, `fresh.${name}`);
  await writeFile(fresh, bytes);
  await rename(fresh, path);
}

/** The files of all pictures in the folder of a world, by their names. */
export async function picturesIn(
  folder: string,
): Promise<Readonly<Record<string, string>>> {
  if (!existsSync(folder)) return {};
  const files = await readdir(folder);
  return Object.fromEntries(
    files
      .filter((file) => file.startsWith(FIRST))
      .map((file) => [file.slice(FIRST.length), file]),
  );
}
