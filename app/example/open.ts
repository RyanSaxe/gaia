// What a page needs to show the example like any world: where its code comes from and who
// gives its world.

import type { PaintedOptions } from "../world-service/painted-world.ts";
import type { Standing, ToRenderer } from "../world-service/protocol.ts";
import { exampleEngine } from "./engine.ts";
import { readExample } from "./read.ts";
import { shippedWorld, withShipped } from "./shipped.ts";

interface ExampleSource extends Pick<
  PaintedOptions,
  "engine" | "builder" | "tell"
> {
  /** Where a person begins who has never been there. */
  readonly start?: Standing;
}

/** The example in `folder`. If a finished world lies there, it is shown from there, and else it is built. */
export async function openExample(
  folder: string,
  { builder, tell }: Pick<PaintedOptions, "builder" | "tell">,
): Promise<ExampleSource> {
  const example = await readExample(folder);
  const shipped = await shippedWorld(folder, example.graph.projectId);
  const { start } = example;
  return {
    ...(start && {
      start: { x: start.x, z: start.z, yaw: start.yaw, pitch: 0 },
    }),
    engine: exampleEngine(example),
    builder: withShipped(builder, shipped),
    tell(message: ToRenderer): void {
      // Nobody can decide anything about Jev here, as he is never asked for the example.
      if (message.type !== "world.jev") tell(message);
    },
  };
}
