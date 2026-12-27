// Stores the worlds a person opened before, newest first, in the `settings`
// table of the app's own store. Each has the commit last opened.

import type { EngineClient } from "@gaia/schema";
import type { RecentWorld } from "./protocol.ts";

/** The project whose store holds the app's own settings. The IDs of projects are hex hashes, so it is none of them. */
export const APP_STORE = "app";

/** A recent world as it is stored. */
export interface KeptWorld extends Omit<
  RecentWorld,
  "picture" | "map" | "commitsSince"
> {
  /** The ID of a painted world's project, whose painting hangs on the wall. */
  readonly project?: string;
}

/** The key of the recent worlds in the `APP_STORE` `settings` table. */
export const RECENT_KEY = "recent-worlds";

/** How many recent worlds the start page offers. */
export const RECENT_KEPT = 6;

const isTrue = (v: unknown): v is true => v === true;
const isText = (v: unknown): v is string => typeof v === "string";

/** A field with its value, or none when the value isn't what it has to be. */
const only = <K extends string, T>(
  key: K,
  value: unknown,
  is: (value: unknown) => value is T,
): { readonly [P in K]?: T } =>
  (is(value) ? { [key]: value } : {}) as { readonly [P in K]?: T };

/**
 * Reads the stored recent worlds and drops fields the start page does not
 * read, such as the paintings that earlier versions kept.
 */
export async function recentWorlds(engine: EngineClient): Promise<KeptWorld[]> {
  const kept = (
    await engine.call("store.get", {
      project: APP_STORE,
      table: "settings",
      key: RECENT_KEY,
    })
  )?.value;
  if (!Array.isArray(kept)) return [];
  return kept.flatMap(
    (r: Partial<Record<keyof KeptWorld, unknown>> | null): KeptWorld[] => {
      if (typeof r?.root !== "string" || typeof r.name !== "string") return [];
      return [
        {
          root: r.root,
          name: r.name,
          ...only("example", r.example, isTrue),
          ...only("github", r.github, isText),
          at: typeof r.at === "number" ? r.at : 0,
          ...only("commit", r.commit, isText),
          ...only("project", r.project, isText),
        },
      ];
    },
  );
}

/** What the start page shows of a painted world's project. */
export type Paintings = Pick<RecentWorld, "picture" | "map">;

/**
 * Returns the recent worlds for the start page. A painted world gets its `picture` and its `map`, and one whose folder has moved on
 * from its stored `commit` also gets `commitsSince`. The page takes a constant from this module, so it can't read the
 * disk itself.
 */
export async function offeredWorlds(
  engine: EngineClient,
  paintingsOf: (project: string) => Promise<Paintings>,
): Promise<RecentWorld[]> {
  return Promise.all(
    (await recentWorlds(engine)).map(async (kept) => {
      const { commit, project, ...rest } = kept;
      const paintings = project === undefined ? {} : await paintingsOf(project);
      const world = { ...rest, ...paintings };
      if (commit === undefined) return world;
      const now = (
        await engine
          .call("project.commit", { root: world.root })
          .catch(() => ({ commit: null }))
      ).commit;
      if (now === null || now === commit) return world;
      const since = await engine
        .call("project.commits", { root: world.root, from: commit, to: now })
        .catch(() => ({ commits: null }));
      return since.commits === 0
        ? world
        : { ...world, commitsSince: since.commits };
    }),
  );
}

async function keep(
  engine: EngineClient,
  worlds: readonly KeptWorld[],
): Promise<void> {
  await engine.call("store.put", {
    project: APP_STORE,
    writes: [
      {
        table: "settings",
        key: RECENT_KEY,
        value: worlds.slice(0, RECENT_KEPT),
      },
    ],
  });
}

/** Puts `world` first among the recent worlds and replaces any earlier record of the same folder. */
export async function keepRecent(
  engine: EngineClient,
  world: KeptWorld,
): Promise<void> {
  const kept = await recentWorlds(engine);
  await keep(engine, [world, ...kept.filter((r) => r.root !== world.root)]);
}

/** Drops the recent world of `root`. Gives its project if that isn't among the others any more, since it may be there from another folder too. */
export async function forgetRecent(
  engine: EngineClient,
  root: string,
): Promise<string | undefined> {
  const kept = await recentWorlds(engine);
  const project = kept.find((r) => r.root === root)?.project;
  const others = kept.filter((r) => r.root !== root);
  await keep(engine, others);
  return others.some((r) => r.project === project) ? undefined : project;
}
