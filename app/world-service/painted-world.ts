// Opens a codebase's painted world: the engine reads the code, the world is
// planned from the graph, and the builder makes its files.

import type { EngineClient } from "@gaia/schema";
import { skySeedOf } from "@gaia/sky";
import type { BuilderClient } from "./builder-client.ts";
import type { PaintedWorld } from "./protocol.ts";
import { worldFolder, worldUrl } from "./world-files.ts";

export interface PaintedOptions {
  readonly engine: EngineClient;
  readonly builder: BuilderClient;
  readonly root: string;
  /** Gaia's app-data folder, which the main process sets. */
  readonly dataDir?: string;
  readonly progress: (done: number, total: number) => void;
}

export async function openPainted({
  engine,
  builder,
  root,
  dataDir = process.env.GAIA_DATA_DIR,
  progress,
}: PaintedOptions): Promise<PaintedWorld> {
  if (dataDir === undefined) {
    throw new Error("GAIA_DATA_DIR names no folder to keep the world in.");
  }
  const { projectId, name } = await engine.call("project.graph", { root });
  const built = await builder.build({
    plan: { sky: skySeedOf(projectId) },
    folder: worldFolder(dataDir, projectId),
    progress,
  });
  return { name, files: { sky: worldUrl(projectId, built.sky) } };
}
