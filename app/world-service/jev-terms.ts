// What Jev may cost for the painted world, and how long a person waits for him.

import type { EngineClient, JevTerms } from "@gaia/schema";

/** The most that one project may cost in a calendar month, in US dollars, until the person sets another limit for it. */
const DEFAULT_USD = 1;
/** After this long the world is built with the answers there are. */
export const WAIT_MS = 4 * 60_000;
/** So much of the wait is kept for choosing what stands for the code, once its quality is judged. */
export const CHOOSING_MS = 90_000;

/** Where a project's store keeps its limit. */
const LIMIT = { table: "settings", key: "jev-limit" } as const;

const isLimit = (usd: unknown): usd is number =>
  typeof usd === "number" && Number.isFinite(usd) && usd >= 0;

export async function limitOf(
  engine: EngineClient,
  project: string,
): Promise<number> {
  const kept = await engine.call("store.get", { project, ...LIMIT });
  const { usd } = (kept?.value ?? {}) as { usd?: unknown };
  return isLimit(usd) ? usd : DEFAULT_USD;
}

/** Sets the most that a project may cost in a month, from the next opening on. */
export async function setLimit(
  engine: EngineClient,
  project: string,
  usd: number,
): Promise<void> {
  if (!isLimit(usd)) throw new Error(`Not a limit in dollars: ${String(usd)}`);
  const writes = [{ ...LIMIT, value: { usd } }];
  await engine.call("store.put", { project, writes });
}

const monthBegan = (now: Date): number =>
  new Date(now.getFullYear(), now.getMonth()).getTime() / 1000;

export const termsFor = (usd: number, ms: number): JevTerms => ({
  usd,
  since: monthBegan(new Date()),
  ms: Math.max(0, Math.round(ms)),
});
