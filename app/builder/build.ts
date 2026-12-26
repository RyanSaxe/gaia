// Builds a world's files from the code graph. The same graph gives the same files,
// however many threads share the work.

import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { gzip } from "node:zlib";
import type { CodeGraph } from "@gaia/schema";
import { type StoredBody, bodiesOf, skyFrom, writeSky } from "@gaia/sky";
import { needRoom, threadsFor } from "./limits.ts";
import { type Job, type PoolOptions, job, runJobs } from "./pool.ts";
import type { BuiltWorld, WorldOrder } from "./protocol.ts";
import { replacing } from "./scratch.ts";
import { Shelf } from "./shelf.ts";
import type { CloudOrder } from "./work/cloud.ts";
import type { SurveyOrder, Surveyed } from "./work/survey.ts";
import { type WorldData, worldJobs } from "./world.ts";

type Threads = Pick<PoolOptions, "module" | "threads" | "signal">;

export interface BuildOptions extends Threads {
  /** The folder that takes the world, in place of the last one, when all of it is there. */
  readonly folder: string;
  /** Where it is made until then. It has to be on the same disk. */
  readonly scratch: string;
  readonly progress: (done: number, total: number) => void;
}

const SKY_FILE = "sky.bin.gz";

const zipped = promisify(gzip);

/** The jobs that paint a sky, and the bodies they gave. */
function skyJobs(sky: number): {
  readonly jobs: readonly Job[];
  readonly bodies: readonly StoredBody[];
} {
  const bodies: StoredBody[] = [];
  // The largest come first, so no thread is left alone with one at the end.
  const jobs = bodiesOf(sky)
    .toSorted((a, b) => b.wide - a.wide)
    .map((body) =>
      job<StoredBody>({
        order: (): CloudOrder => ({ type: "cloud", sky, body: body.key }),
        take: (stored) => void bodies.push(stored),
      }),
    );
  return { jobs, bodies };
}

/** Plans the land and looks at the whole of it once, for all threads. */
async function surveyed(graph: CodeGraph, pool: Threads): Promise<Surveyed> {
  let found: Surveyed | undefined;
  const look = job<Surveyed>({
    order: (): SurveyOrder => ({ type: "survey", graph }),
    take: (own) => void (found = own),
  });
  await runJobs([look], { ...pool, progress: () => {} });
  return found as unknown as Surveyed;
}

const dataOf = ({ plan, held }: Surveyed): WorldData => ({ plan, held });

async function buildInto(
  folder: string,
  { sky: seed, graph }: WorldOrder,
  { progress, ...offered }: Omit<BuildOptions, "folder" | "scratch">,
): Promise<BuiltWorld> {
  const sky = skyJobs(seed);
  const land = await surveyed(graph, offered);
  const { size } = land.plan;
  await needRoom(folder, size);
  const pool = { ...offered, threads: threadsFor(offered.threads, size) };
  const shelf = new Shelf(folder);
  const world = worldJobs(land, shelf);
  const first = world.jobs.length;
  const total = first + sky.jobs.length;
  progress(0, total);
  await runJobs(world.jobs, {
    ...pool,
    data: dataOf(land),
    progress: (done) => progress(done, total),
  });
  await world.finish();
  const files = await shelf.done();
  // The sky has threads of its own. What painting it leaves behind in a thread would come on top of all the land needs.
  await runJobs(sky.jobs, {
    ...pool,
    progress: (done) => progress(first + done, total),
  });
  const file = await zipped(writeSky(skyFrom(seed, sky.bodies)));
  await writeFile(join(folder, SKY_FILE), file);
  return { sky: SKY_FILE, land: files };
}

/** Builds a world beside the last one, which it then replaces. A build that fails or is stopped changes nothing. */
export const buildWorld = (
  order: WorldOrder,
  { folder, scratch, ...options }: BuildOptions,
): Promise<BuiltWorld> =>
  replacing(folder, scratch, async (fresh) => {
    const world = await buildInto(fresh, order, options);
    options.signal.throwIfAborted();
    return world;
  });
