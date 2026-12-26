// What Jev may cost for the painted world, and how long one call to him may take.

import type { EngineClient, JevTerms } from "@gaia/schema";

/** One call to the engine is over after so long. That is far longer than its few hundred requests take, so none is cut off that is still paid for. */
export const CALL_MS = 120_000;

/** Where a project's store keeps its limit. */
const LIMIT = { table: "settings", key: "jev-limit" } as const;

const isLimit = (usd: unknown): usd is number =>
  typeof usd === "number" && Number.isFinite(usd) && usd >= 0;

/** The most that a project may cost in a calendar month, in US dollars, or null while the person has set no limit for it. */
export async function limitOf(
  engine: EngineClient,
  project: string,
): Promise<number | null> {
  const kept = await engine.call("store.get", { project, ...LIMIT });
  const { usd } = (kept?.value ?? {}) as { usd?: unknown };
  return isLimit(usd) ? usd : null;
}

/** Sets the most that a project may cost in a month, from the next opening on, or with null that there is no limit. */
export async function setLimit(
  engine: EngineClient,
  project: string,
  usd: number | null,
): Promise<void> {
  if (usd !== null && !isLimit(usd)) {
    throw new Error(`Not a limit in dollars: ${String(usd)}`);
  }
  const writes = [{ ...LIMIT, value: { usd } }];
  await engine.call("store.put", { project, writes });
}

const monthBegan = (now: Date): number =>
  new Date(now.getFullYear(), now.getMonth()).getTime() / 1000;

export const termsFor = (usd: number | null, ms: number): JevTerms => ({
  usd,
  since: monthBegan(new Date()),
  ms: Math.max(0, Math.round(ms)),
});
