// The example, whose code comes with the app: what the engine once read of it, its files
// and Jev's answers. All of it lies in one folder, so another example is only another
// folder:
//
//   graph.json    The graph of the code. How it was judged for other worlds doesn't count.
//   code.txt      Its files (`files.ts`).
//   answers.json  What Jev judged of it, by the IDs of the graph, and what he chose.
//   start.json    Where a person begins. Without it that is chosen as in any world.

import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Says } from "@gaia/plan";
import type { CodeGraph, GraphNode, Judged } from "@gaia/schema";
import { showcaseFiles } from "./files.ts";

/** The files in it. */
export const EXAMPLE_FILES = [
  "graph.json",
  "code.txt",
  "answers.json",
  "start.json",
] as const;

export interface ExampleStart {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  /** The IDs of what one has to see from there (`start.ts`). */
  readonly sees: readonly string[];
}

export interface Example {
  /** As far as Jev has judged it. */
  readonly graph: CodeGraph;
  /** The text of each file, by its path. */
  readonly texts: Readonly<Record<string, string>>;
  readonly says: Says;
  readonly start?: ExampleStart;
}

/** `judged` holds the `judged` of a graph's nodes. */
interface Answers extends Pick<Example, "says"> {
  readonly judged: Readonly<Record<string, Judged>>;
}

/** Makes sure that Jev judged this very graph. Else its world would be painted by judgments of other code. */
function checkNodes({ nodes }: CodeGraph, { judged }: Answers): void {
  const ids = new Set(nodes.map(({ id }) => id));
  const strange = Object.keys(judged).filter((id) => !ids.has(id));
  if (strange.length === 0) return;
  throw new Error(
    `The example's answers judge ${strange.length} things that its code doesn't have, such as ${strange[0]}.`,
  );
}

export async function readExample(folder: string): Promise<Example> {
  const text = (name: string): Promise<string> =>
    readFile(join(folder, name), "utf8");
  const graph = JSON.parse(await text("graph.json")) as CodeGraph;
  const answers = JSON.parse(await text("answers.json")) as Answers;
  checkNodes(graph, answers);
  const nodes = graph.nodes.map((node): GraphNode => {
    const { judged: _, ...own } = node;
    const judged = answers.judged[node.id];
    return judged === undefined ? own : { ...own, judged };
  });
  return {
    graph: { ...graph, nodes },
    texts: Object.fromEntries(showcaseFiles(await text("code.txt"))),
    says: answers.says,
    ...(existsSync(join(folder, "start.json")) && {
      start: JSON.parse(await text("start.json")) as ExampleStart,
    }),
  };
}
