// The painting that hangs for a project on the wall of the start page: the finished map of
// its world, made small by the page. It lies beside the project's worlds and not in one of
// them, so it still hangs there when newer code has another world, or none is left.

import { createHash } from "node:crypto";
import { mkdir, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { picturesIn } from "./pictures.ts";
import type { Paintings } from "./recent.ts";
import {
  wallOf,
  wallUrl,
  worldUrl,
  worldsIn,
  worldsOf,
} from "./world-files.ts";

/** The name under which the page sends the painting (`world.picture`) and gets it back. */
export const ON_WALL = "wall";

/** How many letters of its hash name a painting, so that an address never shows an older one. */
const LETTERS = 16;
const FRESH = ".fresh";

/** Hangs a painting in the place of the one before. It is whole or not there. */
export async function hang(
  dataDir: string,
  projectId: string,
  bytes: Uint8Array,
): Promise<void> {
  const folder = wallOf(dataDir, projectId);
  const name = createHash("sha256").update(bytes).digest("hex");
  const file = name.slice(0, LETTERS);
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

/** The address of a project's painting, if one hangs. */
export async function hanging(
  dataDir: string,
  projectId: string,
): Promise<string | undefined> {
  const files = await readdir(wallOf(dataDir, projectId)).catch(
    (error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return [];
      throw error;
    },
  );
  const file = files.find((name) => !name.endsWith(FRESH));
  return file === undefined ? undefined : wallUrl(projectId, file);
}

/** The names under which the page keeps the finished maps of a world. */
const MAPS: ReadonlySet<string> = new Set(["mapwide", "maptall"]);

/** The address of the newest finished map in full size that a world of the project still has. */
async function fullMap(
  dataDir: string,
  projectId: string,
): Promise<string | undefined> {
  const maps = (await worldsIn(dataDir, projectId)).map(async (world) => {
    const folder = join(worldsOf(dataDir, projectId), world);
    const files = Object.entries(await picturesIn(folder))
      .filter(([name]) => MAPS.has(name))
      .map(async ([, file]) => ({
        url: worldUrl({ projectId, world }, file),
        at: (await stat(join(folder, file))).mtimeMs,
      }));
    return Promise.all(files);
  });
  const newest = (await Promise.all(maps))
    .flat()
    .toSorted((a, b) => b.at - a.at)[0];
  return newest?.url;
}

export async function paintingsOf(
  dataDir: string,
  projectId: string,
): Promise<Paintings> {
  const picture = await hanging(dataDir, projectId);
  const map = await fullMap(dataDir, projectId);
  return {
    ...(picture !== undefined && { picture }),
    ...(map !== undefined && { map }),
  };
}

export async function takeDown(
  dataDir: string,
  projectId: string,
): Promise<void> {
  await rm(wallOf(dataDir, projectId), { recursive: true, force: true });
}
