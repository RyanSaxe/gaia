// The finished worlds on this computer. Each lies in a folder named after its plan,
// with a note beside its files that says what it was made of, so that it can be
// opened again without being built. A project has one, and when all of them take
// too much of the disk, those that were opened longest ago go.

import {
  readFile,
  readdir,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { worldFolders } from "../world-service/world-files.ts";
import type { BuiltWorld } from "./protocol.ts";
import { clear } from "./scratch.ts";
import { isShown } from "./uses.ts";

type Sizes = Readonly<Record<string, number>>;

/** What was ordered when a world was last opened, by names from `nameOf`. Different orders may come to the same plan. */
export interface Ordered {
  /** The code that built it (`codeVersion`). Another may write other files, which a page can't read. */
  readonly version: string;
  readonly order: string;
  /** Of the code alone, if that decides the rest because its answers were complete. */
  readonly code?: string;
}

interface Finished extends Ordered {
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

/** The world of a project that was opened under the name `asked` before, if it is there. */
export async function finishedFor(
  worlds: string,
  by: "order" | "code",
  asked: string,
): Promise<Finished | undefined> {
  return (await allFinished(worlds)).find((world) => world[by] === asked);
}

/** The world of a project that was opened last and that this version built, but not the one named `except`. */
export async function lastFinished(
  worlds: string,
  version: string,
  except?: string,
): Promise<Finished | undefined> {
  const all = (await allFinished(worlds)).filter(
    (one) => one.version === version && one.world.name !== except,
  );
  const opened = await Promise.all(
    all.map(async (one) => {
      const note = join(worlds, one.world.name, NOTE);
      return { one, at: (await stat(note)).mtimeMs };
    }),
  );
  return opened.toSorted((a, b) => b.at - a.at)[0]?.one;
}

async function allFinished(worlds: string): Promise<readonly Finished[]> {
  if (!existsSync(worlds)) return [];
  const folders = (await readdir(worlds)).map((name) => join(worlds, name));
  const all = await Promise.all(folders.map(finishedIn));
  return all.filter((world) => world !== undefined);
}

/** The folder of the project's world that was opened last, if one is there. */
export async function lastOpened(worlds: string): Promise<string | undefined> {
  if (!existsSync(worlds)) return undefined;
  const all = await Promise.all(
    (await readdir(worlds)).map((name) => keptIn(join(worlds, name))),
  );
  const newest = all.toSorted((a, b) => b.opened - a.opened)[0];
  return newest && newest.opened > 0 ? newest.folder : undefined;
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
  { world, sizes }: Finished,
  ordered: Ordered,
): Promise<BuiltWorld> {
  try {
    await write(folder, { ...ordered, world, sizes });
  } catch (error) {
    // The world can be opened all the same, even if the disk has no room for a note.
    console.error("gaia: could not note that a world was opened:", error);
  }
  return world;
}

/** Notes what the world in a folder was made of, once all its files are there. */
export async function noteFinished(
  folder: string,
  ordered: Ordered,
  world: BuiltWorld,
): Promise<void> {
  const sizes = await sizesOf(folder, await readdir(folder));
  await write(folder, { ...ordered, world, sizes });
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

const isOf = (worlds: string, folder: string): boolean =>
  dirname(folder) === worlds;

/** The worlds that no page shows. */
async function unshown(dataDir: string): Promise<readonly string[]> {
  const folders = await worldFolders(dataDir);
  const areShown = await Promise.all(folders.map(isShown));
  return folders.filter((_, i) => !areShown[i]);
}

/** The worlds of all other projects than that of `worlds`, and those that were opened longest ago first. */
async function others(
  dataDir: string,
  worlds: string,
): Promise<readonly Kept[]> {
  const folders = await unshown(dataDir);
  const all = folders.filter((folder) => !isOf(worlds, folder)).map(keptIn);
  return (await Promise.all(all)).toSorted((a, b) => a.opened - b.opened);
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

/** Frees so many bytes of the disk, if the worlds of other projects than that of `worlds` have them. */
export async function freeBytes(
  dataDir: string,
  worlds: string,
  bytes: number,
): Promise<void> {
  const all = await others(dataDir, worlds);
  if (bytesOf(all) >= bytes) await letGo(all, bytes);
}

/** Keeps the one world in `needed` for its project, and lets those of others go until all have at most so many bytes together. A world that a page shows stays either way. */
export async function keepWithin(
  dataDir: string,
  needed: string,
  most: number,
): Promise<void> {
  const worlds = dirname(needed);
  for (const folder of await unshown(dataDir)) {
    if (isOf(worlds, folder) && folder !== needed) await clear(folder);
  }
  const all = await others(dataDir, worlds);
  const { bytes } = await keptIn(needed);
  await letGo(all, bytesOf(all) + bytes - most);
}

/** Makes sure that nobody opens a world again, because the page found it broken. */
export const forget = (folder: string): Promise<void> =>
  rm(join(folder, NOTE), { force: true });
