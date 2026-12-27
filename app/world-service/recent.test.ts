import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, onTestFinished } from "vitest";
import type { EngineClient } from "@gaia/schema";
import {
  type Paintings,
  RECENT_KEY,
  forgetRecent,
  keepRecent,
  offeredWorlds,
  recentWorlds,
} from "./recent.ts";
import { placeOf } from "../renderer/painted/start/choice.ts";
import { keepPicture } from "./pictures.ts";
import {
  keepLasting,
  lastingPictures,
  paintingsOf,
  takeDown,
} from "./lasting-pictures.ts";
import { worldsOf } from "./world-files.ts";

interface StoreCallParams {
  key?: string;
  root?: string;
  from?: string;
  writes?: { key: string; value: unknown }[];
}

function storeEngine(
  recent?: unknown,
  checkedOut: Record<string, string> = {},
  since: Record<string, number> = {},
): EngineClient {
  const settings = new Map<string, unknown>(
    recent === undefined ? [] : [[RECENT_KEY, recent]],
  );
  const handlers: Record<string, (params: StoreCallParams) => unknown> = {
    "store.get": (params) => {
      const key = params.key ?? "";
      return settings.has(key) ? { value: settings.get(key) } : null;
    },
    "store.put": (params) => {
      for (const w of params.writes ?? []) settings.set(w.key, w.value);
      return { ok: true };
    },
    "project.commit": (params) => ({
      commit: checkedOut[params.root ?? ""] ?? null,
    }),
    "project.commits": (params) => ({
      commits: since[params.from ?? ""] ?? null,
    }),
  };
  return {
    call: async (method: string, params: StoreCallParams): Promise<unknown> =>
      handlers[method]?.(params) ?? { ok: true },
    on: (): (() => void) => (): void => {},
  } as unknown as EngineClient;
}

const NO_WALL = (): Promise<Paintings> => Promise.resolve({});

const PAINTING = "data:image/webp;base64,AAAA";

describe("the recent worlds", () => {
  it("offers a world that an earlier version kept by its name, with none of what it kept then", async () => {
    const engine = storeEngine([
      {
        root: "/code/gaia",
        name: "gaia",
        at: 5,
        postcard: { areas: [], things: [] },
      },
      {
        root: "/code/other",
        name: "other",
        at: 4,
        picture: PAINTING,
        painting: PAINTING,
        stood: { x: 1, z: 2, yaw: 0, layout: "0badcafe", by: null },
        commit: "c1",
      },
    ]);
    expect(await recentWorlds(engine)).toEqual([
      { root: "/code/gaia", name: "gaia", at: 5 },
      { root: "/code/other", name: "other", at: 4, commit: "c1" },
    ]);
  });

  it("offers the example by the word that chooses it, whatever stands for its folder", async () => {
    const engine = storeEngine();
    const example = { root: "gaia:example", name: "example", at: 1 };
    await keepRecent(engine, { ...example, example: true });
    await keepRecent(engine, { root: "/code/gaia", name: "gaia", at: 2 });
    const offered = await offeredWorlds(engine, NO_WALL);
    expect(offered.map(placeOf)).toEqual([
      { folder: "/code/gaia" },
      { example: true },
    ]);
  });

  it("offers a painted world with the painting on its wall and its full map until it is forgotten in every folder", async () => {
    const dataDir = await mkdtemp(join(tmpdir(), "gaia-recent-"));
    onTestFinished(() => rm(dataDir, { recursive: true }));
    const onWall = (project: string): Promise<Paintings> =>
      paintingsOf(dataDir, project);
    const engine = storeEngine();
    const world = { name: "gaia", at: 1, project: "p1" };
    await keepRecent(engine, { ...world, root: "/code/gaia" });
    await keepRecent(engine, { ...world, root: "/code/copy" });
    expect(await offeredWorlds(engine, onWall)).toEqual([
      { root: "/code/copy", name: "gaia", at: 1 },
      { root: "/code/gaia", name: "gaia", at: 1 },
    ]);
    const place = { projectId: "p1", world: "c0ff" };
    await keepLasting(dataDir, place, "walltall", Uint8Array.of(1));
    await keepLasting(dataDir, place, "sidetall", Uint8Array.of(4));
    const { walltall: picture, ...rest } = await lastingPictures(dataDir, "p1");
    expect(picture).toBeDefined();
    const folder = join(worldsOf(dataDir, "p1"), "c0ff");
    await mkdir(folder, { recursive: true });
    // The other form is not what hangs there.
    await keepPicture(folder, "mapwide", Uint8Array.of(2));
    expect(await paintingsOf(dataDir, "p1")).toEqual({ picture });
    await keepPicture(folder, "maptall", Uint8Array.of(3));
    expect(await forgetRecent(engine, "/code/gaia")).toBeUndefined();
    const map = "gaia-world://files/p1/c0ff/picture.maptall";
    expect(await offeredWorlds(engine, onWall)).toEqual([
      { root: "/code/copy", name: "gaia", at: 1, picture, map },
    ]);
    expect(await forgetRecent(engine, "/code/copy")).toBe("p1");
    expect(await offeredWorlds(engine, onWall)).toEqual([]);
    await takeDown(dataDir, "p1");
    expect(await lastingPictures(dataDir, "p1")).toEqual(rest);
    expect(Object.keys(rest)).toEqual(["sidetall"]);
  });
});
