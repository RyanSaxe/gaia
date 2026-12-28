// The protocol between the world service and the Rust engine, newline-delimited
// JSON-RPC over the engine's stdin and stdout. The Rust side derives the same
// shapes from its structs. The OpenRouter key never crosses this boundary.

import type { ArchitecturalBrief } from "./brief.ts";
import type { CodeGraph, NodeId } from "./graph.ts";
import type { JevRequest, JevResponse } from "./jev.ts";

export interface EngineMethods {
  /** Returns the engine's version. It is the app's first check that the engine is running. */
  "engine.ping": { params: Record<string, never>; result: { version: string } };
  /**
   * Walks and parses the project into its code graph: a node for every
   * directory, file, definition and block, with its lines and history, and
   * every reference the rules have not resolved as pending. The engine parses every language the
   * same way, through its grammar's queries in `engine/queries/`. Whoever has
   * a person waiting for it says `isAwaited`, and the engine then asks the
   * system for speed (`haste/src/lib.rs`).
   */
  "project.graph": {
    params: { root: string; judged?: boolean; isAwaited?: boolean };
    result: CodeGraph;
  };
  /**
   * Computes a deterministic Architectural Brief of the project's subsystem
   * clusters, dependency-flow hierarchy, corridors, hotspots, git age/churn
   * pockets, test coverage pairing, AST complexity, and geography hints.
   * Pure local Rust analysis ($0 LLM cost) that feeds Jev before world planning.
   */
  "project.brief": {
    params: {
      root: string;
      judged?: boolean;
      isAwaited?: boolean;
      maxClusters?: number;
    };
    result: ArchitecturalBrief;
  };
  /**
   * Builds every request the engine would send Jev to understand the project,
   * the links first and then importance and quality at every level, and looks
   * each up in the store. It sends nothing. A request already answered is kept
   * and never sent again while its request hash is unchanged.
   */
  "understanding.plan": { params: { root: string }; result: UnderstandPlan };
  /**
   * The text of every file at once, by its path relative to the root, from the
   * snapshot the world reads: `commit` when given, or else the checked-out
   * commit, or the disk outside git. The paths are those of the graph's
   * files: the engine leaves a file over 2 MB out of both. A binary file has
   * null for its text, and every other text has the line ends of its file.
   * `texts` is null when `commit` has nothing under the root or git doesn't
   * know it. Outside git there is no commit to name, so the texts are what
   * the disk holds now, which can be newer than the graph. It fails for a
   * project with more than 200 MB of text.
   */
  "project.texts": {
    params: { root: string; commit?: string };
    result: { texts: Readonly<Record<string, string | null>> | null };
  };
  /**
   * The commit `project.graph` would read `root` at now: the checked-out
   * commit, or null when it would read the disk. The start screen compares it
   * with the last opened commit to show whether the code has changed.
   */
  "project.commit": {
    params: { root: string };
    result: { commit: string | null };
  };
  /**
   * How many commits after `from` up to `to` changed a file under `root`, or
   * null when `from` is not in `to`'s history, as after a rebase or a switch to
   * another branch, or either is not a commit git knows. The start screen uses
   * it to show, on a world's card, the commits since the person last opened it.
   */
  "project.commits": {
    params: { root: string; from: string; to: string };
    result: { commits: number | null };
  };
  /**
   * Sends every ready request, up to `max`, 256 by default, as many at once as
   * Jev accepts: the links first, then folders top-down and each file after
   * its folder. Returns the nodes whose answers are now held, so the waiting
   * screen can draw them. Call it until nothing is left. With `terms`, it
   * sends first what the rest waits for, then the files nobody has judged yet,
   * and then those whose judgment it renews, the most important first.
   * `isAwaited` is that of `project.graph`.
   */
  "understanding.next": {
    params: {
      root: string;
      max?: number;
      terms?: JevTerms;
      isAwaited?: boolean;
    };
    result: UnderstandProgress;
  };
  /**
   * Checks a GitHub address before anything is cloned. It returns whether the
   * address names a public repository GitHub serves, using one `git ls-remote`,
   * and the folder for Gaia's copy. Only `https://github.com/OWNER/REPO` or
   * `github.com/OWNER/REPO`, with an optional `.git`, is an address.
   */
  "project.locate": { params: { address: string }; result: Located };
  /**
   * Clones a public GitHub repository into `<data>/clones/<owner>/<repo>` in
   * Gaia's app-data folder, or fetches into the copy already there. The copy
   * then opens like any folder. The clone runs no hooks, skips submodules and
   * LFS content, uses only https, keeps every commit but fetches file contents
   * only for the checked-out files, and stops past a size or time cap.
   */
  "project.clone": { params: { address: string }; result: Cloned };
  /**
   * Sends requests to Jev with OPENROUTER_API_KEY, up to the engine's
   * concurrency limit at once, and returns each response or the reason that
   * request failed, in request order. It fails as a whole only when nothing can
   * be sent, such as when the engine runs without GAIA_JEV=live. With `terms`,
   * which count per project, it sends as many as they allow, the first ones
   * first. `keys` then names each question of each request by its ID, and what
   * was asked in vain under such a name waits longer from try to try and is
   * given up in the end. An empty batch with terms only says what the project
   * has spent.
   */
  "jev.batch": {
    params: { requests: JevRequest[] } & (
      | {
          project: string;
          terms: JevTerms;
          keys: readonly Readonly<Record<string, string>>[];
        }
      | { terms?: never }
    );
    result: { responses: (JevResponse | JevFailure)[] } & Partial<JevSpent>;
  };
  /** What a batch would send and cost, without sending it or reading the key. */
  "jev.estimate": { params: { requests: JevRequest[] }; result: JevEstimate };
  /**
   * Whether OPENROUTER_API_KEY is nonempty and whether this engine runs with
   * GAIA_JEV=live. Only these two flags cross the protocol. The key never does.
   */
  "jev.status": {
    params: Record<string, never>;
    result: { key: boolean; live: boolean };
  };
  /** Reads one record from a project's app-data store. Null when it was never written. */
  "store.get": {
    params: { project: string; table: StoreTable; key: string };
    result: { value: unknown } | null;
  };
  /** Reads every record of one table of a project's store, by key. */
  "store.read": {
    params: { project: string; table: StoreTable };
    result: { records: Record<string, unknown> };
  };
  /** Writes records atomically, so a world update is never half-saved. */
  "store.put": {
    params: {
      project: string;
      writes: { table: StoreTable; key: string; value: unknown }[];
    };
    result: { ok: true };
  };
}

/**
 * Why Gaia can't open a GitHub address. `address` means it is not a
 * repository's address, `missing` that no public repository is there, `offline`
 * that GitHub could not be reached, `large` or `slow` that the repository
 * is past the size or time cap, `git` that this computer has no git, and `room`
 * that its disk is full.
 */
export type Unreachable =
  | "address"
  | "missing"
  | "offline"
  | "large"
  | "slow"
  | "git"
  | "room";

/** Gaia's own copy of a GitHub repository. */
export interface Copy {
  readonly owner: string;
  readonly repo: string;
  readonly root: string;
}

/** Where a GitHub address leads (`project.locate`). `kept` is true when Gaia already has a copy. When GitHub can't be reached, `copy` is that copy. */
export type Located =
  | {
      readonly found: true;
      readonly owner: string;
      readonly repo: string;
      readonly root: string;
      readonly kept: boolean;
    }
  | {
      readonly found: false;
      readonly why: Unreachable;
      readonly copy?: Copy;
    };

/** What the engine writes while a call still works, as JSON-RPC without an ID. */
export interface EngineNotes {
  /** How far `project.clone` is with an address: a share from 0 to 1 that never falls. */
  "project.cloning": { readonly address: string; readonly share: number };
}

/** A clone or an update (`project.clone`). `fetched` is true when a copy already there was updated rather than cloned anew. */
export type Cloned =
  | {
      readonly cloned: true;
      readonly owner: string;
      readonly repo: string;
      readonly root: string;
      readonly fetched: boolean;
    }
  | { readonly cloned: false; readonly why: Unreachable };

/**
 * The tables of a project's app-data store (`engine/src/store.rs`). `calls`
 * keeps Jev's raw responses by request hash, `held` the answer the graph
 * shows for each question by lineage, and `lineage` the last graph's
 * lineage map and definition fingerprints. `choices` keeps what Jev chose for
 * the painted world by the key of each question (`packages/plan/src/said.ts`).
 * `judged` keeps, by the lineage of a file or folder, what its own content was
 * when it was judged last and which questions it was asked.
 */
export type StoreTable =
  | "answers"
  | "calls"
  | "choices"
  | "held"
  | "judged"
  | "lineage"
  | "settings";

/**
 * What a caller allows Jev to cost and to take. The engine writes down what a
 * project spends, in `spent.json` beside its store, and before it sends anything
 * it sets aside the most that can cost. So the limit also holds when the app is
 * closed in between. Requests without terms are not written down.
 */
export interface JevTerms {
  /** The most the project may cost, in US dollars, with everything it has spent since `since`. Null is no limit. */
  readonly usd: number | null;
  /** Only what was sent from this moment on counts, in seconds since 1970. */
  readonly since: number;
  /** After so many milliseconds the call is over, whatever is still unanswered. */
  readonly ms: number;
}

/**
 * Why requests were left unsent: they would have cost more than the terms
 * allow, there was no time left, nobody could be reached, OpenRouter refused the
 * key, or there was no credit left there.
 */
export type JevStop = "cost" | "time" | "offline" | "refused" | "credit";

/** What a call with terms says besides its result. */
export interface JevSpent {
  readonly stopped: JevStop | null;
  /** What counts toward the limit so far, in US dollars. Null when nothing was to be sent. */
  readonly spentUsd: number | null;
}

/**
 * One request of a batch that failed on its own, and why. `unsent` is set when
 * it was never sent, because the call was stopped (`JevStop`) or it was asked in
 * vain too often. `untried` is set when Jev never worked on it, and
 * `unknownCost` when it went out and no whole answer came back, which counts as
 * the most it can cost.
 */
export interface JevFailure {
  readonly error: string;
  readonly unsent?: true;
  readonly untried?: true;
  readonly unknownCost?: true;
}

/** What a batch of Jev requests would send and cost. Tokens are estimated from the bytes until a live run reports them. */
export interface JevEstimate {
  readonly endpoint: string;
  readonly requests: number;
  readonly questions: number;
  readonly bytes: number;
  readonly estimatedTokens: number;
  readonly estimatedUsd: number;
  /** What a limit sets aside before the requests are sent (`JevTerms`). */
  readonly mostUsd: number;
  readonly usdPerMillionInputTokens: number;
  readonly concurrency: number;
  /** Whether this engine would send them, which it does when it runs with GAIA_JEV=live. */
  readonly live: boolean;
}

/** The passes of understanding, in dependency order: links before folders, files after their folders. */
export type Pass = "link" | "folders" | "files";

/** What understanding a project would send, pass by pass, and what it would cost. */
export interface UnderstandPlan {
  readonly pending: readonly {
    readonly pass: Pass;
    readonly requests: number;
    readonly kept: number;
  }[];
  readonly estimate: JevEstimate;
}

/** One slice of understanding. */
export interface UnderstandProgress extends Partial<JevSpent> {
  readonly sent: number;
  readonly failed: number;
  /** The first few requests that failed after the engine's client retried them, with each one's unit and error. */
  readonly failures: readonly {
    readonly unit: NodeId;
    readonly error: string;
  }[];
  readonly left: number;
  /** Nodes whose requests are all answered. */
  readonly settled: readonly NodeId[];
  /** The quality, 0 to 1, of each file among `settled` that has one now, by path. The world shows it as the file's health. */
  readonly quality: Readonly<Record<string, number>>;
}

export interface EngineClient {
  call<M extends keyof EngineMethods>(
    method: M,
    params: EngineMethods[M]["params"],
  ): Promise<EngineMethods[M]["result"]>;
}
