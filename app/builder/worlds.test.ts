import {
  mkdir,
  mkdtemp,
  readdir,
  rm,
  truncate,
  utimes,
  writeFile,
} from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { worldFolders, worldsOf } from "../world-service/world-files.ts";
import { Shown } from "./uses.ts";
import {
  finishedFor,
  finishedIn,
  forget,
  freeBytes,
  keepWithin,
  lastFinished,
  noteFinished,
} from "./worlds.ts";

const ORDERED = { version: "v1", order: "an order", code: "a graph" };
const WORLD = { name: "plan", sky: "sky", land: ["land"] };

let dataDir = "";
beforeEach(async () => {
  dataDir = await mkdtemp(join(tmpdir(), "gaia-worlds-"));
});
afterEach(() => rm(dataDir, { recursive: true }));

/** Makes a finished world with 2,000 bytes that was opened at a second. */
async function worldAt(
  id: string,
  second: number,
  name = WORLD.name,
): Promise<string> {
  const folder = join(worldsOf(dataDir, id), name);
  await mkdir(folder, { recursive: true });
  for (const file of [WORLD.sky, ...WORLD.land]) {
    await writeFile(join(folder, file), Buffer.alloc(1000));
  }
  await noteFinished(folder, ORDERED, { ...WORLD, name });
  await utimes(join(folder, "world.json"), second, second);
  return folder;
}

describe("a finished world", () => {
  it("is found again with what it was made of", async () => {
    const folder = await worldAt("a", 1);
    // Whatever else lies beside its files is no concern of its note.
    await writeFile(join(folder, "map"), "");
    expect(await finishedIn(folder)).toMatchObject({
      ...ORDERED,
      world: WORLD,
    });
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

it("a world is found by what was ordered, unless the page found it broken", async () => {
  const folder = await worldAt("a", 1);
  const worlds = worldsOf(dataDir, "a");
  expect(await finishedFor(worlds, "order", "an order")).toMatchObject({
    world: WORLD,
  });
  expect(await finishedFor(worlds, "order", "another")).toBeUndefined();
  expect(
    await finishedFor(worldsOf(dataDir, "b"), "code", "a graph"),
  ).toBeUndefined();
  expect(await finishedFor(worlds, "code", "a graph")).toBeDefined();
  await forget(folder);
  expect(await finishedFor(worlds, "order", "an order")).toBeUndefined();
});

it("the world that was opened last is found, but no broken one and none of another version", async () => {
  await worldAt("a", 1, "older");
  await worldAt("a", 2, "newer");
  const worlds = worldsOf(dataDir, "a");
  const last = async (
    ...asked: [version: string, except?: string]
  ): Promise<string | undefined> =>
    (await lastFinished(worlds, ...asked))?.world.name;
  expect(await last("v1")).toBe("newer");
  expect(await last("v1", "newer")).toBe("older");
  expect(await last("v2")).toBeUndefined();
});

it("a project keeps one world", async () => {
  await worldAt("a", 3, "first");
  const other = await worldAt("b", 1);
  const second = await worldAt("a", 2, "second");
  await keepWithin(dataDir, second, 1e6);
  expect(await worldFolders(dataDir)).toEqual([second, other]);
});

it("a world that a page of any running Gaia shows stays", async () => {
  const shown = new Shown();
  const [first, second] = [
    await worldAt("a", 1, "first"),
    await worldAt("a", 2, "second"),
  ];
  const other = await worldAt("b", 1);
  const { pid: ended } = spawnSync(process.execPath, ["--version"]);
  await writeFile(join(await worldAt("c", 1), `shown.${ended}`), "");
  await writeFile(join(other, `shown.${process.ppid}`), "");
  await shown.only(first);
  await shown.add(second);
  await keepWithin(dataDir, second, 1);
  expect(await worldFolders(dataDir)).toEqual([first, second, other]);
  await writeFile(join(second, `shown.${ended}`), "");
  await shown.only(second);
  expect(await readdir(second)).not.toContain(`shown.${ended}`);
  await keepWithin(dataDir, second, 1);
  expect(await worldFolders(dataDir)).toEqual([second, other]);
});

describe("when the disk is short of room", () => {
  it("worlds go that were opened longest ago, but never the one in use", async () => {
    const oldest = await worldAt("a", 1);
    await worldAt("b", 2);
    const newer = await worldAt("c", 3);
    const newest = await worldAt("d", 4);
    await freeBytes(dataDir, dirname(oldest), 1);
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
