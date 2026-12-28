// Builds a world's files from the code graph. The same graph gives the same files,
// however many threads share the work.

import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { gzip } from "node:zlib";
import type { Composed, Memory, Plan } from "@gaia/plan";
import { type Settled, settledOf } from "@gaia/land";
import { type StoredBody, bodiesOf, skyFrom, writeSky } from "@gaia/sky";
import { piecesOf } from "./close.ts";
import { Crowd } from "./crowd.ts";
import { groundFile, rememberGround } from "./ground.ts";
import {
  type KeepOptions,
  freePieces,
  handOver,
  isKept,
  trim,
} from "./keep.ts";
import { WORLDS, needRoom, roomForPieces } from "./limits.ts";
import { nameOf } from "./names.ts";
import { type Job, type PoolOptions, effortOf, job, runJobs } from "./pool.ts";
import { rememberLand } from "../world-service/land-memory.ts";
import type { BuiltWorld, Finding, WorldOrder } from "./protocol.ts";
import { whole } from "./scratch.ts";
import { Shelf } from "./shelf.ts";
import { type CloudOrder, cloudFrom } from "./work/cloud.ts";
import type { Overview } from "./work/overview.ts";
import type { PlanOrder, SurveyOrder, Surveyed } from "./work/survey.ts";
import type { ThreadData } from "./thread.ts";
import { keptWater, waterAfter } from "./water.ts";
import type { Watched } from "./watched.ts";
import { type WorldJobs, worldJobs } from "./world.ts";
import { CELL } from "./records.ts";
import {
  type Ordered,
  finishedFor,
  finishedIn,
  forget,
  freeBytes,
  keepWithin,
  lastFinished,
  lastOpened,
  noteFinished,
  reopen,
} from "./worlds.ts";

type Offered = Pick<PoolOptions, "module" | "threads" | "signal">;
interface Threads extends Offered {
  readonly data: ThreadData;
}

export interface BuildOptions extends Offered {
  /** The folder of the project's worlds. */
  readonly worlds: string;
  /** The name of a world that must not be used again, because the page found it broken. */
  readonly broken?: string;
  /** Gaia's app data, with the worlds of all projects. The new one is made there until then. */
  readonly dataDir: string;
  /** The library by which the threads ask for speed (`haste.ts`), if they do. */
  readonly haste?: string;
  /** Names the code that builds (`codeVersion`). A world that other code has built is not used again. */
  readonly version: string;
  readonly progress: (done: number, total: number) => void;
  /** Takes the look of the whole land, long before the world is built. */
  readonly laid: (land: Overview) => void;
  /** The things that the page wants as soon as they are finished. */
  readonly watched: Watched;
}
type Telling = Pick<BuildOptions, "progress" | "laid" | "watched">;

const SKY_FILE = "sky.bin.gz";
/** The folder of the kept pieces. */
const piecesIn = (dataDir: string): string => join(dataDir, "pieces");
/** Milliseconds after which the threads may have made more pieces than there is room for. */
const TRIM_EVERY = 20_000;

const trimPieces = async (dataDir: string): Promise<void> =>
  trim(piecesIn(dataDir), await roomForPieces(dataDir));

/** Holds the pieces within their room while more of them are made. */
async function trimming<Made>(
  dataDir: string,
  make: () => Promise<Made>,
): Promise<Made> {
  const timer = setInterval(() => {
    trimPieces(dataDir).catch((error: unknown) =>
      console.error("gaia: could not let go of older pieces:", error),
    );
  }, TRIM_EVERY);
  try {
    return await make();
  } finally {
    clearInterval(timer);
  }
}

const zipped = promisify(gzip);

/** About how long a cloud takes against other pieces. One that was painted before is only read. */
const CLOUD = 3;

/** The jobs that paint a sky, and the bodies they gave. */
function skyJobs(
  sky: number,
  keep: KeepOptions,
): {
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
        effort: isKept(keep, cloudFrom(sky, body.key)) ? 0 : CLOUD,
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
  /** The palette that the waters keep. */
  readonly water?: string;
}

/** The files of a world, and what the next land of the project keeps of this one. */
interface Filled {
  readonly files: Omit<BuiltWorld, "name">;
  /** The palette of its waters, if it has any. */
  readonly water: string | undefined;
  readonly ground: Settled;
}

async function buildInto(
  folder: string,
  { sky: seed, plan, water: had }: Planned,
  ground: string | undefined,
  { progress, laid, watched, ...offered }: Threads & Telling,
): Promise<Filled> {
  const sky = skyJobs(seed, offered.data.keep);
  const land = await answered<Surveyed>(
    { type: "survey", plan, ...(ground !== undefined && { ground }) },
    offered,
  );
  const { size } = plan;
  const crowd = (): Crowd => new Crowd({ offered: offered.threads });
  const shelf = new Shelf(folder);
  const world = worldJobs(land, shelf, watched, had);
  const first = effortOf(world.jobs);
  const total = first + effortOf(sky.jobs);
  const data = { ...offered.data, world: { plan: land.plan, held: land.held } };
  const yards = new Set(land.yards.map(({ id }) => id));
  watched.begin(land.stood, yards, (stood) => {
    const once = { ...offered, data, threads: 1, progress: (): void => {} };
    runJobs(world.again(stood), once).catch((error: unknown) => {
      if (offered.signal.aborted) return;
      // The world comes all the same, only this picture lacks a thing.
      console.error("gaia: could not show a thing before its world:", error);
    });
  });
  laid({ ...land.view, built: builtBy(world, size, total) });
  progress(0, total);
  let files: readonly string[];
  let water: string | undefined;
  try {
    await runJobs(world.jobs, {
      ...offered,
      data,
      crowd: crowd(),
      progress: (done) => progress(done, total),
    });
    water = await world.finish();
    files = await shelf.done();
  } finally {
    // A folder that somebody still writes to can't be removed.
    await shelf.rest();
  }
  // The sky has threads of its own. What painting it leaves behind in a thread would come on top of all the land needs.
  await runJobs(sky.jobs, {
    ...offered,
    crowd: crowd(),
    progress: (done) => progress(first + done, total),
  });
  const file = await zipped(writeSky(skyFrom(seed, sky.bodies)));
  await writeFile(join(folder, SKY_FILE), file);
  return {
    files: { sky: SKY_FILE, land: files },
    water,
    ground: settledOf(plan, land.held),
  };
}

type AheadOptions = Offered & Pick<BuildOptions, "dataDir" | "version">;

/** Paints the clouds of a sky before its world is ordered. The build then takes them from the kept pieces. */
export async function paintAhead(
  sky: number,
  { dataDir, version, ...offered }: AheadOptions,
): Promise<void> {
  const data: ThreadData = { keep: { folder: piecesIn(dataDir), version } };
  const { jobs } = skyJobs(sky, data.keep);
  const open = jobs.filter((own) => effortOf([own]) > 0);
  if (open.length === 0) return;
  await trimming(dataDir, () =>
    runJobs(open, {
      ...offered,
      data,
      crowd: new Crowd({ offered: offered.threads }),
      progress: () => {},
    }),
  );
}

const codeName = (
  version: string,
  { sky, graph }: Pick<WorldOrder, "sky" | "graph">,
): string => nameOf([version, "code", sky, graph]);

/** Gives the world of some code without planning anything, if it is there and all answers were complete when it was built. */
export async function findWorld(
  finding: Finding,
  version: string,
): Promise<BuiltWorld | undefined> {
  const { worlds } = finding;
  const code = codeName(version, finding);
  const last = await finishedFor(worlds, "code", code);
  return last && reopen(join(worlds, last.world.name), last, last);
}

/** Gives the world in `worlds` that was opened last, if this version built it. `except` names a broken one. */
export async function lastWorld(
  worlds: string,
  version: string,
  except?: string,
): Promise<BuiltWorld | undefined> {
  const last = await lastFinished(worlds, version, except);
  return last && reopen(join(worlds, last.world.name), last, last);
}

/** Gives the world that was ordered. If it is there already, it is used again. Else it is built beside the last one. */
export async function buildWorld(
  ordered: WorldOrder,
  {
    worlds,
    dataDir,
    version,
    haste,
    broken,
    progress,
    laid,
    watched,
    ...offered
  }: BuildOptions,
): Promise<BuiltWorld> {
  if (broken !== undefined) await forget(join(worlds, broken));
  // The memory follows from the last world, and what is ordered with it gives that world again.
  const { memory, isComplete, ...what } = ordered;
  const { sky, graph, says, brief } = what;
  const names: Ordered = {
    version,
    order: nameOf([version, what]),
    ...(isComplete && { code: codeName(version, what) }),
  };
  const last = await finishedFor(worlds, "order", names.order);
  if (last !== undefined) {
    return reopen(join(worlds, last.world.name), last, names);
  }
  const pieces = piecesIn(dataDir);
  // Most of a broken world is right, and each of its records is checked before it is taken over.
  const lending =
    broken === undefined ? await lastOpened(worlds) : join(worlds, broken);
  const pool: Threads = {
    ...offered,
    data: {
      keep: { folder: pieces, version, last: lending },
      haste,
    },
  };
  const next = await answered<Composed>(
    { type: "plan", graph, says, memory, brief },
    pool,
  );
  const plain: Planned = { sky, plan: next.plan };
  const first = nameOf([version, plain]);
  const planned = { ...plain, ...keptWater(memory?.water, first) };
  const name = nameOf([version, planned]);
  const folder = join(worlds, name);
  // Much of a graph, such as its commit, changes nothing in the world.
  const same = await finishedIn(folder);
  if (same !== undefined) {
    await remember(worlds, { ...next.memory, ...waterAfter(memory?.water) });
    return reopen(folder, same, names);
  }
  /** A piece only saves time, so all of them go before any world. */
  const letGo = async (bytes: number): Promise<void> => {
    const gone = await freePieces(pieces, bytes);
    if (gone < bytes) await freeBytes(dataDir, worlds, bytes - gone);
  };
  // Only a land that follows from the last one keeps its ground.
  const ground = memory && groundFile(worlds);
  let filled: Partial<Filled> = {};
  const make = async (fresh: string): Promise<BuiltWorld> => {
    await needRoom(fresh, planned.plan.size, letGo);
    const { files, ...left } = await trimming(dataDir, () =>
      buildInto(fresh, planned, ground, { ...pool, progress, laid, watched }),
    );
    offered.signal.throwIfAborted();
    filled = left;
    const world = { name, ...files };
    await noteFinished(fresh, names, world);
    return world;
  };
  const isThere = async (): Promise<boolean> =>
    (await finishedIn(folder)) !== undefined;
  const world = await whole(folder, dataDir, make, isThere);
  const water = waterAfter(memory?.water, filled.water, first);
  await remember(worlds, { ...next.memory, ...water }, filled.ground);
  return world;
}

/** Notes where the land lies now and how its ground was measured, for the next land of the project. */
async function remember(
  worlds: string,
  memory: Memory,
  ground?: Settled,
): Promise<void> {
  try {
    await rememberLand(worlds, memory);
    if (ground !== undefined) await rememberGround(worlds, ground);
  } catch (error) {
    // The world stands. Only the next one may lie elsewhere.
    console.error("gaia: could not keep where the land lies:", error);
  }
}

/** Removes worlds and pieces that nobody needs any more, now that this world is there. What lies in it as well doesn't have to lie beside the pieces. */
export async function tidy(dataDir: string, world: string): Promise<void> {
  try {
    await keepWithin(dataDir, world, WORLDS);
    await handOver(piecesIn(dataDir), piecesOf(world));
    await trimPieces(dataDir);
  } catch (error) {
    // The world is in its place, so nothing that goes wrong with others may fail it.
    console.error("gaia: could not let go of older worlds or pieces:", error);
  }
}
