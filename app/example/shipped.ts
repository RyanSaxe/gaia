// The example's world as it comes with the app. It lies among the app's own files,
// where nothing can be written and the builder doesn't look, so it never counts among
// the worlds of a person's projects and is never removed for one of them. What the page
// makes of it, such as its map, is kept in the app data like that of any world.

import { existsSync } from "node:fs";
import { mkdir, readdir } from "node:fs/promises";
import { join } from "node:path";
import type { BuiltWorld } from "../builder/protocol.ts";
import { finishedIn } from "../builder/worlds.ts";
import type { BuilderClient } from "../world-service/builder-client.ts";
import { worldsOf } from "../world-service/world-files.ts";

/** The finished world in the example's folder. There is none when Gaia runs from source, or when one of its files is missing. */
export async function shippedWorld(
  folder: string,
  projectId: string,
): Promise<BuiltWorld | undefined> {
  const worlds = worldsOf(folder, projectId);
  if (!existsSync(worlds)) return undefined;
  const all = await Promise.all(
    (await readdir(worlds)).map((name) => finishedIn(join(worlds, name))),
  );
  return all.find((one) => one !== undefined)?.world;
}

/** A builder that finds the shipped world at once. Without one it builds the example like any code. */
export function withShipped(
  builder: BuilderClient,
  shipped: BuiltWorld | undefined,
): BuilderClient {
  if (shipped === undefined) return builder;
  return {
    ...builder,
    async find({ worlds }): Promise<BuiltWorld> {
      try {
        await mkdir(join(worlds, shipped.name), { recursive: true });
        // The builder then lets go of what was made of the world of an older app.
        builder.shown(worlds, shipped.name);
      } catch (error) {
        console.error("gaia: can't keep pictures of the example:", error);
      }
      return shipped;
    },
  };
}
