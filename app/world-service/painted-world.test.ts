import { mkdir, mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { EngineClient, JevStop } from "@gaia/schema";
import { setTimeout as sleep } from "node:timers/promises";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ToBuilder } from "../builder/protocol.ts";
import { createBuilderClient } from "./builder-client.ts";
import { COMMIT_EVERY_MS } from "./commits.ts";
import { type PaintedOptions, PaintedPage } from "./painted-world.ts";
import type { Planner } from "./planner.ts";
import { packCode, unpackCode } from "./project-code.ts";
import type { PaintedWorld, ToRenderer } from "./protocol.ts";
import type { Why } from "./unbuilt.ts";
import { codeIn as codeKeptIn, keepCode } from "./world-code.ts";
import { worldFileAt, worldsOf } from "./world-files.ts";

let dataDir = "";
beforeEach(async () => {
  dataDir = await mkdtemp(join(tmpdir(), "gaia-page-"));
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
});
afterEach(async () => {
  vi.useRealTimers();
  // The page may still be keeping the code of its last world there.
  await rm(dataDir, { recursive: true, maxRetries: 5 });
});

/** Finds nothing left to ask. */
const PLANNER: Planner = {
  nextRound: () => Promise.resolve([]),
  judgedSoFar: () => Promise.resolve({ used: {}, open: [] }),
  close: (): void => {},
};

const STANDING = { x: 1, z: 2, yaw: 3, pitch: 0 };

interface Settings extends Partial<Pick<PaintedOptions, "project" | "start">> {
  readonly isSlow?: boolean;
  readonly isThere?: boolean;
  readonly isEmpty?: boolean;
  /** The world that the builder finds there from the last visit. */
  readonly last?: string;
  /** The project whose code lies in the folder. */
  readonly owner?: string;
  readonly quality?: number | null;
  readonly hasKey?: boolean;
  /** So often nobody can be reached. */
  readonly offline?: number;
  /** Why not. */
  readonly stopped?: JevStop;
  /** Whether the project's store can't be read. */
  readonly isStoreBroken?: boolean;
}

/** A page whose builder makes an empty world at once, and what both were told. A commit's first letter names the world that comes of it. */
function pageOf({
  isSlow = false,
  isThere = false,
  isEmpty = false,
  last,
  owner = "p1",
  quality = null,
  hasKey = false,
  offline = 0,
  isStoreBroken,
  stopped,
  ...own
}: Settings = {}): {
  readonly page: PaintedPage;
  readonly commit: (commit: string) => Promise<void>;
  readonly told: ToRenderer[];
  readonly ordered: ToBuilder[];
  /** What was ordered when a sky was to be painted ahead, by how much there was. */
  readonly skies: number[];
  /** How often the code was read. */
  readonly reads: () => number;
  /** Whether somebody waited for the code, each time it was read. */
  readonly awaited: unknown[];
  readonly opened: (string | undefined)[];
  readonly failed: Why[];
  /** How often Jev was asked to judge something. */
  readonly asked: () => number;
} {
  const told: ToRenderer[] = [];
  const ordered: ToBuilder[] = [];
  const skies: number[] = [];
  const opened: (string | undefined)[] = [];
  const failed: Why[] = [];
  let asked = 0;
  let commit = "w1";
  const file = {
    kind: "file",
    id: "file:a.ts",
    path: "a.ts",
    judged: { value: { importance: null, quality } },
  };
  const nodes = isEmpty ? [] : [file];
  const graph = { projectId: owner, name: "code", nodes, edges: [] };
  let reads = 0;
  const awaited: unknown[] = [];
  /** An engine with an answer to everything about each commit, or without a key for Jev. */
  const answers: Readonly<Record<string, () => unknown>> = {
    "project.graph": () => {
      reads++;
      return { ...graph, commit };
    },
    "project.brief": () => undefined,
    "project.commit": () => ({ commit: commit === "" ? null : commit }),
    "project.texts": () => ({ texts: { "a.ts": `as of ${commit}` } }),
    "store.get": () => {
      if (isStoreBroken === true) throw new Error("no store");
      return null;
    },
    "store.read": () => ({ records: {} }),
    "jev.status": () => ({ key: hasKey, live: hasKey }),
    "jev.batch": () => ({ responses: [], spentUsd: 0 }),
    "jev.estimate": () => ({ mostUsd: 0 }),
    "understanding.next": () => {
      asked++;
      return asked > offline
        ? { sent: 1, failed: 0, left: 0, settled: [], stopped: null }
        : {
            sent: 0,
            failed: 1,
            left: 1,
            settled: [],
            stopped: stopped ?? "offline",
          };
    },
  };
  const engine = {
    call: async (method: string, params: object): Promise<unknown> => {
      if ("isAwaited" in params) awaited.push(params.isAwaited);
      return answers[method]?.();
    },
  } as unknown as EngineClient;
  const files = { sky: "sky.bin.gz", land: ["land.0.bin.gz"] };
  const builder = createBuilderClient();
  /** Tells of a finished world, if there is one. */
  const look = (
    message: Extract<ToBuilder, { type: "find" | "last" }>,
  ): void => {
    const found = isThere ? "w0" : undefined;
    const name = message.type === "find" ? found : last;
    const isBroken = message.type === "last" && message.except === name;
    const world = name && !isBroken ? { name, ...files } : null;
    builder.receive({ type: "found", id: message.id, world });
  };
  const build = (message: Extract<ToBuilder, { type: "build" }>): void => {
    const { id, worlds } = message;
    // Nothing can be built of a commit that begins with this.
    if (message.world.graph.commit?.startsWith("no") === true) {
      builder.receive({ type: "failed", id, message: "none", why: "room" });
      return;
    }
    const world = {
      name: message.world.graph.commit?.slice(0, 2) ?? "",
      ...files,
    };
    void mkdir(join(worlds, world.name), { recursive: true }).then(() =>
      builder.receive({ type: "built", id, world }),
    );
  };
  builder.connect((message) => {
    // Whether a world is there is asked before each build.
    if (message.type === "find" || message.type === "last") {
      look(message);
      return;
    }
    if (message.type === "sky") {
      skies.push(ordered.length);
      return;
    }
    ordered.push(message);
    if (message.type === "cancel") {
      builder.receive({ type: "cancelled", id: message.id });
    }
    if (message.type === "build" && !isSlow) build(message);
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
    project: undefined,
    ...own,
    failed: (why): void => void failed.push(why),
    tell,
  });
  const commits = async (next: string): Promise<void> => {
    commit = next;
    await vi.advanceTimersByTimeAsync(COMMIT_EVERY_MS);
    // Only intervals are faked. The builder's folder comes from the real disk.
    await sleep(50);
  };
  return {
    page,
    told,
    ordered,
    skies,
    reads: (): number => reads,
    awaited,
    opened,
    failed,
    commit: commits,
    asked: () => asked,
  };
}

const builtIn = (told: readonly ToRenderer[]): PaintedWorld[] =>
  told.flatMap((message) =>
    message.type === "world.built" ? [message.world] : [],
  );

/** Waits until the page was told of a world, however long the disk takes. */
const arrival = (told: readonly ToRenderer[], world: string): Promise<void> =>
  vi.waitFor(() => expect(builtIn(told).at(-1)?.world).toBe(world), {
    timeout: 10_000,
  });

/** Keeps the world "w0" of the project "p1" with some old code. */
async function keepOld(commit: string): Promise<void> {
  const folder = join(worldsOf(dataDir, "p1"), "w0");
  await mkdir(folder, { recursive: true });
  const old = packCode({
    files: [
      { path: "a.ts", text: "old", weight: 1, quality: 1, importance: 1 },
    ],
    definitions: [],
    links: [],
  });
  await keepCode(folder, { name: "code", commit }, old);
}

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
    { world: "w1", files: { sky }, pictures: {} },
  ]);
  expect(builtIn(told)[0]?.standing).toBeUndefined();
  const bytes = Uint8Array.of(1);
  await page.hear({ type: "world.picture", world: "w1", name: "map", bytes });
  await page.open();
  expect(builtIn(told)[1]?.pictures).toEqual({
    map: "gaia-world://files/p1/w1/picture.map",
  });
});

it("somebody who has never been there begins where they are told to, and later where they stood", async () => {
  const start = { x: 5, z: 6, yaw: 0, pitch: 0 };
  const { page, told } = pageOf({ start });
  await page.open();
  expect(builtIn(told)[0]?.standing).toEqual(start);
  await page.hear({ type: "world.standing", standing: STANDING });
  await page.open();
  expect(builtIn(told)[1]?.standing).toEqual(STANDING);
});

it("somebody comes back to the place they told last, however quickly they told it", async () => {
  const first = pageOf();
  await first.page.open();
  const places = Array.from({ length: 20 }, (_, x) => ({ ...STANDING, x }));
  for (const standing of places) {
    void first.page.hear({ type: "world.standing", standing });
  }
  const nowhere = { ...STANDING, x: Number.NaN };
  void first.page.hear({ type: "world.standing", standing: nowhere });
  first.page.close();
  const { page, told } = pageOf({ project: "p1" });
  await page.open();
  expect(builtIn(told)[0]?.standing).toEqual(places.at(-1));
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
  await arrival(told, "w2");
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

it("a page hears of the view of the last visit, and where that ended, before its world is read", async () => {
  const first = pageOf();
  await first.page.open();
  const name = "lastview";
  const bytes = Uint8Array.of(7);
  await first.page.hear({ type: "world.picture", world: "w1", name, bytes });
  await first.page.hear({ type: "world.standing", standing: STANDING });
  expect(first.told.map(({ type }) => type)).not.toContain("world.remembered");
  const { page, told } = pageOf({ project: "p1" });
  await page.open();
  const [remembered] = told;
  if (remembered?.type !== "world.remembered") throw new Error("Not told.");
  expect(remembered.standing).toEqual(STANDING);
  const file = worldFileAt(dataDir, remembered.view) ?? "";
  expect([...(await readFile(file))]).toEqual([7]);
});

it("the sky is painted before a world is ordered, but only while somebody waits for it", async () => {
  const { page, told, ordered, skies, commit } = pageOf();
  await page.open();
  expect(skies).toEqual([0]);
  await page.hear({ type: "world.shown", world: "w1" });
  await commit("w2");
  await arrival(told, "w2");
  expect(ordered.at(-1)).toMatchObject({ type: "build", inBackground: true });
  expect(skies).toEqual([0]);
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
  await arrival(told, "w2");
});

it("a broken world that nobody can walk in is built anew once, and then it has failed", async () => {
  const { page, told, ordered, failed } = pageOf();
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
  expect(failed).toEqual(["build"]);
});

it("a page hears why no world came of the code when there is no older one", async () => {
  const empty = pageOf({ isEmpty: true });
  await empty.page.open();
  expect(empty.failed).toEqual(["empty"]);
  const full = pageOf();
  await full.commit("no room");
  await full.page.open();
  expect(full.failed).toEqual(["room"]);
  expect(builtIn(full.told)).toEqual([]);
});

it("a page gets the last world with its own code when none can be built, and that of the next commit", async () => {
  const { page, told, opened, failed, commit } = pageOf({ last: "w0" });
  await keepOld("c0");
  await commit("no room");
  await page.open();
  expect(failed).toEqual([]);
  expect(builtIn(told).map(({ world }) => world)).toEqual(["w0"]);
  expect(codeIn(told).at(-1)).toBe("old");
  expect(opened).toEqual(["c0"]);
  await commit("w2");
  await arrival(told, "w2");
  expect((await codeKeptIn(join(worldsOf(dataDir, "p1"), "w2")))?.commit).toBe(
    "w2",
  );
});

it("a page whose older world is broken as well goes back to the start", async () => {
  const { page, told, failed, commit } = pageOf({ last: "w0" });
  const folder = join(worldsOf(dataDir, "p1"), "w0");
  await mkdir(folder, { recursive: true });
  const code = packCode({ files: [], definitions: [], links: [] });
  await keepCode(folder, { name: "code" }, code);
  await commit("no room");
  await page.open();
  const file = builtIn(told)[0]?.files.sky ?? "";
  await page.hear({ type: "world.broken", file, isShown: false });
  expect(failed).toEqual(["build"]);
});

it("a page that is gone stops its build and hears nothing more", async () => {
  const { page, told, ordered, opened } = pageOf({ isSlow: true });
  const opening = page.open();
  await vi.waitFor(() => expect(ordered).toHaveLength(1), { timeout: 10_000 });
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
  await arrival(told, "w2");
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
  await arrival(told, "w3");
  page.close();
  const count = ordered.length;
  await commit("w4");
  expect(ordered).toHaveLength(count);
});

it("Jev is not asked about every one of many commits, and about the last one in the end", async () => {
  vi.useFakeTimers({
    toFake: [
      "setInterval",
      "clearInterval",
      "setTimeout",
      "clearTimeout",
      "Date",
    ],
  });
  const { page, ordered, asked, commit } = pageOf({ hasKey: true });
  await page.open();
  expect(asked()).toBe(1);
  // The first may be asked about at once. The others come within a minute.
  for (const next of ["w1 b", "w1 c", "w1 d"]) {
    // oxlint-disable-next-line no-await-in-loop -- one commit comes after the other
    await commit(next);
  }
  expect(asked()).toBe(2);
  expect(ordered).toHaveLength(4);
  await vi.advanceTimersByTimeAsync(2 * 60_000);
  await sleep(50);
  expect(asked()).toBe(3);
  await vi.advanceTimersByTimeAsync(60 * 60_000);
  await sleep(50);
  expect(asked()).toBe(3);
});

it.each(["offline", "credit"] as const)(
  "Jev is asked again behind the person after a stop for %s, and then no more",
  async (stopped) => {
    vi.useFakeTimers({
      toFake: [
        "setInterval",
        "clearInterval",
        "setTimeout",
        "clearTimeout",
        "Date",
      ],
    });
    const { page, ordered, asked } = pageOf({
      hasKey: true,
      offline: 2,
      stopped,
    });
    await page.open();
    expect(asked()).toBe(1);
    const after = async (minutes: number): Promise<number> => {
      await vi.advanceTimersByTimeAsync(minutes * 60_000);
      await sleep(50);
      return asked();
    };
    expect(await after(1)).toBe(2);
    expect(await after(1)).toBe(2);
    expect(await after(1)).toBe(3);
    expect(await after(60)).toBe(3);
    expect(ordered.at(-1)).toMatchObject({ type: "build", inBackground: true });
  },
);

it("a world whose code was judged completely comes without judging or building", async () => {
  const { page, told, ordered } = pageOf({ isThere: true });
  await mkdir(join(worldsOf(dataDir, "p1"), "w0"), { recursive: true });
  await page.open();
  expect(builtIn(told).map(({ world }) => world)).toEqual(["w0"]);
  expect(ordered).toEqual([]);
});

it("a known world opens before its code is read, and the next one comes from behind", async () => {
  await keepOld("c0");
  const { page, told, ordered, reads, opened } = pageOf({
    project: "p1",
    last: "w0",
  });
  await page.open();
  expect(builtIn(told).map(({ world }) => world)).toEqual(["w0"]);
  expect(codeIn(told)).toEqual(["old"]);
  expect(opened).toEqual(["c0"]);
  await sleep(50);
  expect(reads()).toBe(0);
  await page.hear({ type: "world.shown", world: "w0" });
  await arrival(told, "w1");
  expect(reads()).toBe(1);
  expect(ordered.at(-1)).toMatchObject({ type: "build", inBackground: true });
  expect(told.map(({ type }) => type)).not.toContain("world.progress");
  await vi.waitFor(() => expect(codeIn(told)).toEqual(["old", "as of w1"]));
});

it("the engine is asked for speed only while somebody waits for a world", async () => {
  const { page, told, awaited, commit } = pageOf();
  await page.open();
  expect(awaited).toEqual([true, true]);
  await page.hear({ type: "world.shown", world: "w1" });
  await commit("w2");
  await arrival(told, "w2");
  expect(awaited).toEqual([true, true, false, false]);
});

it("a known world comes only once when its limit for Jev can't be read", async () => {
  await keepOld("c0");
  const { page, told } = pageOf({
    project: "p1",
    last: "w0",
    isStoreBroken: true,
  });
  await page.open();
  expect(builtIn(told).map(({ world }) => world)).toEqual(["w0"]);
});

it("a known world of the same code stays, and its code comes again only if Jev judged more of it", async () => {
  await pageOf().page.open();
  const folder = join(worldsOf(dataDir, "p1"), "w1");
  const patient = { timeout: 10_000 };
  const quality = async (): Promise<number | null | undefined> => {
    const kept = await codeKeptIn(folder);
    return kept && unpackCode(kept.code).files[0]?.quality;
  };
  await vi.waitFor(async () => expect(await quality()).toBeNull(), patient);
  /** Comes back after Jev has judged so much. */
  const visit = async (judged: number | null): Promise<ToRenderer[]> => {
    const { page, told, reads } = pageOf({
      project: "p1",
      last: "w1",
      quality: judged,
    });
    await page.open();
    await page.hear({ type: "world.shown", world: "w1" });
    await vi.waitFor(async () => {
      expect(reads()).toBe(1);
      expect(await quality()).toBe(judged);
    }, patient);
    await sleep(50);
    expect(builtIn(told).map(({ world }) => world)).toEqual(["w1"]);
    page.close();
    return told;
  };
  expect(codeIn(await visit(null))).toHaveLength(1);
  expect(codeIn(await visit(0.5))).toHaveLength(2);
  // What he judged is there at once from then on.
  expect(codeIn(await visit(0.5))).toHaveLength(1);
});

it("a page that shows its first world late keeps the next one that came meanwhile", async () => {
  const { page, told, ordered, commit } = pageOf();
  await page.open();
  await commit("w2");
  await arrival(told, "w2");
  await page.hear({ type: "world.shown", world: "w1" });
  expect(ordered.map(({ type }) => type)).not.toContain("shown");
  await page.hear({ type: "world.shown", world: "w2" });
  expect(ordered.at(-1)).toMatchObject({ type: "shown", name: "w2" });
});

it("a folder without a commit is read before its world opens", async () => {
  await keepOld("c0");
  const { page, told, reads, commit } = pageOf({ project: "p1", last: "w0" });
  await commit("");
  await page.open();
  expect(reads()).toBe(1);
  expect(builtIn(told).map(({ world }) => world)).toEqual([""]);
});

it("a known world that is broken before anybody saw it is built once", async () => {
  await keepOld("w0");
  const { page, told, ordered, reads } = pageOf({ project: "p1", last: "w0" });
  await page.open();
  const file = builtIn(told)[0]?.files.sky ?? "";
  await page.hear({ type: "world.broken", file, isShown: false });
  await arrival(told, "w1");
  await page.hear({ type: "world.shown", world: "w1" });
  await sleep(50);
  expect(reads()).toBe(1);
  expect(ordered.filter(({ type }) => type === "build")).toMatchObject([
    { broken: "w0" },
  ]);
});

it("what a page says of its world stays with that project when the folder has another one by now", async () => {
  await keepOld("c0");
  const { page, told, ordered } = pageOf({
    project: "p1",
    last: "w0",
    owner: "p2",
  });
  await page.open();
  await page.hear({ type: "world.shown", world: "w0" });
  await arrival(told, "w1");
  const bytes = Uint8Array.of(7);
  const picture = { type: "world.picture", name: "lastview", bytes } as const;
  await page.hear({ ...picture, world: "w0" });
  await page.hear({ type: "world.standing", standing: STANDING });
  await page.hear({ type: "world.shown", world: "w1" });
  await page.hear({
    type: "world.standing",
    standing: { ...STANDING, x: 9 },
  });
  const shown = ordered.filter(({ type }) => type === "shown");
  expect(shown).toMatchObject([
    { worlds: worldsOf(dataDir, "p1"), name: "w0" },
    { worlds: worldsOf(dataDir, "p2"), name: "w1" },
  ]);
  const again = pageOf({ project: "p1", last: "w0" });
  await again.page.open();
  expect(again.told[0]?.type).toBe("world.remembered");
  expect(builtIn(again.told)[0]?.standing).toEqual(STANDING);
});
