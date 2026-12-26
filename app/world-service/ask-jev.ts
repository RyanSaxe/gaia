// Has Jev judge a painted world before it is built: how good and how important
// each piece of code is, and then what stands for it. He is asked only for what
// the project's store doesn't hold, within a limit of cost and time. A world never
// fails for want of an answer: what nobody judged stays unjudged, and the plan's
// stand-in chooses what stands for it.

import {
  type Asked,
  type Judged,
  type Memory,
  type Says,
  saysOf,
} from "@gaia/plan";
import type {
  CodeGraph,
  EngineClient,
  EngineMethods,
  JevStop,
  JevTerms,
  UnderstandProgress,
} from "@gaia/schema";
import { CHOOSING_MS, WAIT_MS, limitOf, termsFor } from "./jev-terms.ts";
import {
  type Judging,
  type Unjudged,
  filesJudged,
  dialogSays,
} from "./judging.ts";
import type { PlannedCode } from "./plan-thread.ts";
import type { Planner } from "./planner.ts";

export interface AskOptions {
  readonly engine: EngineClient;
  readonly root: string;
  readonly planner: (code: PlannedCode) => Planner;
  /** Where the project's land lay before. What it settles is not asked again. */
  readonly memory: Memory | undefined;
  /** Resolves when the engine can be asked, which may have just ended. */
  readonly ready: () => Promise<void>;
  /** Throws once nobody waits for the world any more. */
  readonly check: () => void;
  /** Called with the requests that are answered and an estimate of all there are. */
  readonly progress: (answered: number, total: number) => void;
  /** Called when the project is known, and again when he is done (`dialogSays`). */
  readonly tell: (about: ProjectJev) => void;
}

/** What a person can know and decide about Jev for one project. */
export interface ProjectJev {
  readonly project: string;
  /** The most it may cost in a month, in US dollars. */
  readonly limitUsd: number;
  readonly says: string | null;
}

/** A graph as far as it is judged, with the answers that its world rests on. */
export interface JudgedGraph {
  readonly graph: CodeGraph;
  readonly says: Says;
  /** Whether nothing was left to ask. The same code then never changes its answers, so its world needs no second look. */
  readonly isComplete: boolean;
  readonly judging: Judging;
}

/** So many requests go out together, as many as the engine sends at once. */
const LOT = 64;

/** Asks for what is open in one graph, until all of it is answered or the terms end it. */
class Asking {
  readonly #options: AskOptions;
  readonly #project: string;
  readonly #usd: number;
  readonly #until = Date.now() + WAIT_MS;
  answered = 0;
  /** What the project has cost this month, in US dollars, as far as it is known. */
  spentUsd: number | null = null;
  /** Why something was left open, as far as it was. */
  why: Unjudged | null = null;

  constructor(options: AskOptions, project: string, usd: number) {
    this.#options = options;
    this.#project = project;
    this.#usd = usd;
  }

  /** The terms for one call, which keep something back for what is asked later. */
  #terms(aside = { usd: 0, ms: 0 }): JevTerms {
    return termsFor(this.#usd - aside.usd, this.#until - aside.ms - Date.now());
  }

  /** Sends some requests, or with none only finds out what the project has cost. */
  async #send(
    asked: readonly Asked[],
  ): Promise<EngineMethods["jev.batch"]["result"]> {
    const result = await this.#options.engine.call("jev.batch", {
      requests: asked.map(({ request }) => request),
      keys: asked.map(({ questions }) =>
        Object.fromEntries(
          Object.entries(questions).map(([id, { key }]) => [id, key]),
        ),
      ),
      project: this.#project,
      terms: this.#terms(),
    });
    this.spentUsd = result.spentUsd ?? this.spentUsd;
    return result;
  }

  /** Has the quality and importance of the code judged, and keeps back what `later` will cost. */
  async judge(later: readonly Asked[]): Promise<void> {
    const { engine, root, check, progress } = this.#options;
    await this.#send([]);
    const { mostUsd } = await engine.call("jev.estimate", {
      requests: later.map(({ request }) => request),
    });
    const aside = { usd: Math.min(mostUsd, this.#usd / 2), ms: CHOOSING_MS };
    let slice: UnderstandProgress;
    do {
      check();
      slice = await engine.call("understanding.next", {
        root,
        terms: this.#terms(aside),
      });
      this.answered += slice.sent;
      this.spentUsd = slice.spentUsd ?? this.spentUsd;
      progress(this.answered, this.answered + slice.left + later.length);
      if (slice.failed > 0) this.why = "failed";
      if (slice.stopped) this.why = slice.stopped;
    } while (
      !slice.stopped &&
      slice.left > 0 &&
      (slice.sent > 0 || slice.settled.length > 0)
    );
    if (slice.left > 0) this.why ??= "failed";
  }

  /** Whether nobody can be asked any more. When only the share of the first part is used up, the second still has its own. */
  get isOver(): boolean {
    return this.why === "offline" || this.why === "refused";
  }

  /** Has it chosen what stands for the code, one round after the other. */
  async choose(kept: Says, planner: Planner): Promise<void> {
    const { check, progress } = this.#options;
    const failed = new Set<string>();
    const says = { ...kept };
    for (;;) {
      check();
      const asked = await planner.nextRound(says, failed);
      if (asked.length === 0) return;
      const { fresh, stopped } = await this.#round(asked);
      progress(this.answered, this.answered);
      if (stopped !== null) {
        this.why = stopped;
        return;
      }
      Object.assign(says, fresh);
      const keys = asked.flatMap(({ questions }) =>
        Object.values(questions).map(({ key }) => key),
      );
      for (const key of keys) if (!(key in fresh)) failed.add(key);
      if (failed.size > 0) this.why ??= "failed";
    }
  }

  /** Sends one round, lot by lot, and keeps the answers of each lot at once, so an app that quits loses only one. */
  async #round(
    asked: readonly Asked[],
  ): Promise<{ readonly fresh: Says; readonly stopped: JevStop | null }> {
    const { engine, check } = this.#options;
    const fresh: Record<string, Says[string]> = {};
    for (let at = 0; at < asked.length; at += LOT) {
      check();
      const lot = asked.slice(at, at + LOT);
      const { responses, stopped = null } = await this.#send(lot);
      const answers = lot.map((one, k): Says => {
        const response = responses[k];
        return response === undefined || "error" in response
          ? {}
          : saysOf(one, response);
      });
      this.answered += responses.filter((one) => !("error" in one)).length;
      const says: Says = Object.assign({}, ...answers);
      const writes = Object.entries(says).map(([key, value]) => ({
        table: "choices" as const,
        key,
        value,
      }));
      if (writes.length > 0) {
        await engine.call("store.put", { project: this.#project, writes });
      }
      Object.assign(fresh, says);
      if (stopped !== null) return { fresh, stopped };
    }
    return { fresh, stopped: null };
  }
}

export const readGraph = (
  engine: EngineClient,
  root: string,
): Promise<CodeGraph> => engine.call("project.graph", { root, judged: true });

async function keptSays(engine: EngineClient, project: string): Promise<Says> {
  const { records } = await engine.call("store.read", {
    project,
    table: "choices",
  });
  return records as Says;
}

/** Runs `work` with a planner for one graph. */
async function planned<Result>(
  { planner, memory }: AskOptions,
  graph: CodeGraph,
  work: (plans: Planner) => Promise<Result>,
): Promise<Result> {
  const plans = planner({ graph, ...(memory && { memory }) });
  try {
    return await work(plans);
  } finally {
    plans.close();
  }
}

/** A graph as its world is laid out with the answers there are. */
interface Laid extends Judged {
  readonly graph: CodeGraph;
}

/** Asks for all that is open. The answers are then in the store. */
async function askAll(
  asking: Asking,
  { graph, open }: Laid,
  options: AskOptions,
): Promise<void> {
  const { engine, root } = options;
  await asking.judge(open);
  if (asking.isOver || (asking.answered === 0 && open.length === 0)) return;
  // The judgments decide what is offered, so the choices are asked about the graph that holds them.
  const judged = asking.answered === 0 ? graph : await readGraph(engine, root);
  const kept = await keptSays(engine, graph.projectId);
  await planned(options, judged, (plans) => asking.choose(kept, plans));
}

/** Tells what became of judging a project, and returns it. */
async function told(
  { engine, tell }: Pick<AskOptions, "engine" | "tell">,
  graph: CodeGraph,
  found: Pick<Judging, "isGuessed" | "why" | "spentUsd">,
): Promise<Judging> {
  const project = graph.projectId;
  const limitUsd = await limitOf(engine, project);
  tell({ project, limitUsd, says: dialogSays(found) });
  return { ...filesJudged(graph), ...found };
}

/** Tells what became of a project of which everything was judged at an earlier opening, without asking for it again. */
export async function tellJudged(
  options: Pick<AskOptions, "engine" | "tell">,
  graph: CodeGraph,
): Promise<void> {
  const { spentUsd = null } = await options.engine.call("jev.batch", {
    requests: [],
    keys: [],
    project: graph.projectId,
    terms: termsFor(0, 0),
  });
  await told(options, graph, { isGuessed: false, why: null, spentUsd });
}

/** Has `first`, the graph of the project as it is judged so far, judged to its end. */
export async function judgedByJev(
  options: AskOptions,
  first: CodeGraph,
): Promise<JudgedGraph> {
  const { engine, root, ready, check, tell } = options;
  const project = first.projectId;
  const usd = await limitOf(engine, project);
  tell({ project, limitUsd: usd, says: null });
  const layout = async (graph: CodeGraph): Promise<Laid> => {
    const says = await keptSays(engine, project);
    const so = await planned(options, graph, (plans) =>
      plans.judgedSoFar(says),
    );
    return { graph, ...so };
  };
  const ended = async (
    { graph, used, open }: Laid,
    why: Unjudged | null,
    spentUsd: number | null,
  ): Promise<JudgedGraph> => {
    const isGuessed = open.length > 0;
    const judging = await told(options, graph, { isGuessed, why, spentUsd });
    const isWhole = why === null || judging.files === judging.of;
    return { graph, says: used, isComplete: isWhole && !isGuessed, judging };
  };
  const before = await layout(first);
  const { key, live } = await engine.call("jev.status", {});
  if (!key || !live) return ended(before, "key", null);
  const asking = new Asking(options, project, usd);
  try {
    await askAll(asking, before, options);
  } catch (error) {
    // Nobody waits any more, or else the world is built with what was answered until now.
    check();
    asking.why = "failed";
    console.error(`gaia: judging ${root} stopped: ${(error as Error).message}`);
    await ready();
  }
  const after =
    asking.answered === 0
      ? before
      : await layout(await readGraph(engine, root));
  const judged = await ended(after, asking.why, asking.spentUsd);
  const { files, of, why } = judged.judging;
  const until = why === null ? "" : `, until: ${why}`;
  console.log(
    `gaia: ${first.name}: ${files} of ${of} files are judged${until}`,
  );
  return judged;
}
