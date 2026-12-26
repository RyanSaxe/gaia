// Which finished worlds are shown somewhere. A page reads files of its world for as
// long as it is open, and two running Gaias share the worlds. So the builder puts a
// mark with its process number into every world that a page of its app shows, and
// nobody removes a world with the mark of a running process.

import { readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { isRunning } from "./processes.ts";

const MARK = /^shown\.(\d+)$/;
const markIn = (world: string): string => join(world, `shown.${process.pid}`);

/** The marks in a world, each with its process number. */
async function marksIn(
  world: string,
): Promise<readonly (readonly [name: string, pid: number])[]> {
  return (await readdir(world)).flatMap((name) => {
    const pid = MARK.exec(name)?.[1];
    return pid === undefined ? [] : [[name, Number(pid)] as const];
  });
}

/** The worlds that the pages of this app show. */
export class Shown {
  readonly #worlds = new Set<string>();

  /** A page is about to show a world as well. Marks of ended processes go, or each start of Gaia would leave one more. */
  async add(world: string): Promise<void> {
    this.#worlds.add(world);
    await writeFile(markIn(world), "");
    for (const [name, pid] of await marksIn(world)) {
      if (!isRunning(pid)) await rm(join(world, name), { force: true });
    }
  }

  /** The page shows this world and no other any more. */
  async only(world: string): Promise<void> {
    await this.add(world);
    for (const other of this.#worlds) {
      if (other === world) continue;
      this.#worlds.delete(other);
      await rm(markIn(other), { force: true });
    }
  }
}

/** Whether a page of any running Gaia shows a world. */
export async function isShown(world: string): Promise<boolean> {
  return (await marksIn(world)).some(([, pid]) => isRunning(pid));
}
