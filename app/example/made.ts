// Says what a finished example was made of. It is built once, on one computer, and then
// packaged for every system. So whoever packages it has to know that it belongs to the
// very app beside it: another builder may write files that its page can't read.

import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { isDeepStrictEqual, promisify } from "node:util";
import { gunzip } from "node:zlib";
import { landWith } from "@gaia/land";
import { bundleName, nameOf } from "../builder/names.ts";
import type { BuiltWorld } from "../builder/protocol.ts";
import type { LandRecord } from "../builder/records.ts";
import { recordsIn } from "../builder/shelved.ts";
import { worldsOf } from "../world-service/world-files.ts";
import { type Example, readExample } from "./read.ts";
import { shippedWorld } from "./shipped.ts";
import { wrongWith } from "./start.ts";

const NOTE = "made.json";

export interface MadeOf {
  /** The folder with the example's code. */
  readonly source: string;
  /** The builder's bundle. */
  readonly builder: URL;
}

/** Files are compared by what is read from them, as Git may end their lines in another way on Windows. Where a person begins changes nothing in the world. */
export async function nameMade({ source, builder }: MadeOf): Promise<string> {
  const { start: _, ...own } = await readExample(source);
  return nameOf([await bundleName(builder), own]);
}

/** Notes what the example in a folder was made of, as it was named before the build. */
export const noteMade = (folder: string, of: string): Promise<void> =>
  writeFile(join(folder, NOTE), JSON.stringify({ of }));

async function notedIn(folder: string): Promise<string | undefined> {
  try {
    const note = await readFile(join(folder, NOTE), "utf8");
    return (JSON.parse(note) as { readonly of: string }).of;
  } catch {
    return undefined;
  }
}

/** Whether a whole world lies in a folder that was made of exactly this. */
export async function isMade(folder: string, of: MadeOf): Promise<boolean> {
  const { graph } = await readExample(of.source);
  const world = await shippedWorld(folder, graph.projectId);
  return (
    world !== undefined && (await notedIn(folder)) === (await nameMade(of))
  );
}

/** The land of a world, which lies in its first file. */
async function landIn(folder: string): Promise<LandRecord> {
  const file = await readFile(join(folder, "first.0.bin.gz"));
  const records = recordsIn(new Uint8Array(await promisify(gunzip)(file)));
  return records.find((record) => record.type === "land") as LandRecord;
}

async function checkStart(
  folder: string,
  { graph, start }: Example,
): Promise<void> {
  if (start === undefined) return;
  const { name } = (await shippedWorld(folder, graph.projectId)) as BuiltWorld;
  const { plan, tables, yards } = await landIn(
    join(worldsOf(folder, graph.projectId), name),
  );
  const wrong = wrongWith(landWith(plan, tables), yards, start);
  if (wrong === undefined) return;
  throw new Error(
    `Nobody can begin the example where start.json says. ${wrong} Choose another place.`,
  );
}

/** Throws unless the example in a folder is whole, was made of exactly this, and has a good place to begin. */
export async function checkMade(folder: string, of: MadeOf): Promise<void> {
  const example = await readExample(of.source);
  const isSame =
    (await isMade(folder, of)) &&
    isDeepStrictEqual(
      await readExample(folder).catch(() => undefined),
      example,
    );
  if (!isSame) {
    throw new Error(
      `${folder} has no whole example that belongs to this app. Build it with pnpm example.`,
    );
  }
  await checkStart(folder, example);
}
