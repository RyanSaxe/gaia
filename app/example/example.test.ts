import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { tidy } from "../builder/build.ts";
import type { ToBuilder } from "../builder/protocol.ts";
import { noteFinished } from "../builder/worlds.ts";
import { createBuilderClient } from "../world-service/builder-client.ts";
import { filesJudged } from "../world-service/judging.ts";
import { PaintedPage } from "../world-service/painted-world.ts";
import type { Planner } from "../world-service/planner.ts";
import type { ToRenderer } from "../world-service/protocol.ts";
import { type CodeFile, unpackCode } from "../world-service/project-code.ts";
import { worldsOf } from "../world-service/world-files.ts";
import { checkMade, nameMade, noteMade } from "./made.ts";
import { openExample } from "./open.ts";
import { readExample } from "./read.ts";

const PROJECT = "tiny";
const judged = (quality: number): unknown => ({ value: { quality } });
const FILES = { sky: "sky.bin.gz", land: ["first.0.bin.gz"] };

let scratch = "";
let folder = "";
let dataDir = "";
beforeEach(async () => {
  scratch = await mkdtemp(join(tmpdir(), "gaia-example-"));
  folder = join(scratch, "app");
  dataDir = join(scratch, "data");
  await writeCode();
});
afterEach(() => rm(scratch, { recursive: true }));

/** Writes an example of two files. The first one was judged for another world. */
async function writeCode(answers: Record<string, unknown> = {}): Promise<void> {
  const nodes = ["a.ts", "b.ts"].map((path) => ({
    kind: "file",
    id: `file:${path}`,
    path,
    ...(path === "a.ts" && { judged: judged(0.1) }),
  }));
  const graph = { projectId: PROJECT, name: "tiny", nodes, edges: [] };
  await mkdir(folder, { recursive: true });
  await writeFile(join(folder, "graph.json"), JSON.stringify(graph));
  await writeFile(
    join(folder, "code.txt"),
    "=== a.ts ===\nfirst\n=== b.ts ===\nsecond\n",
  );
  const all = { judged: {}, says: {}, ...answers };
  await writeFile(join(folder, "answers.json"), JSON.stringify(all));
}

/** Puts a finished world into the example, as packaging does. */
async function ship(name = "w1"): Promise<string> {
  const world = join(worldsOf(folder, PROJECT), name);
  await mkdir(world, { recursive: true });
  for (const file of [FILES.sky, ...FILES.land]) {
    await writeFile(join(world, file), "painted");
  }
  const ordered = { version: "another computer's", order: "none" };
  await noteFinished(world, ordered, { name, ...FILES });
  return world;
}

const PLANNER: Planner = {
  nextRound: () => Promise.resolve([]),
  judgedSoFar: () => Promise.resolve({ used: {}, open: [] }),
  close: (): void => {},
};

/** Opens the example, with a builder that finds nothing and builds `w2`, and that tidies up like the real one. Tells what the page and the builder heard. */
async function visit(project?: string): Promise<{
  readonly page: PaintedPage;
  readonly told: readonly ToRenderer[];
  readonly asked: readonly ToBuilder["type"][];
}> {
  const told: ToRenderer[] = [];
  const asked: ToBuilder["type"][] = [];
  const builder = createBuilderClient();
  builder.connect((message) => {
    asked.push(message.type);
    if (message.type === "find") {
      builder.receive({ type: "found", id: message.id, world: null });
    }
    if (message.type === "shown") {
      void tidy(dataDir, join(message.worlds, message.name));
    }
    if (message.type !== "build") return;
    const world = { name: "w2", ...FILES };
    void mkdir(join(message.worlds, "w2"), { recursive: true }).then(() =>
      builder.receive({ type: "built", id: message.id, world }),
    );
  });
  const tell = (message: ToRenderer): void => void told.push(message);
  const page = new PaintedPage({
    ...(await openExample(folder, { builder, tell })),
    planner: (): Planner => PLANNER,
    ready: (): Promise<void> => Promise.resolve(),
    root: "gaia:example",
    dataDir,
    project,
    opened: (): void => {},
    failed: (why): void => expect.fail(why),
  });
  await page.open();
  return { page, told, asked };
}

const worldIn = (
  told: readonly ToRenderer[],
): Extract<ToRenderer, { type: "world.built" }>["world"] | undefined =>
  told.findLast((message) => message.type === "world.built")?.world;

const filesIn = (told: readonly ToRenderer[]): readonly CodeFile[] => {
  const code = told.find((message) => message.type === "world.code")?.code;
  return unpackCode(code ?? new Uint8Array()).files;
};

describe("the example that comes with the app", () => {
  it("is shown as it lies there, and nothing is built for it", async () => {
    await ship();
    const { told, asked } = await visit();
    expect(worldIn(told)).toMatchObject({
      world: "w1",
      files: { sky: "gaia-world://files/tiny/w1/sky.bin.gz" },
    });
    expect(asked).toEqual(["shown"]);
    expect(filesIn(told)).toMatchObject([
      { path: "a.ts", text: "first", quality: null },
      { path: "b.ts", text: "second", quality: null },
    ]);
  });

  it("opens like the first time when somebody comes back", async () => {
    await ship();
    const first = await visit();
    await first.page.hear({ type: "world.shown", world: "w1" });
    const { told, asked } = await visit(PROJECT);
    expect(worldIn(told)).toEqual(worldIn(first.told));
    expect(filesIn(told)).toEqual(filesIn(first.told));
    expect(asked).not.toContain("build");
  });

  it("keeps what the page makes of it in the app data, and only of the world that is shown", async () => {
    const shipped = await ship();
    const bytes = Uint8Array.of(1);
    const map = { type: "world.picture", name: "mapwide", bytes } as const;
    const { page } = await visit();
    await page.hear({ ...map, world: "w1" });
    expect(worldIn((await visit()).told)?.pictures).toEqual({
      mapwide: "gaia-world://files/tiny/w1/picture.mapwide",
    });
    expect(existsSync(join(shipped, "picture.mapwide"))).toBe(false);
    // A newer app comes with another world.
    await rm(shipped, { recursive: true });
    await ship("w3");
    expect(worldIn((await visit()).told)).toMatchObject({
      world: "w3",
      pictures: {},
    });
    const older = join(worldsOf(dataDir, PROJECT), "w1");
    await vi.waitFor(() => expect(existsSync(older)).toBe(false));
  });

  it.each([
    ["there is none, as from source", (): Promise<void> => Promise.resolve()],
    [
      "one of its files was cut short",
      async (): Promise<void> => {
        await writeFile(join(await ship(), "sky.bin.gz"), "");
      },
    ],
  ])("is built like any world when %s", async (_, prepare) => {
    await prepare();
    const { told, asked } = await visit();
    expect(worldIn(told)?.world).toBe("w2");
    expect(asked).toContain("build");
  });

  it("is built anew when the page can't read it", async () => {
    await ship();
    const { page, told } = await visit();
    const file = worldIn(told)?.files.sky ?? "";
    await page.hear({ type: "world.broken", file, isShown: false });
    expect(worldIn(told)?.world).toBe("w2");
  });

  it("shows what Jev judged of it, and offers no limit for him", async () => {
    await ship();
    await writeCode({ judged: { "file:b.ts": judged(0.9) } });
    const { told } = await visit();
    expect(filesIn(told)).toMatchObject([{ quality: null }, { quality: 0.9 }]);
    expect(told.map(({ type }) => type)).not.toContain("world.jev");
  });

  it("begins where its folder says, if it says so", async () => {
    const builder = createBuilderClient();
    const open = (): ReturnType<typeof openExample> =>
      openExample(folder, { builder, tell: (): void => {} });
    expect((await open()).start).toBeUndefined();
    const start = { x: 1, z: 2, yaw: 3 };
    const file = join(folder, "start.json");
    await writeFile(file, JSON.stringify({ ...start, sees: [] }));
    expect((await open()).start).toEqual({ ...start, pitch: 0 });
  });

  it("isn't opened with judgments of other code", async () => {
    await writeCode({ judged: { "file:gone.ts": judged(0.9) } });
    await expect(readExample(folder)).rejects.toThrow("file:gone.ts");
  });
});

it("comes with answers that judge every file", async () => {
  const { graph } = await readExample(import.meta.dirname);
  const { files, of } = filesJudged(graph);
  expect(files).toBe(of);
});

describe("packaging", () => {
  let source = "";
  let bundle = "";
  const madeOf = (): Parameters<typeof checkMade>[1] => ({
    source,
    builder: pathToFileURL(bundle),
  });
  beforeEach(async () => {
    source = join(scratch, "source");
    await mkdir(source);
    for (const file of ["graph.json", "code.txt", "answers.json"]) {
      await writeFile(join(source, file), await readFile(join(folder, file)));
    }
    bundle = join(scratch, "builder.js");
    await writeFile(bundle, "one();");
    await ship();
    await noteMade(folder, await nameMade(madeOf()));
  });

  it("takes an example that belongs to the app", async () => {
    // Git may end lines in another way on Windows.
    const code = await readFile(join(source, "code.txt"), "utf8");
    await writeFile(join(source, "code.txt"), code.replaceAll("\n", "\r\n"));
    await expect(checkMade(folder, madeOf())).resolves.toBeUndefined();
  });

  it.each([
    ["there is none", (): Promise<void> => rm(folder, { recursive: true })],
    [
      "it has no world",
      (): Promise<void> => rm(join(folder, "projects"), { recursive: true }),
    ],
    [
      "a file of its world is missing",
      (): Promise<void> =>
        rm(join(worldsOf(folder, PROJECT), "w1", "sky.bin.gz")),
    ],
    [
      "the builder is another",
      (): Promise<void> => writeFile(bundle, "two();"),
    ],
    [
      "the code it came with is another",
      (): Promise<void> => writeCode({ judged: { "file:a.ts": judged(1) } }),
    ],
    [
      "its code is another",
      (): Promise<void> => writeFile(join(source, "code.txt"), "=== a.ts ==="),
    ],
  ])("stops when %s", async (_, change) => {
    await change();
    await expect(checkMade(folder, madeOf())).rejects.toThrow("pnpm example");
  });
});
