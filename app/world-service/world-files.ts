// Where the files of a built world lie, and the address by which the page loads
// them. The builder writes them into the project's folder in Gaia's app data,
// beside the engine's store, and main serves them under a scheme of its own
// (`app/main/world-scheme.ts`).

import { existsSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { join } from "node:path";

export const WORLD_SCHEME = "gaia-world";
/** Addresses are `gaia-world://files/<project ID>/<file>`. An ID can't be the host, which browsers turn to lower case. */
const HOST = "files";

/** A commit hash or a content hash, by the same rule as the engine's store. */
const PROJECT_ID = /^[A-Za-z0-9_-]{1,128}$/;
/** A plain file name. No folder and no dot at its start can pass. */
const FILE = /^[a-z0-9_-][a-z0-9._-]*$/;

const PROJECTS = "projects";
const WORLD = "world";

/** The folder of a project's built world. */
export function worldFolder(dataDir: string, projectId: string): string {
  if (!PROJECT_ID.test(projectId)) {
    throw new Error(`Not a project ID: ${projectId}`);
  }
  return join(dataDir, PROJECTS, projectId, WORLD);
}

/** The folders of all built worlds. */
export async function worldFolders(
  dataDir: string,
): Promise<readonly string[]> {
  const projects = join(dataDir, PROJECTS);
  return (await readdir(projects))
    .map((id) => join(projects, id, WORLD))
    .filter((folder) => existsSync(folder));
}

export const worldUrl = (projectId: string, file: string): string =>
  `${WORLD_SCHEME}://${HOST}/${projectId}/${file}`;

/** The path of the file that an address names, or null when it names none. */
export function worldFileAt(dataDir: string, address: string): string | null {
  const { pathname, host } = new URL(address);
  const [, projectId, file, ...deeper] = pathname.split("/");
  if (host !== HOST) return null;
  if (projectId === undefined || file === undefined || deeper.length > 0) {
    return null;
  }
  if (!PROJECT_ID.test(projectId) || !FILE.test(file)) return null;
  return join(worldFolder(dataDir, projectId), file);
}
