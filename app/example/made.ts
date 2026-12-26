// Says what a finished example was made of. It is built once, on one computer, and then
// packaged for every system. So whoever packages it has to know that it belongs to the
// very app beside it: another builder may write files that its page can't read.

import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { bundleName, nameOf } from "../builder/names.ts";
import { readExample } from "./read.ts";
import { shippedWorld } from "./shipped.ts";

const NOTE = "made.json";

export interface MadeOf {
  /** The folder with the example's code. */
  readonly source: string;
  /** The builder's bundle. */
  readonly builder: URL;
}

/** Files are compared by what is read from them, as Git may end their lines in another way on Windows. */
export const nameMade = async ({ source, builder }: MadeOf): Promise<string> =>
  nameOf([await bundleName(builder), await readExample(source)]);

/** Notes what the example in a folder was made of, as it was named before the build. */
export const noteMade = (folder: string, of: string): Promise<void> =>
  writeFile(join(folder, NOTE), JSON.stringify({ of }));

/** Throws unless a whole world lies in `folder` that was made of exactly this. */
export async function checkMade(folder: string, of: MadeOf): Promise<void> {
  const again = `Build it with pnpm example.`;
  const { graph } = await readExample(folder).catch(() => {
    throw new Error(`There is no example in ${folder}. ${again}`);
  });
  if ((await shippedWorld(folder, graph.projectId)) === undefined) {
    throw new Error(`The example in ${folder} has no whole world. ${again}`);
  }
  const note = JSON.parse(await readFile(join(folder, NOTE), "utf8")) as {
    readonly of: string;
  };
  const names = [of, { ...of, source: folder }].map(nameMade);
  if ((await Promise.all(names)).some((name) => name !== note.of)) {
    throw new Error(
      `The example in ${folder} was made by another builder or of other code. ${again}`,
    );
  }
}
