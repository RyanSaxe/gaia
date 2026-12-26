import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { clearLeftovers, whole } from "./scratch.ts";

let dataDir = "";
beforeEach(async () => {
  dataDir = await mkdtemp(join(tmpdir(), "gaia-scratch-"));
});
afterEach(() => rm(dataDir, { recursive: true }));

/** Builds a world of one file. */
const build = (name: string, fails = false, isThere = false): Promise<void> =>
  whole(
    join(dataDir, "worlds", "a"),
    dataDir,
    async (into) => {
      await writeFile(join(into, name), name);
      if (fails) throw new Error("no world");
    },
    () => Promise.resolve(isThere),
  );
const filesIn = (folder: string): Promise<string[]> =>
  readdir(join(dataDir, folder));

describe("leftovers", () => {
  it("of builders that have ended go, and nothing else", async () => {
    const { pid: ended } = spawnSync(process.execPath, ["--version"]);
    const kept = [`building-${process.ppid}`, "building-site", "projects"];
    const left = [`building-${ended}`, `building-${process.pid}`];
    for (const name of [...kept, ...left]) {
      await mkdir(join(dataDir, name, "deep"), { recursive: true });
    }
    await clearLeftovers(dataDir);
    expect(new Set(await readdir(dataDir))).toEqual(new Set(kept));
  });
});

describe("a new world", () => {
  it("lies in its place with its own files alone", async () => {
    await build("one");
    await build("two");
    expect(await filesIn("worlds/a")).toEqual(["two"]);
    expect(await filesIn(".")).toEqual(["worlds"]);
  });

  it("leaves the same world alone that another Gaia has made meanwhile", async () => {
    await build("one");
    await build("two", false, true);
    expect(await filesIn("worlds/a")).toEqual(["one"]);
    expect(await filesIn(".")).toEqual(["worlds"]);
  });

  it("that fails leaves nothing", async () => {
    await expect(build("one", true)).rejects.toThrow("no world");
    expect(await filesIn(".")).toEqual([]);
  });
});
