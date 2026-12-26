// Names for what a world is made of. A finished world is noted down under them
// (`worlds.ts`) and used again when one with the same names is asked for.

import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

/** A name for plain data. The same data always has the same. */
export const nameOf = (data: unknown): string =>
  createHash("sha256").update(JSON.stringify(data)).digest("hex");

/** How a bundled file names another, whether it imports it or starts it as a thread. */
const FILE_BESIDE = /["'](\.{1,2}\/[\w./-]+\.js)["']/g;

/**
 * A name for the code that builds worlds: the bundle at `entry` and every file
 * that it names, however deep. The bundles hold all that a world is painted by,
 * so whoever changes a package has nothing else to think of. The versions of V8
 * and the processor belong to it, because functions such as `Math.sin` may differ
 * in their last digit.
 */
export async function codeVersion(entry: URL): Promise<string> {
  const files = new Set([entry.href]);
  const hash = createHash("sha256");
  // The loop also reaches the files that are added on the way.
  for (const file of files) {
    const code = await readFile(new URL(file), "utf8");
    hash.update(code);
    for (const [, name] of code.matchAll(FILE_BESIDE)) {
      files.add(new URL(name as string, file).href);
    }
  }
  return nameOf([hash.digest("hex"), process.versions.v8, process.arch]);
}
