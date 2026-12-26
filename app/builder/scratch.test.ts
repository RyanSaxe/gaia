import { spawnSync } from "node:child_process";
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { clearLeftovers, replacing, scratchIn } from "./scratch.ts";

let dataDir = "";
beforeEach(async () => {
  dataDir = await mkdtemp(join(tmpdir(), "gaia-scratch-"));
});
afterEach(() => rm(dataDir, { recursive: true }));

/** Builds a world of one file, over whatever is there. */
const build = (name: string, fails = false): Promise<void> =>
  replacing(join(dataDir, "a", "world"), scratchIn(dataDir), async (into) => {
    await writeFile(join(into, name), name);
    if (fails) throw new Error("no world");
  });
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
  it("takes the place of the last one with all its files", async () => {
    await build("one");
    await build("two");
    expect(await filesIn("a/world")).toEqual(["two"]);
    expect(await filesIn(".")).toEqual(["a"]);
  });

  it("brings back the last one that an ended builder had set aside", async () => {
    await build("one");
    await rename(join(dataDir, "a/world"), join(dataDir, "a/world.last"));
    await clearLeftovers(dataDir);
    await expect(build("two", true)).rejects.toThrow("no world");
    expect(await filesIn("a/world")).toEqual(["one"]);
    expect(await filesIn("a")).toEqual(["world"]);
  });

  it("that cannot take its place leaves the last one there", async () => {
    await build("one");
    const lost = replacing(
      join(dataDir, "a", "world"),
      scratchIn(dataDir),
      (fresh) => rm(fresh, { recursive: true }),
    );
    await expect(lost).rejects.toThrow("ENOENT");
    expect(await filesIn("a/world")).toEqual(["one"]);
    expect(await filesIn("a")).toEqual(["world"]);
  });

  it("that fails leaves the last one as it was", async () => {
    await build("one");
    await expect(build("two", true)).rejects.toThrow("no world");
    const file = await readFile(join(dataDir, "a/world/one"), "utf8");
    expect(file).toBe("one");
    expect(await filesIn(".")).toEqual(["a"]);
  });
});
