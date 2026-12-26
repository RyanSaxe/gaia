// Opens a codebase's painted world: the engine reads the code, and the builder
// makes the world's files from its graph.

import type { CodeGraph, EngineClient } from "@gaia/schema";
import { skySeedOf } from "@gaia/sky";
import type { BuilderClient } from "./builder-client.ts";
import type { Overview } from "../builder/protocol.ts";
import type { PaintedWorld } from "./protocol.ts";
import { worldFolder, worldUrl } from "./world-files.ts";

export interface PaintedOptions {
  readonly engine: EngineClient;
  readonly builder: BuilderClient;
  readonly root: string;
  /** Whether the page that asked is still there. */
  readonly isWanted: () => boolean;
  readonly progress: (done: number, total: number) => void;
  /** Called with the graph from which the world is built. */
  readonly read: (graph: CodeGraph) => void;
  readonly laid: (land: Overview) => void;
}

export async function openPainted({
  engine,
  builder,
  root,
  isWanted,
  progress,
  read,
  laid,
}: PaintedOptions): Promise<PaintedWorld> {
  const dataDir = process.env.GAIA_DATA_DIR;
  if (dataDir === undefined) {
    throw new Error("GAIA_DATA_DIR names no folder to keep the world in.");
  }
  const graph = await engine.call("project.graph", { root });
  if (!isWanted()) throw new Error("The page that asked went away.");
  read(graph);
  const { projectId, name } = graph;
  const built = await builder.build({
    world: { sky: skySeedOf(projectId), graph },
    folder: worldFolder(dataDir, projectId),
    progress,
    laid,
  });
  const urlOf = (file: string): string => worldUrl(projectId, file);
  return {
    name,
    files: { sky: urlOf(built.sky), land: built.land.map(urlOf) },
  };
}
