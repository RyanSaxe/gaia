import {
  mkdir,
  mkdtemp,
  rm,
  truncate,
  utimes,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { worldFolder, worldFolders } from "../world-service/world-files.ts";
import { finishedIn, freeBytes, keepWithin, noteFinished } from "./worlds.ts";

const ORIGIN = { order: "a graph", plan: "a plan" };
const WORLD = { sky: "sky", land: ["land"] };

let dataDir = "";
beforeEach(async () => {
  dataDir = await mkdtemp(join(tmpdir(), "gaia-worlds-"));
});
afterEach(() => rm(dataDir, { recursive: true }));

/** Makes a finished world with 2,000 bytes that was opened at a second. */
async function worldAt(id: string, second: number): Promise<string> {
  const folder = worldFolder(dataDir, id);
  await mkdir(folder, { recursive: true });
  for (const name of [WORLD.sky, ...WORLD.land]) {
    await writeFile(join(folder, name), Buffer.alloc(1000));
  }
  await noteFinished(folder, ORIGIN, WORLD);
  await utimes(join(folder, "world.json"), second, second);
  return folder;
}

describe("a finished world", () => {
  it("is found again with what it was made of", async () => {
    const folder = await worldAt("a", 1);
    // Whatever else lies beside its files is no concern of its note.
    await writeFile(join(folder, "map"), "");
    expect(await finishedIn(folder)).toMatchObject({ ...ORIGIN, world: WORLD });
  });

  it("is none any more when a file is gone or was cut short", async () => {
    const [cut, gone] = [await worldAt("a", 1), await worldAt("b", 1)];
    await truncate(join(cut, "land"), 999);
    await rm(join(gone, "land"));
    expect(await finishedIn(cut)).toBeUndefined();
    expect(await finishedIn(gone)).toBeUndefined();
    expect(await finishedIn(join(dataDir, "none"))).toBeUndefined();
  });
});

describe("when the disk is short of room", () => {
  it("worlds go that were opened longest ago, but never the one in use", async () => {
    const oldest = await worldAt("a", 1);
    await worldAt("b", 2);
    const newer = await worldAt("c", 3);
    const newest = await worldAt("d", 4);
    await freeBytes(dataDir, oldest, 1);
    expect(await worldFolders(dataDir)).toEqual([oldest, newer, newest]);
    await keepWithin(dataDir, oldest, 5000);
    expect(await worldFolders(dataDir)).toEqual([oldest, newest]);
    await keepWithin(dataDir, oldest, 5000);
    expect(await worldFolders(dataDir)).toEqual([oldest, newest]);
    await keepWithin(dataDir, oldest, 1);
    expect(await worldFolders(dataDir)).toEqual([oldest]);
  });

  it("no world goes if that would not make enough room", async () => {
    await worldAt("a", 1);
    await worldAt("b", 2);
    await freeBytes(dataDir, "", 1e6);
    expect(await worldFolders(dataDir)).toHaveLength(2);
  });

  it("a world that nobody can open goes first", async () => {
    const folder = await worldAt("a", 1);
    const broken = await worldAt("b", 2);
    await rm(join(broken, "world.json"));
    await freeBytes(dataDir, "", 1);
    expect(await worldFolders(dataDir)).toEqual([folder]);
  });
});
