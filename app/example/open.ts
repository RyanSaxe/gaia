// What a page needs to show the example like any world: where its code comes from and who
// gives its world.

import type { PaintedOptions } from "../world-service/painted-world.ts";
import type { ToRenderer } from "../world-service/protocol.ts";
import { exampleEngine } from "./engine.ts";
import { readExample } from "./read.ts";
import { shippedWorld, withShipped } from "./shipped.ts";

/** The example in `folder`. If a finished world lies there, it is shown from there, and else it is built. */
export async function openExample(
  folder: string,
  { builder, tell }: Pick<PaintedOptions, "builder" | "tell">,
): Promise<Pick<PaintedOptions, "engine" | "builder" | "tell">> {
  const example = await readExample(folder);
  const shipped = await shippedWorld(folder, example.graph.projectId);
  return {
    engine: exampleEngine(example),
    builder: withShipped(builder, shipped),
    tell(message: ToRenderer): void {
      // Nobody can decide anything about Jev here, as he is never asked for the example.
      if (message.type !== "world.jev") tell(message);
    },
  };
}
