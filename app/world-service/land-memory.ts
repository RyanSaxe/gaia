// Where a project's land lay when its world was last built. It lies beside the
// project's worlds and not in one of them, since worlds are removed when the disk
// gets short. The world service reads it before it asks and orders, and the builder
// writes the next one when a new world takes its place.

import { readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { type Memory, memoryFrom } from "@gaia/plan";
import { worldsOf } from "./world-files.ts";

const beside = (worlds: string): string => join(dirname(worlds), "land.json");

/** The file that remembers a project's land. */
export const landFile = (dataDir: string, projectId: string): string =>
  beside(worldsOf(dataDir, projectId));

/** A file that is no JSON remembers nothing, and the next build replaces it. */
function parsed(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch (error) {
    console.error(
      `gaia: could not read where the land lay: ${(error as Error).message}`,
    );
    return undefined;
  }
}

/** Undefined when no world was built yet, or an older Gaia remembered it in another form. */
export async function rememberedLand(
  dataDir: string,
  projectId: string,
): Promise<Memory | undefined> {
  let text: string;
  try {
    text = await readFile(landFile(dataDir, projectId), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
  return memoryFrom(parsed(text), projectId);
}

/** Remembers the land of the project whose worlds lie in a folder. */
export async function rememberLand(
  worlds: string,
  memory: Memory,
): Promise<void> {
  const path = beside(worlds);
  const fresh = `${path}.${process.pid}`;
  await writeFile(fresh, JSON.stringify(memory));
  await rename(fresh, path);
}
