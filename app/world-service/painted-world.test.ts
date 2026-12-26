import { mkdir, mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { EngineClient } from "@gaia/schema";
import { setTimeout as sleep } from "node:timers/promises";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ToBuilder } from "../builder/protocol.ts";
import { createBuilderClient } from "./builder-client.ts";
import { COMMIT_EVERY_MS } from "./commits.ts";
import { PaintedPage } from "./painted-world.ts";
import type { Planner } from "./planner.ts";
import { unpackCode } from "./project-code.ts";
import type { PaintedWorld, Standing, ToRenderer } from "./protocol.ts";
import { worldFileAt, worldsOf } from "./world-files.ts";

let dataDir = "";
beforeEach(async () => {
  dataDir = await mkdtemp(join(tmpdir(), "gaia-page-"));
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
});
afterEach(async () => {
  vi.useRealTimers();
  await rm(dataDir, { recursive: true });
});

/** Finds nothing left to ask. */
const PLANNER: Planner = {
  nextRound: () => Promise.resolve([]),
  judgedSoFar: () => Promise.resolve({ used: {}, open: [] }),
  close: (): void => {},
};

const STANDING = { x: 1, z: 2, yaw: 3, pitch: 0 };

/** A page whose builder makes an empty world at once, and what both were told. A commit's first letter names the world that comes of it. */
function pageOf({ isSlow = false, isThere = false } = {}): {
  readonly page: PaintedPage;
  readonly commit: (commit: string) => Promise<void>;
  readonly told: ToRenderer[];
  readonly ordered: ToBuilder[];
  readonly opened: (string | undefined)[];
} {
  const told: ToRenderer[] = [];
  const ordered: ToBuilder[] = [];
  const opened: (string | undefined)[] = [];
  let commit = "w1";
  const nodes = [{ kind: "file", id: "file:a.ts", path: "a.ts" }];
  const graph = { projectId: "p1", name: "code", nodes, edges: [] };
  /** An engine without a key for Jev. */
  const answers: Readonly<Record<string, () => unknown>> = {
    "project.graph": () => ({ ...graph, commit }),
    "project.commit": () => ({ commit }),
    "project.texts": () => ({ texts: { "a.ts": `as of ${commit}` } }),
    "store.get": () => null,
    "store.read": () => ({ records: {} }),
    "jev.status": () => ({ key: false, live: false }),
    "jev.batch": () => ({ responses: [], spentUsd: 0 }),
  };
  const engine = {
    call: (method: string): Promise<unknown> =>
      Promise.resolve(answers[method]?.()),
  } as unknown as EngineClient;
  const files = { sky: "sky.bin.gz", land: ["land.0.bin.gz"] };
  const builder = createBuilderClient();
  builder.connect((message) => {
    // Whether a world is there is asked before each build.
    if (message.type !== "find") ordered.push(message);
    if (message.type === "find") {
      builder.receive({
        type: "found",
        id: message.id,
        world: isThere ? { name: "w0", ...files } : null,
      });
    }
    if (message.type === "cancel") {
      builder.receive({ type: "cancelled", id: message.id });
    }
    if (message.type !== "build" || isSlow) return;
    const { id, worlds } = message;
    const world = {
      name: message.world.graph.commit?.slice(0, 2) ?? "",
      ...files,
    };
    void mkdir(join(worlds, world.name), { recursive: true }).then(() =>
      builder.receive({ type: "built", id, world }),
    );
  });
  const tell = (message: ToRenderer): void => void told.push(message);
  const page = new PaintedPage({
    engine,
    builder,
    planner: (): Planner => PLANNER,
    ready: (): Promise<void> => Promise.resolve(),
    root: "/code",
    dataDir,
    opened: ({ commit: at }): void => void opened.push(at),
    standing: (): Promise<Standing> => Promise.resolve(STANDING),
    tell,
  });
  const commits = async (next: string): Promise<void> => {
    commit = next;
    await vi.advanceTimersByTimeAsync(COMMIT_EVERY_MS);
    // Only intervals are faked. The builder's folder comes from the real disk.
    await sleep(50);
  };
  return { page, told, ordered, opened, commit: commits };
}

const builtIn = (told: readonly ToRenderer[]): PaintedWorld[] =>
  told.flatMap((message) =>
    message.type === "world.built" ? [message.world] : [],
  );

const codeIn = (told: readonly ToRenderer[]): (string | null | undefined)[] =>
  told.flatMap((message) =>
    message.type === "world.code"
      ? [unpackCode(message.code).files[0]?.text]
      : [],
  );

it("a page gets its world, and later the pictures it has made of it", async () => {
  const { page, told } = pageOf();
  await page.open();
  const sky = "gaia-world://files/p1/w1/sky.bin.gz";
  expect(builtIn(told)).toMatchObject([
    { world: "w1", files: { sky }, pictures: {}, standing: STANDING },
  ]);
  const bytes = Uint8Array.of(1);
  await page.hear({ type: "world.picture", world: "w1", name: "map", bytes });
  await page.open();
  expect(builtIn(told)[1]?.pictures).toEqual({
    map: "gaia-world://files/p1/w1/picture.map",
  });
});

it("the painting for the wall and the side of a map outlive their world, and the next ones take their place", async () => {
  const { page, told, commit } = pageOf();
  await page.open();
  const keep = (world: string, name: string, byte: number): Promise<void> =>
    page.hear({
      type: "world.picture",
      world,
      name,
      bytes: Uint8Array.of(byte),
    });
  await keep("w1", "sidewide", 7);
  await keep("w1", "wallwide", 1);
  await commit("w2");
  const first = builtIn(told).at(-1)?.pictures.wallwide ?? "";
  const path = worldFileAt(dataDir, first) ?? "";
  expect([...(await readFile(path))]).toEqual([1]);
  await keep("w2", "walltall", 2);
  await page.open();
  const pictures = builtIn(told).at(-1)?.pictures ?? {};
  expect(Object.keys(pictures).toSorted()).toEqual(["sidewide", "walltall"]);
  const second = pictures.walltall ?? "";
  expect([...(await readFile(worldFileAt(dataDir, second) ?? ""))]).toEqual([
    2,
  ]);
  expect(await readdir(dirname(path))).toHaveLength(2);
});

it("a world that broke while somebody walks is mended behind them, once", async () => {
  const { page, told, ordered, commit } = pageOf();
  await page.open();
  const file = builtIn(told)[0]?.files.land[0] ?? "";
  const broken = { type: "world.broken", file, isShown: true } as const;
  await Promise.all([page.hear(broken), page.hear(broken)]);
  expect(ordered[1]).toMatchObject({ broken: "w1", inBackground: true });
  expect(builtIn(told).map(({ world }) => world)).toEqual(["w1", "w1"]);
  await page.hear(broken);
  expect(ordered).toHaveLength(2);
  expect(told.map(({ type }) => type)).not.toContain("world.failed");
  // Commits are followed as before.
  await commit("w2");
  expect(builtIn(told).at(-1)?.world).toBe("w2");
});

it("a broken world that nobody can walk in is built anew once, and then it has failed", async () => {
  const { page, told, ordered } = pageOf();
  await page.open();
  const file = builtIn(told)[0]?.files.sky ?? "";
  const broken = { type: "world.broken", file, isShown: false } as const;
  await Promise.all([page.hear(broken), page.hear(broken)]);
  expect(ordered[1]).toMatchObject({
    worlds: worldsOf(dataDir, "p1"),
    broken: "w1",
  });
  expect(builtIn(told)).toHaveLength(2);
  await page.hear(broken);
  expect(ordered).toHaveLength(2);
  expect(told.at(-1)).toMatchObject({ type: "world.failed" });
});

it("a page that is gone stops its build and hears nothing more", async () => {
  const { page, told, ordered, opened } = pageOf({ isSlow: true });
  const opening = page.open();
  await sleep(10);
  page.close();
  await opening;
  expect(opened).toEqual([]);
  expect(ordered.map(({ type }) => type)).toEqual(["build", "cancel"]);
  expect(told.map(({ type }) => type)).not.toContain("world.failed");
  expect(builtIn(told)).toEqual([]);
});

it("a page gets the world of a new commit only if it looks different, and says when it shows it", async () => {
  const { page, told, ordered, opened, commit } = pageOf();
  await page.open();
  await commit("w1 again");
  expect(opened).toEqual(["w1", "w1 again"]);
  expect(ordered.at(-1)).toMatchObject({ type: "build", inBackground: true });
  expect(builtIn(told)).toHaveLength(1);
  expect(codeIn(told)).toEqual(["as of w1", "as of w1 again"]);
  await commit("w2");
  expect(builtIn(told).map(({ world }) => world)).toEqual(["w1", "w2"]);
  // It waits until the page has taken the second one over.
  await commit("w3");
  expect(builtIn(told)).toHaveLength(2);
  await page.hear({ type: "world.shown", world: "w2" });
  expect(ordered).toContainEqual({
    type: "shown",
    worlds: worldsOf(dataDir, "p1"),
    name: "w2",
  });
  await sleep(50);
  expect(builtIn(told).at(-1)?.world).toBe("w3");
  page.close();
  const count = ordered.length;
  await commit("w4");
  expect(ordered).toHaveLength(count);
});

it("a world whose code was judged completely comes without judging or building", async () => {
  const { page, told, ordered } = pageOf({ isThere: true });
  await mkdir(join(worldsOf(dataDir, "p1"), "w0"), { recursive: true });
  await page.open();
  expect(builtIn(told).map(({ world }) => world)).toEqual(["w0"]);
  expect(ordered).toEqual([]);
});
