// Pictures that the page makes for a project and not for one of its worlds: the painting on
// the wall of the start page, which is the finished map made small, the side from which
// each map looks at the land, and the view that somebody had last. They lie beside the
// worlds, so they stay when newer code has another world, or none is left.

import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readdir, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { picturesIn } from "./pictures.ts";
import type { Paintings } from "./recent.ts";
import {
  type WorldPlace,
  lastingOf,
  lastingUrl,
  worldUrl,
  worldsOf,
} from "./world-files.ts";

/** The names of the painting on the wall, each with the name of the map that it is a small copy of. */
const COPIES: Readonly<Record<string, string>> = {
  wallwide: "mapwide",
  walltall: "maptall",
};
const WALL = "wall";
/** Of the pictures that share a place only the last one is kept. */
const PLACES: Readonly<Record<string, string>> = {
  wallwide: WALL,
  walltall: WALL,
  sidewide: "sidewide",
  sidetall: "sidetall",
  lastview: "lastview",
};
/** Whether a picture with this name (`world.picture`) belongs to the project. */
export const isLasting = (name: string): boolean => name in PLACES;

/** How many letters of its hash name a picture, so that an address never shows an older one. */
const LETTERS = 16;
const FRESH = ".fresh";

/** A kept picture. Its file is called `<hash>.<world>.<name>`. */
interface Lasting {
  readonly file: string;
  readonly name: string;
  /** The world that it was made in, which may be gone by now. */
  readonly world: string;
}

async function lastingIn(folder: string): Promise<readonly Lasting[]> {
  if (!existsSync(folder)) return [];
  return (await readdir(folder)).flatMap((file) => {
    const [, world, name, ...more] = file.split(".");
    const isWhole = more.length === 0 && name !== undefined && isLasting(name);
    return world !== undefined && isWhole ? [{ file, name, world }] : [];
  });
}

const drop = async (
  folder: string,
  pictures: readonly Lasting[],
): Promise<void> => {
  const gone = pictures.map(({ file }) =>
    rm(join(folder, file), { force: true }),
  );
  await Promise.all(gone);
};

/** Keeps a picture in the place of the one before. It is whole or not there. */
export async function keepLasting(
  dataDir: string,
  { projectId, world }: WorldPlace,
  name: string,
  bytes: Uint8Array,
): Promise<void> {
  const folder = lastingOf(dataDir, projectId);
  const hash = createHash("sha256").update(bytes).digest("hex");
  const file = `${hash.slice(0, LETTERS)}.${world}.${name}`;
  await mkdir(folder, { recursive: true });
  const before = await lastingIn(folder);
  const fresh = join(folder, file + FRESH);
  await writeFile(fresh, bytes);
  await rename(fresh, join(folder, file));
  const old = before.filter(
    (other) => PLACES[other.name] === PLACES[name] && other.file !== file,
  );
  await drop(folder, old);
}

/** The addresses of a project's pictures, by their names. */
export async function lastingPictures(
  dataDir: string,
  projectId: string,
): Promise<Readonly<Record<string, string>>> {
  const pictures = await lastingIn(lastingOf(dataDir, projectId));
  return Object.fromEntries(
    pictures.map(({ name, file }) => [name, lastingUrl(projectId, file)]),
  );
}

/** The painting that hangs for a project, and the very map that it is a copy of, as long as its world is there. */
export async function paintingsOf(
  dataDir: string,
  projectId: string,
): Promise<Paintings> {
  const pictures = await lastingIn(lastingOf(dataDir, projectId));
  const painting = pictures.find(({ name }) => PLACES[name] === WALL);
  if (painting === undefined) return {};
  const { file, name, world } = painting;
  const picture = lastingUrl(projectId, file);
  const folder = join(worldsOf(dataDir, projectId), world);
  const maps = existsSync(folder) ? await picturesIn(folder) : {};
  const map = maps[COPIES[name] ?? ""];
  if (map === undefined) return { picture };
  return { picture, map: worldUrl({ projectId, world }, map) };
}

/** Takes the painting off the wall. The sides of the maps and the last view stay for whoever opens the project again. */
export async function takeDown(
  dataDir: string,
  projectId: string,
): Promise<void> {
  const folder = lastingOf(dataDir, projectId);
  const pictures = await lastingIn(folder);
  const hung = pictures.filter(({ name }) => PLACES[name] === WALL);
  await drop(folder, hung);
}
