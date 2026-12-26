// Stores the worlds a person opened before, newest first, in the `APP_STORE`
// `settings` table. Each has the commit last opened, the person's last position
// and a painting for the start page's card. `RECENT_KEPT` paintings of about
// 60 KB keep the app store under a megabyte, and the service reads the store
// whole only to offer the start page or to write a world.

import type { EngineClient } from "@gaia/schema";
import type { LastSpot } from "@gaia/terrain";
import { APP_STORE } from "./open-world.ts";
import type { RecentWorld, Standing } from "./protocol.ts";

/** A recent world as it is stored. */
export interface KeptWorld extends Omit<
  RecentWorld,
  "picture" | "map" | "commitsSince"
> {
  /** The ID of a painted world's project, whose painting hangs on the wall. */
  readonly project?: string;
  /** Where the person stood last in the painted world. */
  readonly standing?: Standing;
}

/** The key of the recent worlds in the `APP_STORE` `settings` table. */
export const RECENT_KEY = "recent-worlds";

/** How many recent worlds the start page offers. */
export const RECENT_KEPT = 6;

/** The longest painting data URL stored, in characters. That is about 190 KB of WebP, three times a page's usual painting. */
export const PAINTING_MAX = 256_000;

const isPainting = (painting: unknown): painting is string =>
  typeof painting === "string" &&
  painting.startsWith("data:image/webp;base64,") &&
  painting.length <= PAINTING_MAX;

const finite = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v);
const isSpotAnchor = (by: unknown): boolean => {
  if (by === null) return true;
  if (typeof by !== "object") return false;
  const { path, x, z } = by as { path?: unknown; x?: unknown; z?: unknown };
  return typeof path === "string" && finite(x) && finite(z);
};

const isStanding = (s: unknown): s is Standing => {
  if (typeof s !== "object" || s === null) return false;
  const { x, z, yaw, pitch } = s as Partial<Record<keyof Standing, unknown>>;
  return [x, z, yaw, pitch].every(finite);
};

/** Whether a value is a valid `LastSpot`. */
const isLastSpot = (s: unknown): s is LastSpot => {
  if (typeof s !== "object" || s === null) return false;
  const { x, z, yaw, layout, by } = s as Partial<
    Record<keyof LastSpot, unknown>
  >;
  return (
    finite(x) &&
    finite(z) &&
    finite(yaw) &&
    typeof layout === "string" &&
    isSpotAnchor(by)
  );
};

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
 * read. A record stored before paintings existed, with its old postcard or map
 * picture, therefore has no painting.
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
          ...only("standing", r.standing, isStanding),
          ...only("stood", r.stood, isLastSpot),
          ...only("painting", r.painting, isPainting),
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
      const { commit, stood: _, standing: __, project, ...rest } = kept;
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

/**
 * Puts `world` first among the recent worlds and replaces any earlier record of the same folder. The earlier record's
 * `stood`, `standing` and `painting` carry over until the page sends new ones.
 */
export async function keepRecent(
  engine: EngineClient,
  world: Omit<KeptWorld, "painting" | "stood" | "standing">,
): Promise<void> {
  const kept = await recentWorlds(engine);
  const earlier = kept.find((r) => r.root === world.root);
  const stays = {
    ...(earlier?.stood === undefined ? {} : { stood: earlier.stood }),
    ...(earlier?.standing === undefined ? {} : { standing: earlier.standing }),
    ...(earlier?.painting === undefined ? {} : { painting: earlier.painting }),
  };
  await keep(engine, [
    { ...world, ...stays },
    ...kept.filter((r) => r.root !== world.root),
  ]);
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

/** Returns where the person was when they last left the world of `root`, if stored. */
export async function lastSpotIn(
  engine: EngineClient,
  root: string,
): Promise<LastSpot | undefined> {
  return (await recentWorlds(engine)).find((r) => r.root === root)?.stood;
}

/** Returns where the person stood last in the painted world of `root`, if stored. */
export async function standingIn(
  engine: EngineClient,
  root: string,
): Promise<Standing | undefined> {
  return (await recentWorlds(engine)).find((r) => r.root === root)?.standing;
}

/** Stores `standing` with the recent world of `root`. Drops it when it is malformed or `root` is no longer a recent world. */
export async function keepStanding(
  engine: EngineClient,
  root: string,
  standing: unknown,
): Promise<void> {
  if (!isStanding(standing)) return;
  const kept = await recentWorlds(engine);
  if (!kept.some((r) => r.root === root)) return;
  await keep(
    engine,
    kept.map((r) => (r.root === root ? { ...r, standing } : r)),
  );
}

/** Stores `stood` with the recent world of `root`. Drops it when it is malformed or `root` is no longer a recent world. */
export async function keepLastSpot(
  engine: EngineClient,
  root: string,
  stood: unknown,
): Promise<void> {
  if (!isLastSpot(stood)) return;
  const kept = await recentWorlds(engine);
  if (!kept.some((r) => r.root === root)) return;
  await keep(
    engine,
    kept.map((r) => (r.root === root ? { ...r, stood } : r)),
  );
}

/** Stores `painting` with the recent world of `root`. Drops it when it is not a WebP data URL, is longer than `PAINTING_MAX`, or `root` is no longer a recent world. */
export async function keepPainting(
  engine: EngineClient,
  root: string,
  painting: string,
): Promise<void> {
  if (!isPainting(painting)) return;
  const kept = await recentWorlds(engine);
  if (!kept.some((r) => r.root === root)) return;
  await keep(
    engine,
    kept.map((r) => (r.root === root ? { ...r, painting } : r)),
  );
}
