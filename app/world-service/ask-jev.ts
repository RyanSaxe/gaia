// Has Jev judge a painted world before it is built: how good and how important
// each piece of code is, and then what stands for it. He is asked only for what
// the project's store doesn't hold, within a limit of cost and time. A world never
// fails for want of an answer: what nobody judged stays unjudged, and the plan's
// stand-in chooses what stands for it.

import { type Asked, type Judged, type Says, saysOf } from "@gaia/plan";
import type {
  CodeGraph,
  EngineClient,
  EngineMethods,
  JevRequest,
  JevStop,
  JevTerms,
  UnderstandProgress,
} from "@gaia/schema";
import { CHOOSING_MS, WAIT_MS, limitOf, termsFor } from "./jev-terms.ts";
import {
  type Judging,
  type Unjudged,
  filesJudged,
  sentenceOf,
} from "./judging.ts";
import type { Planner } from "./planner.ts";

export interface AskOptions {
  readonly engine: EngineClient;
  readonly root: string;
  readonly planner: (graph: CodeGraph) => Planner;
  /** Resolves when the engine can be asked, which may have just ended. */
  readonly ready: () => Promise<void>;
  /** Throws once nobody waits for the world any more. */
  readonly check: () => void;
  /** Called with the requests that are answered and an estimate of all there are. */
  readonly progress: (answered: number, total: number) => void;
  /** Called when the project is known, and again when what Jev did for it can be told (`sentenceOf`). */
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
    requests: JevRequest[],
  ): Promise<EngineMethods["jev.batch"]["result"]> {
    const result = await this.#options.engine.call("jev.batch", {
      requests,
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
      const { responses, stopped = null } = await this.#send(
        lot.map(({ request }) => request),
      );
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

const readGraph = (engine: EngineClient, root: string): Promise<CodeGraph> =>
  engine.call("project.graph", { root, judged: true });

async function keptSays(engine: EngineClient, project: string): Promise<Says> {
  const { records } = await engine.call("store.read", {
    project,
    table: "choices",
  });
  return records as Says;
}

/** Runs `work` with a planner for one graph. */
async function planned<Result>(
  { planner }: AskOptions,
  graph: CodeGraph,
  work: (plans: Planner) => Promise<Result>,
): Promise<Result> {
  const plans = planner(graph);
  try {
    return await work(plans);
  } finally {
    plans.close();
  }
}

/** Asks for all that is open. The answers are then in the store. */
async function askAll(
  asking: Asking,
  { graph, open }: { graph: CodeGraph } & Judged,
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

export async function judgedByJev(options: AskOptions): Promise<JudgedGraph> {
  const { engine, root, ready, check, tell } = options;
  const read = async (): Promise<{ graph: CodeGraph } & Judged> => {
    const graph = await readGraph(engine, root);
    const says = await keptSays(engine, graph.projectId);
    const so = await planned(options, graph, (plans) =>
      plans.judgedSoFar(says),
    );
    return { graph, ...so };
  };
  const before = await read();
  const project = before.graph.projectId;
  const usd = await limitOf(engine, project);
  tell({ project, limitUsd: usd, says: null });
  const judged = (
    { graph, open }: { graph: CodeGraph } & Judged,
    why: Unjudged | null,
    spentUsd: number | null,
  ): Judging => {
    const judging = {
      ...filesJudged(graph),
      isGuessed: open.length > 0,
      why,
      spentUsd,
      limitUsd: usd,
    };
    tell({ project, limitUsd: usd, says: sentenceOf(judging) });
    return judging;
  };
  const { key, live } = await engine.call("jev.status", {});
  if (!key || !live) {
    const { graph, used } = before;
    return { graph, says: used, judging: judged(before, "key", null) };
  }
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
  const after = asking.answered === 0 ? before : await read();
  const judging = judged(after, asking.why, asking.spentUsd);
  console.log(`gaia: ${after.graph.name}: ${sentenceOf(judging)}`);
  return { graph: after.graph, says: after.used, judging };
}
