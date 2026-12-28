// Stands in for the engine while the example is open. The engine reads code from folders,
// and the example has none. So its world opens without the network, a key or a store.

import type {
  ArchitecturalBrief,
  CodeGraph,
  EngineClient,
  EngineMethods,
} from "@gaia/schema";
import type { Example } from "./read.ts";

type Answers = {
  readonly [M in keyof EngineMethods]?: () => EngineMethods[M]["result"];
};

function exampleBrief(graph: CodeGraph): ArchitecturalBrief {
  const dirs = graph.nodes.filter(({ kind }) => kind === "dir").length;
  const files = graph.nodes.filter(({ kind }) => kind === "file");
  const lines = files.reduce((sum, f) => sum + (f.measures?.lines ?? 0), 0);
  return {
    schemaVersion: 1,
    project: {
      projectId: graph.projectId,
      name: graph.name,
      ...(graph.commit === undefined ? {} : { commit: graph.commit }),
      archetype: "pure-library",
      scale: files.length < 15 ? "tiny" : "small",
      languages: [],
      externalStack: {},
      totals: {
        dirs,
        files: files.length,
        prodCodeFiles: files.length,
        testFiles: 0,
        testHelperFiles: 0,
        lines,
        defs: graph.nodes.filter(({ kind }) => kind === "def").length,
        resolvedEdges: graph.edges.length,
        pendingRefs: graph.pending?.length ?? 0,
      },
    },
    outskirtsHint: {
      exposure: "cove",
      shore: "mixed",
      horizon: "low-downs",
      waters: "balanced",
      rationale: "Bundled example snapshot.",
    },
    worldHeroCandidates: [],
    clusters: [],
    corridors: [],
    hotspots: [],
    untestedHotspots: [],
    cycles: [],
    cochangePairs: [],
    stalePockets: [],
    isolatedSubtrees: [],
  };
}

export function exampleEngine({ graph, texts, says }: Example): EngineClient {
  const answers: Answers = {
    "project.graph": () => graph,
    "project.brief": () => exampleBrief(graph),
    "project.commit": () => ({ commit: null }),
    "project.texts": () => ({ texts }),
    "store.get": () => null,
    "store.read": () => ({ records: says }),
    "jev.status": () => ({ key: false, live: false }),
    "jev.batch": () => ({ responses: [] }),
  };
  return {
    async call<M extends keyof EngineMethods>(
      method: M,
    ): Promise<EngineMethods[M]["result"]> {
      const answer = answers[method];
      if (answer === undefined) {
        throw new Error(`The example can't answer ${method}.`);
      }
      return answer();
    },
  };
}
