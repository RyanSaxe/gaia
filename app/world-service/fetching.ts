// Brings a GitHub repository onto the computer, says how far that is, and opens the copy
// that is already here when GitHub can't be reached. Such a copy is brought up to date
// later, and its new commits are then noticed like any others (`commits.ts`).

import type { EngineClient, Unreachable } from "@gaia/schema";
import type { LineClient } from "./engine-client.ts";
import type { Opening } from "./protocol.ts";

/** How often a copy that is behind is tried again, in milliseconds. */
export const RETRY_EVERY_MS = 60_000;

export interface FetchOptions {
  readonly engine: EngineClient;
  /** Where the engine says how far it is. */
  readonly notes: Pick<LineClient, "on">;
  readonly address: string;
  /** Whether a copy may be opened as it is when GitHub can't be reached. */
  readonly takesCopy: boolean;
  readonly progress: (opening: Opening) => void;
}

/** A repository that is on the computer, or why it isn't. */
export type Fetched =
  | {
      readonly root: string;
      /** "owner/repo". */
      readonly github: string;
      /** Whether GitHub may have newer commits, since it could not be asked for them. */
      readonly isBehind: boolean;
    }
  | { readonly why: Unreachable };

export async function fetchFrom({
  engine,
  notes,
  address,
  takesCopy,
  progress,
}: FetchOptions): Promise<Fetched> {
  const located = await engine.call("project.locate", { address });
  if (!located.found) {
    const { copy, why } = located;
    if (copy === undefined || !takesCopy) return { why };
    const github = `${copy.owner}/${copy.repo}`;
    return { root: copy.root, github, isBehind: true };
  }
  const { owner, repo, root, kept } = located;
  const github = `${owner}/${repo}`;
  progress({ stage: "reading", root });
  const tell = (share: number): void =>
    progress({ stage: "fetching", name: github, isNew: !kept, share });
  let most = 0;
  tell(most);
  const stop = notes.on("project.cloning", (note) => {
    if (note.address !== address || note.share <= most) return;
    most = note.share;
    tell(most);
  });
  try {
    const cloned = await engine.call("project.clone", { address });
    if (!cloned.cloned) return { why: cloned.why };
    return { root: cloned.root, github, isBehind: kept && !cloned.fetched };
  } finally {
    stop();
  }
}

/** Brings a copy that is behind up to date as soon as GitHub can be reached. Returns what stops it. */
export function catchUpLater(
  engine: EngineClient,
  address: string,
): () => void {
  let isBusy = false;
  const look = async (): Promise<void> => {
    // It answers sooner than a fetch when nobody can be reached, and the engine does one thing at a time.
    const { found } = await engine.call("project.locate", { address });
    if (!found) return;
    const cloned = await engine.call("project.clone", { address });
    if (cloned.cloned && cloned.fetched) clearInterval(timer);
  };
  const timer = setInterval(() => {
    if (isBusy) return;
    isBusy = true;
    look()
      .catch((error: unknown) =>
        console.error(
          `gaia: could not fetch ${address}: ${(error as Error).message}`,
        ),
      )
      .finally(() => (isBusy = false));
  }, RETRY_EVERY_MS);
  return () => clearInterval(timer);
}
