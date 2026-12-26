// Builds a world's files from the code graph. The same graph gives the same files,
// however many threads share the work.

import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { gzip } from "node:zlib";
import type { Plan } from "@gaia/plan";
import { type StoredBody, bodiesOf, skyFrom, writeSky } from "@gaia/sky";
import { trim } from "./keep.ts";
import { PIECES, WORLDS, needRoom, threadsFor } from "./limits.ts";
import { nameOf } from "./names.ts";
import { type Job, type PoolOptions, effortOf, job, runJobs } from "./pool.ts";
import type { BuiltWorld, WorldOrder } from "./protocol.ts";
import { replacing, restored } from "./scratch.ts";
import { Shelf } from "./shelf.ts";
import type { CloudOrder } from "./work/cloud.ts";
import type { Overview } from "./work/overview.ts";
import type { PlanOrder, SurveyOrder, Surveyed } from "./work/survey.ts";
import type { ThreadData } from "./thread.ts";
import { type WorldJobs, worldJobs } from "./world.ts";
import { CELL } from "./records.ts";
import {
  finishedIn,
  freeBytes,
  keepWithin,
  noteFinished,
  reopen,
} from "./worlds.ts";

type Offered = Pick<PoolOptions, "module" | "threads" | "signal">;
interface Threads extends Offered {
  readonly data: ThreadData;
}

export interface BuildOptions extends Offered {
  /** The folder that takes the world, in place of the last one, when all of it is there. */
  readonly folder: string;
  /** Gaia's app data, with the worlds of all projects. The new one is made there until then. */
  readonly dataDir: string;
  /** Names the code that builds (`codeVersion`). A world that other code has built is not used again. */
  readonly version: string;
  readonly progress: (done: number, total: number) => void;
  /** Takes the look of the whole land, long before the world is built. */
  readonly laid: (land: Overview) => void;
}
type Telling = Pick<BuildOptions, "progress" | "laid">;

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
        effort: 3,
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

/** When each cell of the land is done. A cell in which nothing has to be made is done from the start. */
function builtBy(
  { jobs, cells }: Pick<WorldJobs, "jobs" | "cells">,
  size: number,
  total: number,
): Overview["built"] {
  const after = new Map<Job, number>();
  let sum = 0;
  for (const own of jobs) {
    sum += effortOf([own]);
    after.set(own, sum);
  }
  const most = Math.ceil(size / 2 / CELL);
  const n = 2 * most;
  const share = new Uint8Array(n * n);
  for (const { i, j, job: last } of cells) {
    const [a, b] = [i + most, j + most];
    if (a < 0 || b < 0 || a >= n || b >= n) continue;
    share[b * n + a] = Math.round((255 * (after.get(last) ?? 0)) / total);
  }
  return { min: (0.5 - most) * CELL, step: CELL, n, share };
}

/** All that the files of a world follow from. */
interface Planned {
  readonly sky: number;
  readonly plan: Plan;
}

async function buildInto(
  folder: string,
  { sky: seed, plan }: Planned,
  { progress, laid, ...offered }: Threads & Telling,
): Promise<BuiltWorld> {
  const sky = skyJobs(seed);
  const land = await answered<Surveyed>({ type: "survey", plan }, offered);
  const { size } = plan;
  const pool = { ...offered, threads: threadsFor(offered.threads, size) };
  const shelf = new Shelf(folder);
  const world = worldJobs(land, shelf);
  const first = effortOf(world.jobs);
  const total = first + effortOf(sky.jobs);
  laid({ ...land.view, built: builtBy(world, size, total) });
  progress(0, total);
  let files: readonly string[];
  try {
    await runJobs(world.jobs, {
      ...pool,
      data: { ...pool.data, world: { plan: land.plan, held: land.held } },
      progress: (done) => progress(done, total),
    });
    await world.finish();
    files = await shelf.done();
  } finally {
    // A folder that somebody still writes to can't be removed.
    await shelf.rest();
  }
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
  { folder, dataDir, version, progress, laid, ...offered }: BuildOptions,
): Promise<BuiltWorld> {
  await restored(folder);
  const last = await finishedIn(folder);
  const order = nameOf([version, ordered]);
  if (last?.order === order) return reopen(folder, last, order);
  const { sky, graph } = ordered;
  const pieces = join(dataDir, "pieces");
  const poolFor = (takesNew: boolean): Threads => ({
    ...offered,
    data: { keep: { folder: pieces, version, takesNew } },
  });
  const planned: Planned = {
    sky,
    plan: await answered<Plan>({ type: "plan", graph }, poolFor(false)),
  };
  // Much of a graph, such as its commit, changes nothing in the world.
  const plan = nameOf([version, planned]);
  if (last?.plan === plan) return reopen(folder, last, order);
  /** Other worlds go before the pieces, which this one may be made of. */
  const letGo = async (bytes: number): Promise<void> => {
    if (!(await freeBytes(dataDir, folder, bytes))) await trim(pieces, 0);
  };
  const built = await replacing(folder, dataDir, async (fresh) => {
    const left = await needRoom(fresh, planned.plan.size, letGo);
    const pool = poolFor(left > PIECES);
    const world = await buildInto(fresh, planned, { ...pool, progress, laid });
    offered.signal.throwIfAborted();
    await noteFinished(fresh, { order, plan }, world);
    return world;
  });
  try {
    await keepWithin(dataDir, folder, WORLDS);
    await trim(pieces, PIECES);
  } catch (error) {
    // The new world is in its place, so nothing that goes wrong with others may fail it.
    console.error("gaia: could not let go of older worlds or pieces:", error);
  }
  return built;
}
