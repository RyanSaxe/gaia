// The painting that hangs for a project on the wall of the start page: the finished map of
// its world, made small by the page. It lies beside the project's worlds and not in one of
// them, so it still hangs there when newer code has another world, or none is left.

import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readdir, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { picturesIn } from "./pictures.ts";
import type { Paintings } from "./recent.ts";
import {
  type WorldPlace,
  wallOf,
  wallUrl,
  worldUrl,
  worldsOf,
} from "./world-files.ts";

/** The names under which the page sends the painting (`world.picture`) and gets it back, each with the name of the map that it is a small copy of. */
const COPIES: Readonly<Record<string, string>> = {
  wallwide: "mapwide",
  walltall: "maptall",
};
export const isForWall = (name: string): boolean => name in COPIES;

/** How many letters of its hash name a painting, so that an address never shows an older one. */
const LETTERS = 16;
const FRESH = ".fresh";

/** A painting that hangs. Its file is called `<hash>.<world>.<name>`. */
export interface Hanging {
  readonly url: string;
  readonly name: string;
  /** The world whose map it shows, which may be gone by now. */
  readonly world: string;
}

/** Hangs a painting of a world in the place of the one before. It is whole or not there. */
export async function hang(
  dataDir: string,
  { projectId, world }: WorldPlace,
  name: string,
  bytes: Uint8Array,
): Promise<void> {
  const folder = wallOf(dataDir, projectId);
  const hash = createHash("sha256").update(bytes).digest("hex");
  const file = `${hash.slice(0, LETTERS)}.${world}.${name}`;
  await mkdir(folder, { recursive: true });
  const before = await readdir(folder);
  const fresh = join(folder, file + FRESH);
  await writeFile(fresh, bytes);
  await rename(fresh, join(folder, file));
  const old = before.filter((other) => other !== file);
  await Promise.all(
    old.map((other) => rm(join(folder, other), { force: true })),
  );
}

async function namesIn(folder: string): Promise<readonly string[]> {
  return existsSync(folder) ? readdir(folder) : [];
}

/** A project's painting, if one hangs. */
export async function hanging(
  dataDir: string,
  projectId: string,
): Promise<Hanging | undefined> {
  const files = await namesIn(wallOf(dataDir, projectId));
  const file = files.find((one) => !one.endsWith(FRESH));
  const [, world, name] = file?.split(".") ?? [];
  if (file === undefined || world === undefined || name === undefined) {
    return undefined;
  }
  return { url: wallUrl(projectId, file), name, world };
}

/** The painting that hangs for a project, and the very map that it is a copy of, as long as its world is there. */
export async function paintingsOf(
  dataDir: string,
  projectId: string,
): Promise<Paintings> {
  const painting = await hanging(dataDir, projectId);
  if (painting === undefined) return {};
  const { url: picture, name, world } = painting;
  const folder = join(worldsOf(dataDir, projectId), world);
  const maps = existsSync(folder) ? await picturesIn(folder) : {};
  const map = maps[COPIES[name] ?? ""];
  if (map === undefined) return { picture };
  return { picture, map: worldUrl({ projectId, world }, map) };
}

export async function takeDown(
  dataDir: string,
  projectId: string,
): Promise<void> {
  await rm(wallOf(dataDir, projectId), { recursive: true, force: true });
}
