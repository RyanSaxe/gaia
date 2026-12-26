// Builds a world's files from the code graph. The same graph gives the same files,
// however many threads share the work.

import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { gzip } from "node:zlib";
import type { Plan } from "@gaia/plan";
import { type StoredBody, bodiesOf, skyFrom, writeSky } from "@gaia/sky";
import { WORLDS, needRoom, threadsFor } from "./limits.ts";
import { nameOf } from "./names.ts";
import { type Job, type PoolOptions, job, runJobs } from "./pool.ts";
import type { BuiltWorld, WorldOrder } from "./protocol.ts";
import { replacing, restored } from "./scratch.ts";
import { Shelf } from "./shelf.ts";
import type { CloudOrder } from "./work/cloud.ts";
import type { PlanOrder, SurveyOrder, Surveyed } from "./work/survey.ts";
import { type WorldData, worldJobs } from "./world.ts";
import {
  finishedIn,
  freeBytes,
  keepWithin,
  noteFinished,
  reopen,
} from "./worlds.ts";

type Threads = Pick<PoolOptions, "module" | "threads" | "signal">;

export interface BuildOptions extends Threads {
  /** The folder that takes the world, in place of the last one, when all of it is there. */
  readonly folder: string;
  /** Gaia's app data, with the worlds of all projects. The new one is made there until then. */
  readonly dataDir: string;
  /** Names the code that builds (`codeVersion`). A world that other code has built is not used again. */
  readonly version: string;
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

/** What a thread answers to a single order. */
async function answered<Result>(
  order: PlanOrder | SurveyOrder,
  pool: Threads,
): Promise<Result> {
  let result: Result | undefined;
  const only = job<Result>({
    order: () => order,
    take: (own) => void (result = own),
  });
  await runJobs([only], { ...pool, progress: () => {} });
  return result as Result;
}

const dataOf = ({ plan, held }: Surveyed): WorldData => ({ plan, held });

/** All that the files of a world follow from. */
interface Planned {
  readonly sky: number;
  readonly plan: Plan;
}

async function buildInto(
  folder: string,
  { sky: seed, plan }: Planned,
  { progress, ...offered }: Threads & Pick<BuildOptions, "progress">,
): Promise<BuiltWorld> {
  const sky = skyJobs(seed);
  const land = await answered<Surveyed>({ type: "survey", plan }, offered);
  const { size } = plan;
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

/** Gives the world that was ordered. If the last one is the same, it is used again. Else a new one is built beside it, which then takes its place. A build that fails or is stopped leaves the last one as it was. */
export async function buildWorld(
  ordered: WorldOrder,
  { folder, dataDir, version, progress, ...pool }: BuildOptions,
): Promise<BuiltWorld> {
  await restored(folder);
  const last = await finishedIn(folder);
  const order = nameOf([version, ordered]);
  if (last?.order === order) return reopen(folder, last, order);
  const { sky, graph } = ordered;
  const planned: Planned = {
    sky,
    plan: await answered<Plan>({ type: "plan", graph }, pool),
  };
  // Much of a graph changes nothing in the world, and some of it changes by the day, such as how many commits are recent.
  const plan = nameOf([version, planned]);
  if (last?.plan === plan) return reopen(folder, last, order);
  const built = await replacing(folder, dataDir, async (fresh) => {
    await needRoom(fresh, planned.plan.size, (bytes) =>
      freeBytes(dataDir, folder, bytes),
    );
    const world = await buildInto(fresh, planned, { ...pool, progress });
    pool.signal.throwIfAborted();
    await noteFinished(fresh, { order, plan }, world);
    return world;
  });
  // The new world is in its place, so nothing that goes wrong with others may fail it.
  await keepWithin(dataDir, folder, WORLDS).catch((error: unknown) =>
    console.error("gaia: could not let go of older worlds:", error),
  );
  return built;
}
