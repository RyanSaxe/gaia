import type { EngineClient } from "@gaia/schema";
import { expect, it } from "vitest";
import { limitOf, setLimit } from "./jev-terms.ts";

interface Entry {
  readonly project: string;
  readonly table: string;
  readonly key: string;
  readonly value: unknown;
}

const at = (...place: string[]): string => place.join("/");

/** An engine that only has its store, with what lies in it already. */
function storeWith(...entries: Entry[]): EngineClient {
  const kept = new Map<string, unknown>();
  for (const { project, table, key, value } of entries) {
    kept.set(at(project, table, key), value);
  }
  const call = async (method: string, params: unknown): Promise<unknown> => {
    if (method === "store.put") {
      const { project, writes } = params as {
        project: string;
        writes: Omit<Entry, "project">[];
      };
      for (const { table, key, value } of writes) {
        kept.set(at(project, table, key), value);
      }
      return { ok: true };
    }
    const { project, table, key } = params as Entry;
    const value = kept.get(at(project, table, key));
    return value === undefined ? null : { value };
  };
  return { call } as unknown as EngineClient;
}

const FOR_ALL = {
  project: "app",
  table: "settings",
  key: "jev-spend-limit",
  value: { usd: 0.25 },
};

it("has no limit until a person sets one, and then one for each project", async () => {
  const engine = storeWith();
  expect(await limitOf(engine, "a")).toBeNull();
  await setLimit(engine, "a", 2);
  expect(await limitOf(engine, "a")).toBe(2);
  expect(await limitOf(engine, "b")).toBeNull();
});

it("keeps to the limit that a person once set for every project, until they set another or none", async () => {
  const engine = storeWith(FOR_ALL);
  expect(await limitOf(engine, "a")).toBe(0.25);
  await setLimit(engine, "a", 2);
  await setLimit(engine, "b", null);
  expect(await limitOf(engine, "a")).toBe(2);
  expect(await limitOf(engine, "b")).toBeNull();
  expect(await limitOf(engine, "c")).toBe(0.25);
});
