// Builds a world's files from its plan. The same plan gives the same files,
// however many threads share the work.

import { mkdir, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { gzip } from "node:zlib";
import { type StoredBody, bodiesOf, skyFrom, writeSky } from "@gaia/sky";
import { type PoolOptions, runJobs } from "./pool.ts";
import type { BuiltWorld, WorldPlan } from "./protocol.ts";
import type { CloudJob } from "./thread.ts";

export interface BuildOptions extends Omit<PoolOptions, "progress"> {
  /** The folder that takes the files. It is made when it is missing. */
  readonly folder: string;
  readonly progress: (done: number, total: number) => void;
}

const SKY_FILE = "sky.bin.gz";

const zipped = promisify(gzip);

/** Writes a file whole or not at all, so a build that ends early never leaves half a file under its name. */
async function writeWhole(path: string, bytes: Uint8Array): Promise<void> {
  const part = `${path}.part`;
  await writeFile(part, bytes);
  await rename(part, path);
}

export async function buildWorld(
  plan: WorldPlan,
  { folder, progress, ...pool }: BuildOptions,
): Promise<BuiltWorld> {
  // The largest bodies come first, so no thread is left alone with one at the end.
  const jobs = bodiesOf(plan.sky)
    .toSorted((a, b) => b.wide - a.wide)
    .map((body): CloudJob => ({ sky: plan.sky, body: body.key }));
  progress(0, jobs.length);
  const bodies = await runJobs<StoredBody>(jobs, {
    ...pool,
    progress: (done) => progress(done, jobs.length),
  });
  await mkdir(folder, { recursive: true });
  const file = await zipped(writeSky(skyFrom(plan.sky, bodies)));
  pool.signal.throwIfAborted();
  await writeWhole(join(folder, SKY_FILE), file);
  return { sky: SKY_FILE };
}
