import { afterEach, expect, it, vi } from "vitest";
import { clearLeftBehind } from "./left-behind.ts";

afterEach(() => vi.unstubAllGlobals());

it("removes what the earlier page had made, and no other database", () => {
  const there = new Set(["gaia-far-forms", "gaia-journal", "another"]);
  vi.stubGlobal("indexedDB", {
    deleteDatabase: (name: string) => there.delete(name),
  });
  clearLeftBehind();
  expect([...there]).toEqual(["another"]);
});
