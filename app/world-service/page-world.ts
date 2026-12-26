// A finished world as the page gets it: the addresses of its files, and what the page has
// made for it before.

import { join } from "node:path";
import type { BuiltWorld } from "../builder/protocol.ts";
import { lastingPictures } from "./lasting-pictures.ts";
import { picturesIn } from "./pictures.ts";
import type { PaintedWorld, Standing } from "./protocol.ts";
import { worldUrl, worldsOf } from "./world-files.ts";

export interface Project {
  readonly dataDir: string;
  readonly projectId: string;
  /** The name of the codebase. */
  readonly name: string;
}

export async function pageWorld(
  { dataDir, projectId, name }: Project,
  { name: world, sky, land }: BuiltWorld,
  standing: Standing | undefined,
): Promise<PaintedWorld> {
  const urlOf = (file: string): string => worldUrl({ projectId, world }, file);
  const folder = join(worldsOf(dataDir, projectId), world);
  const own = Object.entries(await picturesIn(folder)).map(
    ([picture, file]) => [picture, urlOf(file)] as const,
  );
  return {
    name,
    world,
    files: { sky: urlOf(sky), land: land.map(urlOf) },
    pictures: {
      ...Object.fromEntries(own),
      ...(await lastingPictures(dataDir, projectId)),
    },
    ...(standing !== undefined && { standing }),
  };
}
