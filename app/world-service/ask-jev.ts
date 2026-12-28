// Has Jev judge a painted world before it is built: how good and how important
// each piece of code is, and then what stands for it. He is asked only for what
// the project's store doesn't hold, within a limit of time and, if the person has
// set one, of cost. A world never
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
  ArchitecturalBrief,
  CodeGraph,
  EngineClient,
  EngineMethods,
  JevStop,
  JevTerms,
  UnderstandProgress,
} from "@gaia/schema";
import { CALL_MS, limitOf, termsFor } from "./jev-terms.ts";
import { type Judging, type LeftOpen, filesJudged, lineOf } from "./judging.ts";
import type { PlannedCode } from "./plan-thread.ts";
import type { Planner } from "./planner.ts";

export interface AskOptions {
  readonly engine: EngineClient;
  readonly root: string;
  readonly planner: (code: PlannedCode) => Planner;
  /** Where the project's land lay before. What it settles is not asked again. */
  readonly memory: Memory | undefined;
  /** Whether anything may be asked now. If not, the world is built with the answers there are. */
  readonly mayAsk: boolean;
  /** Whether a person waits for the world. The engine then asks the system for speed. */
  readonly isAwaited: boolean;
  /** Resolves when the engine can be asked, which may have just ended. */
  readonly ready: () => Promise<void>;
  /** Throws once nobody waits for the world any more. */
  readonly check: () => void;
  /** Called with the number of requests that went out, each time some did. */
  readonly asked: (requests: number) => void;
  /** Called with the requests that are answered and an estimate of all there are. */
  readonly progress: (answered: number, total: number) => void;
}

/** A graph as far as it is judged, with the answers that its world rests on. */
export interface JudgedGraph {
  readonly graph: CodeGraph;
  readonly brief?: ArchitecturalBrief | undefined;
  readonly says: Says;
  /** Whether nothing was left to ask. The same code then never changes its answers, so its world needs no second look. */
  readonly isComplete: boolean;
  readonly judging: Judging;
}

/** Whether a call brought anything, and nothing but its own end stopped it. */
const goesOn = ({ sent, settled, stopped }: UnderstandProgress): boolean =>
  (!stopped || stopped === "time") && (sent > 0 || settled.length > 0);

/** So many requests go out together, as many as the engine sends at once. */
const LOT = 64;

/** Asks for what is open in one graph, as long as answers come, until all of it is answered. A call that brings none ends it. */
class Asking {
  readonly #options: AskOptions;
  readonly #project: string;
  readonly #usd: number | null;
  answered = 0;
  /** Whether the graph has other judgments now. Code that is once more what it was gets its old ones back, and nobody is asked. */
  isJudgedAnew = false;
  /** What the project has cost this month, in US dollars, as far as it is known. */
  spentUsd: number | null = null;
  /** Why something was left open, as far as it was. */
  why: LeftOpen | null = null;

  constructor(options: AskOptions, project: string, usd: number | null) {
    this.#options = options;
    this.#project = project;
    this.#usd = usd;
  }

  /** The terms for one call, which keep something back for what is asked later. */
  #terms(aside = 0): JevTerms {
    return termsFor(this.#usd === null ? null : this.#usd - aside, CALL_MS);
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
    const sent = result.responses.filter((one) => !("unsent" in one));
    this.#options.asked(sent.length);
    return result;
  }

  /** What is kept back for what will be asked `later`, in US dollars. */
  async #aside(later: readonly Asked[]): Promise<number> {
    if (this.#usd === null) return 0;
    const { mostUsd } = await this.#options.engine.call("jev.estimate", {
      requests: later.map(({ request }) => request),
    });
    return Math.min(mostUsd, this.#usd / 2);
  }

  /** Has the quality and importance of the code judged, and keeps something back for `later`. */
  async judge(later: readonly Asked[]): Promise<void> {
    const { engine, root, isAwaited, check, progress, asked } = this.#options;
    await this.#send([]);
    const aside = await this.#aside(later);
    let slice: UnderstandProgress;
    do {
      check();
      slice = await engine.call("understanding.next", {
        root,
        terms: this.#terms(aside),
        isAwaited,
      });
      this.answered += slice.sent;
      this.isJudgedAnew ||= slice.settled.length > 0;
      asked(slice.sent + slice.failed);
      this.spentUsd = slice.spentUsd ?? this.spentUsd;
      progress(this.answered, this.answered + slice.left + later.length);
      if (slice.failed > 0) this.why = "failed";
    } while (slice.left > 0 && goesOn(slice));
    if (slice.left > 0) this.why = slice.stopped ?? "failed";
  }

  /** Whether nobody can be asked any more. When only the share of the first part is used up, the second still has its own. */
  get isOver(): boolean {
    return (
      this.why === "offline" || this.why === "refused" || this.why === "credit"
    );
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
      Object.assign(says, fresh);
      if (stopped === "time" && Object.keys(fresh).length > 0) continue;
      if (stopped !== null) {
        this.why = stopped;
        return;
      }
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
  isAwaited: boolean,
): Promise<CodeGraph> =>
  engine.call("project.graph", { root, judged: true, isAwaited });

export const readBrief = (
  engine: EngineClient,
  root: string,
  isAwaited: boolean,
): Promise<ArchitecturalBrief> =>
  engine.call("project.brief", { root, judged: true, isAwaited });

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
  brief: ArchitecturalBrief | undefined,
  work: (plans: Planner) => Promise<Result>,
): Promise<Result> {
  const plans = planner({
    graph,
    ...(memory && { memory }),
    ...(brief && { brief }),
  });
  try {
    return await work(plans);
  } finally {
    plans.close();
  }
}

/** A graph as its world is laid out with the answers there are. */
interface Laid extends Judged {
  readonly graph: CodeGraph;
  readonly brief?: ArchitecturalBrief | undefined;
}

/** Asks for all that is open. The answers are then in the store. */
async function askAll(
  asking: Asking,
  { graph, brief, open }: Laid,
  options: AskOptions,
): Promise<void> {
  const { engine, root, isAwaited } = options;
  await asking.judge(open);
  if (asking.isOver || (!asking.isJudgedAnew && open.length === 0)) return;
  // The judgments decide what is offered, so the choices are asked about the graph that holds them.
  const judged = asking.isJudgedAnew
    ? await readGraph(engine, root, isAwaited)
    : graph;
  const freshBrief =
    asking.isJudgedAnew && brief !== undefined
      ? await readBrief(engine, root, isAwaited)
      : brief;
  const kept = await keptSays(engine, graph.projectId);
  await planned(options, judged, freshBrief, (plans) =>
    asking.choose(kept, plans),
  );
}

/** What a project has cost this month, in US dollars. */
export async function spentOn(
  engine: EngineClient,
  project: string,
): Promise<number | null> {
  const { spentUsd = null } = await engine.call("jev.batch", {
    requests: [],
    keys: [],
    project,
    terms: termsFor(0, 0),
  });
  return spentUsd;
}

function endedAs(
  { graph, brief, used, open }: Laid,
  why: LeftOpen | null,
  spentUsd: number | null = null,
): JudgedGraph {
  const isGuessed = open.length > 0;
  const judging = { ...filesJudged(graph), isGuessed, why, spentUsd };
  // A file that couldn't be asked about may still have its judgment from before it changed.
  const isComplete = why === null && !isGuessed;
  return {
    graph,
    ...(brief === undefined ? {} : { brief }),
    says: used,
    isComplete,
    judging,
  };
}

/** Has `first`, the graph of the project as it is judged so far, judged to its end. */
export async function judgedByJev(
  options: AskOptions,
  first: CodeGraph,
  initialBrief?: ArchitecturalBrief,
): Promise<JudgedGraph> {
  const { engine, root, mayAsk, isAwaited, ready, check } = options;
  const project = first.projectId;
  const layout = async (
    graph: CodeGraph,
    brief: ArchitecturalBrief | undefined,
  ): Promise<Laid> => {
    const says = await keptSays(engine, project);
    const so = await planned(options, graph, brief, (plans) =>
      plans.judgedSoFar(says),
    );
    return { graph, brief, ...so };
  };
  const before = await layout(first, initialBrief);
  const { key, live } = await engine.call("jev.status", {});
  if (!key || !live) return endedAs(before, "key");
  if (!mayAsk) return endedAs(before, "later");
  const limit = await limitOf(engine, project);
  const asking = new Asking(options, project, limit);
  try {
    await askAll(asking, before, options);
  } catch (error) {
    // Nobody waits any more, or else the world is built with what was answered until now.
    check();
    asking.why = "failed";
    console.error(`gaia: judging ${root} stopped: ${(error as Error).message}`);
    await ready();
  }
  const nextBrief =
    asking.isJudgedAnew && initialBrief !== undefined
      ? await readBrief(engine, root, isAwaited)
      : initialBrief;
  const after =
    asking.answered > 0 || asking.isJudgedAnew
      ? await layout(await readGraph(engine, root, isAwaited), nextBrief)
      : before;
  const judged = endedAs(after, asking.why, asking.spentUsd);
  console.log(`gaia: ${first.name}: ${lineOf(judged.judging)}`);
  return judged;
}
