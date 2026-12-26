// What a page needs to show the example like any world: where its code comes from, who
// gives its world and what is said of it.

import type { CodeGraph } from "@gaia/schema";
import { filesJudged } from "../world-service/judging.ts";
import type { PaintedOptions } from "../world-service/painted-world.ts";
import type { ToRenderer } from "../world-service/protocol.ts";
import { exampleEngine } from "./engine.ts";
import { readExample } from "./read.ts";
import { shippedWorld, withShipped } from "./shipped.ts";

const count = (n: number): string => n.toLocaleString("en-US");

function judgedOf(graph: CodeGraph): string {
  const { files, of } = filesJudged(graph);
  if (files === 0) return "This example is not judged yet.";
  const all = files === of ? "all" : `${count(files)} of`;
  return `Jev judged ${all} ${count(of)} files of this example.`;
}

/** The example in `folder`. If a finished world lies there, it is shown from there, and else it is built. */
export async function openExample(
  folder: string,
  { builder, tell }: Pick<PaintedOptions, "builder" | "tell">,
): Promise<Pick<PaintedOptions, "engine" | "builder" | "tell">> {
  const example = await readExample(folder);
  const { graph } = example;
  return {
    engine: exampleEngine(example),
    builder: withShipped(builder, await shippedWorld(folder, graph.projectId)),
    // Nobody pays for the example, so there is nothing to limit.
    tell: (message: ToRenderer): void =>
      tell(
        message.type === "world.jev"
          ? { type: "world.jev", says: message.says && judgedOf(graph) }
          : message,
      ),
  };
}
