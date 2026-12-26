// The finished worlds on this computer, one for each project. Each has a note
// beside its files that says what it was made of, so that it can be opened again
// without being built. When all of them take too much of the disk, those that were
// opened longest ago go.

import { readFile, readdir, rename, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { worldFolders } from "../world-service/world-files.ts";
import type { BuiltWorld } from "./protocol.ts";
import { clear } from "./scratch.ts";

/** What a world was made of, by names from `nameOf`. */
interface Origin {
  /** What was ordered. */
  readonly order: string;
  /** The plan it came to, which alone decides the files. Different orders may come to the same. */
  readonly plan: string;
}

type Sizes = Readonly<Record<string, number>>;

interface Finished extends Origin {
  readonly world: BuiltWorld;
  /** The bytes of each file. */
  readonly sizes: Sizes;
}

/** The file with the note. When it was written tells when the world was last opened. */
const NOTE = "world.json";

async function sizesOf(
  folder: string,
  files: readonly string[],
): Promise<Sizes> {
  const sizes = files.map(async (name) => {
    const { size } = await stat(join(folder, name));
    return [name, size] as const;
  });
  return Object.fromEntries(await Promise.all(sizes));
}

/** The finished world in a folder, unless there is none, or one of its files is missing or was cut short. */
export async function finishedIn(
  folder: string,
): Promise<Finished | undefined> {
  try {
    const note = await readFile(join(folder, NOTE), "utf8");
    const world = JSON.parse(note) as Finished;
    const sizes = await sizesOf(folder, Object.keys(world.sizes));
    return isDeepStrictEqual(sizes, world.sizes) ? world : undefined;
  } catch {
    // Whatever is wrong with it, a new world takes its place.
    return undefined;
  }
}

async function write(folder: string, world: Finished): Promise<void> {
  const note = join(folder, NOTE);
  await writeFile(`${note}.new`, JSON.stringify(world));
  await rename(`${note}.new`, note);
}

/** Notes that a finished world is opened, for this order. */
export async function reopen(
  folder: string,
  last: Finished,
  order: string,
): Promise<BuiltWorld> {
  try {
    await write(folder, { ...last, order });
  } catch (error) {
    // The world can be opened all the same, even if the disk has no room for a note.
    console.error("gaia: could not note that a world was opened:", error);
  }
  return last.world;
}

/** Notes what the world in a folder was made of, once all its files are there. */
export async function noteFinished(
  folder: string,
  origin: Origin,
  world: BuiltWorld,
): Promise<void> {
  const sizes = await sizesOf(folder, await readdir(folder));
  await write(folder, { ...origin, world, sizes });
}

interface Kept {
  readonly folder: string;
  readonly bytes: number;
  /** When it was last opened, in milliseconds. 0 if it has no note, so that nobody can open it. */
  readonly opened: number;
}

async function keptIn(folder: string): Promise<Kept> {
  const sizes = await sizesOf(folder, await readdir(folder));
  return {
    folder,
    bytes: Object.values(sizes).reduce((sum, size) => sum + size, 0),
    opened: NOTE in sizes ? (await stat(join(folder, NOTE))).mtimeMs : 0,
  };
}

const bytesOf = (worlds: readonly Kept[]): number =>
  worlds.reduce((sum, { bytes }) => sum + bytes, 0);

/** All worlds but the one in `needed`, and those that were opened longest ago first. */
async function others(
  dataDir: string,
  needed: string,
): Promise<readonly Kept[]> {
  const folders = (await worldFolders(dataDir)).filter((f) => f !== needed);
  const worlds = await Promise.all(folders.map(keptIn));
  return worlds.toSorted((a, b) => a.opened - b.opened);
}

/** Removes worlds, the first ones first, until so many bytes are free or none is left. */
async function letGo(worlds: readonly Kept[], bytes: number): Promise<void> {
  let left = bytes;
  for (const world of worlds) {
    if (left <= 0) return;
    await clear(world.folder);
    left -= world.bytes;
  }
}

/** Frees so many bytes of the disk, if worlds other than the one in `needed` have them. Says whether they had. */
export async function freeBytes(
  dataDir: string,
  needed: string,
  bytes: number,
): Promise<boolean> {
  const worlds = await others(dataDir, needed);
  const isEnough = bytesOf(worlds) >= bytes;
  if (isEnough) await letGo(worlds, bytes);
  return isEnough;
}

/** Lets other worlds go until they and the one in `needed` have at most so many bytes together. */
export async function keepWithin(
  dataDir: string,
  needed: string,
  most: number,
): Promise<void> {
  const worlds = await others(dataDir, needed);
  const { bytes } = await keptIn(needed);
  await letGo(worlds, bytesOf(worlds) + bytes - most);
}
