// Speed for a world that somebody waits for. A busy Mac shares its fast cores out by
// what each thread asks for, and leaves next to nothing to one that asks for nothing.
// Node has no call for that, so a thread loads a small library of ours which asks
// (`haste/src/lib.rs`). Worlds that are built during a walk never ask.

import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { availableParallelism } from "node:os";
import { promisify } from "node:util";

/** So many of the fast cores stay free for the page and what draws it. */
const FREE = 3;

/** How a build asks for speed. */
export interface Haste {
  readonly library: string;
  readonly threads: number;
}

/** How many threads ask at once. On a small computer with few fast cores a first world would otherwise come from a single one, so at least half of all cores work. The page goes first there too, since the threads take the lowest place among all that ask. */
export const threadsFor = (fast: number, all: number): number =>
  Math.max(fast - FREE, Math.ceil(all / 2));

/** How many fast cores a Mac has. All are alike in those that don't know the question. */
async function fastCores(all: number): Promise<number> {
  try {
    const question = ["-n", "hw.perflevel0.logicalcpu"];
    const { stdout } = await promisify(execFile)("/usr/sbin/sysctl", question);
    return Number.parseInt(stdout, 10) || all;
  } catch {
    return all;
  }
}

/** Main names the library on a Mac. Without it worlds are built as on any other system. */
export async function hasteBy(
  library: string | undefined,
): Promise<Haste | undefined> {
  if (library === undefined) return undefined;
  if (!existsSync(library)) {
    console.error(`gaia: ${library} is missing, so worlds may come slowly`);
    return undefined;
  }
  const all = availableParallelism();
  return { library, threads: threadsFor(await fastCores(all), all) };
}

/** Has the thread that calls it ask for speed from now on. */
export function hurry(library: string): void {
  try {
    process.dlopen({ exports: {} }, library);
  } catch (error) {
    // Its pieces are the same without it and only come later.
    console.error("gaia: a thread could not ask for speed:", error);
  }
}
