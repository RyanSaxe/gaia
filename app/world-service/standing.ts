// Where somebody stood last in the painted world of a project. It lies beside the
// project's worlds and not in the engine's store: the engine answers one call after the
// other, and whoever quits while it reads their code would have to wait for it.

import { readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { Standing } from "./protocol.ts";
import { worldsOf } from "./world-files.ts";

/** The writes one after the other, so that the last place told is the one that stays. */
let writing: Promise<void> = Promise.resolve();
/** Resolves when all that was told is on the disk. */
export const standingsKept = (): Promise<void> => writing;

const fileOf = (dataDir: string, projectId: string): string =>
  join(dirname(worldsOf(dataDir, projectId)), "standing.json");

function isStanding(s: unknown): s is Standing {
  if (typeof s !== "object" || s === null) return false;
  const { x, z, yaw, pitch } = s as Partial<Record<keyof Standing, unknown>>;
  return [x, z, yaw, pitch].every(Number.isFinite);
}

/** Keeps a place, unless it is none. */
export function keepStanding(
  dataDir: string,
  projectId: string,
  standing: unknown,
): Promise<void> {
  if (!isStanding(standing)) return writing;
  const path = fileOf(dataDir, projectId);
  const write = async (): Promise<void> => {
    const fresh = `${path}.${process.pid}`;
    await writeFile(fresh, JSON.stringify(standing));
    await rename(fresh, path);
  };
  writing = writing.then(write).catch((error: Error) => {
    console.error(`gaia: could not keep where one stood: ${error.message}`);
  });
  return writing;
}

/** Undefined when nobody has stood in a world of this project yet. */
export async function standingIn(
  dataDir: string,
  projectId: string,
): Promise<Standing | undefined> {
  await writing;
  try {
    const standing: unknown = JSON.parse(
      await readFile(fileOf(dataDir, projectId), "utf8"),
    );
    return isStanding(standing) ? standing : undefined;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      console.error(
        `gaia: could not read where one stood: ${(error as Error).message}`,
      );
    }
    return undefined;
  }
}
