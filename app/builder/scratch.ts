// Where the builder makes a world until it is whole: a folder of this process in
// Gaia's app data, on the same disk as the worlds.

import { mkdir, readdir, rename, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { codeOf, isRunning } from "./processes.ts";

const NAME = /^building-(\d+)$/;

const scratchIn = (dataDir: string): string =>
  join(dataDir, `building-${process.pid}`);

/** On Windows a file can't go or move while somebody, such as a virus scanner, has it open. So it is tried so often, and after so many milliseconds. */
const TRIES = 20;
const PAUSE = 100;
const PATIENTLY = {
  recursive: true,
  force: true,
  maxRetries: TRIES,
  retryDelay: PAUSE,
} as const;

/** Removes a folder that nobody needs. Whatever holds it, a build does not fail for it. */
export async function clear(folder: string): Promise<void> {
  try {
    await rm(folder, PATIENTLY);
  } catch (error) {
    console.error(`gaia: could not remove ${folder}:`, error);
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

/** Lets `make` fill a new folder in the scratch of `dataDir`, and puts it at `folder` when that is done, unless somebody else was faster (`isThere`). If anything fails, nothing is there. */
export async function whole<Made>(
  folder: string,
  dataDir: string,
  make: (fresh: string) => Promise<Made>,
  isThere: () => Promise<boolean>,
): Promise<Made> {
  const scratch = scratchIn(dataDir);
  const fresh = join(scratch, "new");
  // What is left of another build has to be gone, or its files would come along.
  await rm(scratch, PATIENTLY);
  await mkdir(fresh, { recursive: true });
  try {
    const made = await make(fresh);
    if (!(await isThere())) {
      await mkdir(dirname(folder), { recursive: true });
      await rm(folder, PATIENTLY);
      await moved(fresh, folder);
    }
    return made;
  } finally {
    await clear(scratch);
  }
}
