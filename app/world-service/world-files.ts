// Where the files of built worlds lie, and the address by which the page loads
// them. The builder writes them into the project's folder in Gaia's app data,
// beside the engine's store, and main serves them under a scheme of its own
// (`app/main/world-scheme.ts`). Every world has a folder with its own name, so what
// lies at an address never changes, and is gone when its world is.

import { existsSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { join } from "node:path";

export const WORLD_SCHEME = "gaia-world";
/** Addresses are `gaia-world://files/<project ID>/<world>/<file>`. An ID can't be the host, which browsers turn to lower case. */
const HOST = "files";

/** A project's ID or a world's name: a commit hash or a content hash, by the same rule as the engine's store. */
const NAME = /^[A-Za-z0-9_-]{1,128}$/;
/** A plain file name. No folder and no dot at its start can pass. */
const FILE = /^[a-z0-9_-][a-z0-9._-]*$/;

const PROJECTS = "projects";
const WORLDS = "worlds";
/** Stands in an address where a world's name would. No world has it, since those are hashes. */
const WALL = "wall";

/** The folder that holds the worlds of a project, each in a folder of its own. */
export function worldsOf(dataDir: string, projectId: string): string {
  if (!NAME.test(projectId)) throw new Error(`Not a project ID: ${projectId}`);
  return join(dataDir, PROJECTS, projectId, WORLDS);
}

/** The folder of the painting that hangs for a project on the start page (`wall.ts`). */
export function wallOf(dataDir: string, projectId: string): string {
  return join(worldsOf(dataDir, projectId), "..", WALL);
}

/** The names of the folders in one, or none where there is no such folder. */
async function foldersIn(folder: string): Promise<readonly string[]> {
  if (!existsSync(folder)) return [];
  const all = await readdir(folder, { withFileTypes: true });
  return all.filter((one) => one.isDirectory()).map(({ name }) => name);
}

/** The names of a project's worlds. */
export const worldsIn = (
  dataDir: string,
  projectId: string,
): Promise<readonly string[]> => foldersIn(worldsOf(dataDir, projectId));

/** The folders of all built worlds, whatever their project. */
export async function worldFolders(
  dataDir: string,
): Promise<readonly string[]> {
  const projects = await foldersIn(join(dataDir, PROJECTS));
  const worlds = projects.map(async (projectId) => {
    const folder = join(dataDir, PROJECTS, projectId, WORLDS);
    return (await foldersIn(folder)).map((world) => join(folder, world));
  });
  return (await Promise.all(worlds)).flat();
}

/** One world of a project. */
export interface WorldPlace {
  readonly projectId: string;
  readonly world: string;
}

export const worldUrl = (
  { projectId, world }: WorldPlace,
  file: string,
): string => `${WORLD_SCHEME}://${HOST}/${projectId}/${world}/${file}`;

export const wallUrl = (projectId: string, file: string): string =>
  worldUrl({ projectId, world: WALL }, file);

/** The world and the file that an address names, or null when it names none. */
export function placeAt(
  address: string,
): (WorldPlace & { readonly file: string }) | null {
  const { pathname, host } = new URL(address);
  const [, projectId = "", world = "", file = "", ...deeper] =
    pathname.split("/");
  if (host !== HOST || deeper.length > 0) return null;
  if (![projectId, world].every((name) => NAME.test(name))) return null;
  return FILE.test(file) ? { projectId, world, file } : null;
}

/** The path of the file that an address names, or null when it names none. */
export function worldFileAt(dataDir: string, address: string): string | null {
  const place = placeAt(address);
  if (place === null) return null;
  const { projectId, world, file } = place;
  const folder =
    world === WALL
      ? wallOf(dataDir, projectId)
      : join(worldsOf(dataDir, projectId), world);
  return join(folder, file);
}
