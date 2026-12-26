import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, onTestFinished } from "vitest";
import type { EngineClient } from "@gaia/schema";
import {
  type Paintings,
  RECENT_KEY,
  forgetRecent,
  keepPainting,
  keepRecent,
  keepLastSpot,
  keepStanding,
  offeredWorlds,
  recentWorlds,
  standingIn,
  lastSpotIn,
} from "./recent.ts";
import { placeOf } from "../renderer/start/choice.ts";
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

const painting = (fill: string): string =>
  `data:image/webp;base64,${fill.repeat(64)}`;

describe("the recent worlds", () => {
  it("offers a world kept before paintings were by its name, with none of what it kept then", async () => {
    const engine = storeEngine([
      {
        root: "/code/gaia",
        name: "gaia",
        at: 5,
        postcard: { areas: [], things: [] },
      },
      // A map picture, which Gaia stored before it painted the person's view.
      {
        root: "/code/other",
        name: "other",
        at: 4,
        picture: painting("M"),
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
    const example = { root: "gaia:example", name: "a small world", at: 1 };
    await keepRecent(engine, { ...example, example: true });
    await keepRecent(engine, { root: "/code/gaia", name: "gaia", at: 2 });
    const offered = await offeredWorlds(engine, NO_WALL);
    expect(offered.map(placeOf)).toEqual([
      { folder: "/code/gaia" },
      { example: true },
    ]);
  });

  it("keeps where the person stood, and the painting of it, with the world they stood in through its next open at any commit, and never offers the spot to the start", async () => {
    const engine = storeEngine(undefined, { "/code/gaia": "c2" });
    const stood = {
      x: 12.5,
      z: -40,
      yaw: 1.2,
      layout: "0badcafe",
      by: { path: "packages/world", x: 10, z: -38 },
    };
    await keepRecent(engine, {
      root: "/code/gaia",
      name: "gaia",
      at: 1,
      commit: "c1",
    });
    await keepRecent(engine, { root: "/code/other", name: "other", at: 2 });
    expect(await lastSpotIn(engine, "/code/gaia")).toBeUndefined();
    await keepLastSpot(engine, "/code/gaia", stood);
    await keepPainting(engine, "/code/gaia", painting("A"));
    await keepRecent(engine, {
      root: "/code/gaia",
      name: "gaia",
      at: 3,
      commit: "c2",
    });
    expect(await lastSpotIn(engine, "/code/gaia")).toEqual(stood);
    expect(await recentWorlds(engine)).toEqual([
      {
        root: "/code/gaia",
        name: "gaia",
        at: 3,
        commit: "c2",
        painting: painting("A"),
        stood,
      },
      { root: "/code/other", name: "other", at: 2 },
    ]);
    expect(await offeredWorlds(engine, NO_WALL)).toEqual([
      { root: "/code/gaia", name: "gaia", at: 3, painting: painting("A") },
      { root: "/code/other", name: "other", at: 2 },
    ]);
    // A new painting takes the old one's place.
    await keepPainting(engine, "/code/gaia", painting("B"));
    expect((await recentWorlds(engine))[0]?.painting).toBe(painting("B"));
  });

  it("keeps where the person stood in a painted world through its next open", async () => {
    const engine = storeEngine();
    const world = { root: "/code/gaia", name: "gaia", at: 1, project: "p1" };
    const standing = { x: 12.5, z: -40, yaw: 1.2, pitch: -0.1 };
    await keepStanding(engine, world.root, standing);
    expect(await standingIn(engine, world.root)).toBeUndefined();
    await keepRecent(engine, world);
    await keepStanding(engine, world.root, standing);
    await keepStanding(engine, world.root, { ...standing, x: Number.NaN });
    await keepRecent(engine, { ...world, at: 2, commit: "c2" });
    expect(await standingIn(engine, world.root)).toEqual(standing);
    expect(await offeredWorlds(engine, NO_WALL)).toEqual([
      { root: world.root, name: "gaia", at: 2 },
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
