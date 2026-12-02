// The facts of each bundled codebase, derived from its judged graph and shared
// by the page and the layout worker. Each graph is loaded on demand so a page
// downloads only the snapshot it opens.

import type { CodeGraph, CodeFacts } from "@gaia/schema";
import { factsOf } from "@gaia/world";

/** Which bundled codebase: the synthetic showcase (original or with `v1/` fixed), or `sharkdp/fd`. */
export type Snapshot = "showcase" | "showcase-fixed" | "fd";

const LOAD_GRAPH: Readonly<
  Record<Snapshot, () => Promise<{ default: unknown }>>
> = {
  showcase: () => import("./fixtures/showcase-graph.json"),
  "showcase-fixed": () => import("./fixtures/showcase-fixed-graph.json"),
  fd: () => import("./fixtures/fd-graph.json"),
};

/** A snapshot's graph. */
export const snapshotGraphOf = async (of: Snapshot): Promise<CodeGraph> =>
  (await LOAD_GRAPH[of]()).default as CodeGraph;

/** A snapshot's code facts, read from its graph. */
export const snapshotFacts = async (of: Snapshot): Promise<CodeFacts> =>
  factsOf(await snapshotGraphOf(of));
