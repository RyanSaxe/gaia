// Notices when the folder of a world gets a new commit.

import type { EngineClient } from "@gaia/schema";

/**
 * How often, in milliseconds, the service checks a shown world's folder for a new commit. A commit reaches the
 * world within a few seconds. Each check runs two git commands in the engine, about 10 ms for Gaia's 500 files, so
 * the engine, which serves one call at a time, spends well under 1% of its time on it.
 */
export const COMMIT_EVERY_MS = 4_000;

/** Calls `seen` with each new commit after `from`, one at a time. A commit that comes while it runs is seen afterward. Returns what stops it. */
export function followCommits(
  engine: EngineClient,
  root: string,
  from: string,
  seen: (commit: string) => void | Promise<void>,
): () => void {
  let last = from;
  let isBusy = false;
  const look = async (): Promise<void> => {
    // A restarting engine fails the call. The next look tries again.
    const { commit } = await engine
      .call("project.commit", { root })
      .catch(() => ({ commit: null }));
    if (commit === null || commit === last) return;
    last = commit;
    await seen(commit);
  };
  const timer = setInterval(() => {
    if (isBusy) return;
    isBusy = true;
    look()
      .catch((error: unknown) =>
        console.error(
          `gaia: could not refresh ${root}: ${(error as Error).message}`,
        ),
      )
      .finally(() => (isBusy = false));
  }, COMMIT_EVERY_MS);
  return () => clearInterval(timer);
}
