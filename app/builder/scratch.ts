// Where the builder makes a world until it is whole: a folder of this process in
// Gaia's app data, on the same disk as the worlds.

import { existsSync } from "node:fs";
import { mkdir, readdir, rename, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const NAME = /^building-(\d+)$/;

const scratchIn = (dataDir: string): string =>
  join(dataDir, `building-${process.pid}`);

const codeOf = (error: unknown): string | undefined =>
  (error as NodeJS.ErrnoException).code;

/** Removes a folder that nobody needs. Whatever holds it, a build does not fail for it. */
export async function clear(folder: string): Promise<void> {
  try {
    await rm(folder, { recursive: true, force: true });
  } catch (error) {
    console.error(`gaia: could not remove ${folder}:`, error);
  }
}

function isRunning(pid: number): boolean {
  try {
    // Signal 0 asks whether the process is there and sends nothing.
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return codeOf(error) === "EPERM";
  }
}

/** Removes what builders have left behind that ended in the middle of a world. Another Gaia may be building one right now, and keeps it. */
export async function clearLeftovers(dataDir: string): Promise<void> {
  await mkdir(dataDir, { recursive: true });
  const names = await readdir(dataDir);
  const left = names.filter((name) => {
    const pid = Number(NAME.exec(name)?.[1]);
    // This process has built nothing yet, so its number was that of an ended one.
    return pid > 0 && (pid === process.pid || !isRunning(pid));
  });
  await Promise.all(left.map((name) => clear(join(dataDir, name))));
}

/** How often and how long a rename is tried again. On Windows a folder can't move while somebody, such as a virus scanner, has a file in it open. */
const TRIES = 20;
const PAUSE = 100;

async function moved(from: string, to: string): Promise<void> {
  for (let left = TRIES; ; left--) {
    try {
      await rename(from, to);
      return;
    } catch (error) {
      const isHeld = ["EACCES", "EBUSY", "EPERM"].includes(codeOf(error) ?? "");
      if (!isHeld || left === 0) throw error;
      await sleep(PAUSE);
    }
  }
}

/** Renames a folder, and says whether there was one. */
async function movedIfThere(from: string, to: string): Promise<boolean> {
  try {
    await moved(from, to);
    return true;
  } catch (error) {
    if (codeOf(error) === "ENOENT") return false;
    throw error;
  }
}

/** Where a world waits while the next one takes its place. It lies beside it and never in the scratch, which anybody may clear. */
const lastOf = (folder: string): string => `${folder}.last`;

/** Brings a world back that a builder had set aside when it ended. */
export async function restored(folder: string): Promise<void> {
  const last = lastOf(folder);
  if (existsSync(folder)) await clear(last);
  else await movedIfThere(last, folder);
}

/** Puts a folder in the place of another. If that fails, the other goes back to where it was, now or before the next build. */
async function takePlace(fresh: string, folder: string): Promise<void> {
  const last = lastOf(folder);
  await mkdir(dirname(folder), { recursive: true });
  await movedIfThere(folder, last);
  try {
    await moved(fresh, folder);
  } catch (error) {
    await restored(folder).catch((reason: unknown) =>
      console.error(`gaia: ${last} could not go back yet:`, reason),
    );
    throw error;
  }
  await clear(last);
}

/** Lets `make` fill a new folder in the scratch of `dataDir`, which then takes the place of `folder`. If anything fails, `folder` stays as it is. */
export async function replacing<Made>(
  folder: string,
  dataDir: string,
  make: (fresh: string) => Promise<Made>,
): Promise<Made> {
  const scratch = scratchIn(dataDir);
  const fresh = join(scratch, "new");
  await restored(folder);
  // What is left of another build has to be gone, or its files would come along.
  await rm(scratch, { recursive: true, force: true });
  await mkdir(fresh, { recursive: true });
  try {
    const made = await make(fresh);
    await takePlace(fresh, folder);
    return made;
  } finally {
    await clear(scratch);
  }
}
