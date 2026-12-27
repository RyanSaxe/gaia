import { expect, it, vi } from "vitest";
import { hasteBy, threadsFor } from "./haste.ts";

it("three fast cores stay free, but at least half of all cores work", () => {
  const macs = [
    [12, 16],
    [10, 14],
    [8, 10],
    [6, 12],
    [4, 8],
  ] as const;
  expect(macs.map(([fast, all]) => threadsFor(fast, all))).toEqual([
    9, 7, 5, 6, 4,
  ]);
});

it("a world is built without the library where there is none, and the log says so if there should be one", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  expect(await hasteBy(undefined)).toBeUndefined();
  expect(log).not.toHaveBeenCalled();
  expect(await hasteBy("/nowhere/libgaia_haste.dylib")).toBeUndefined();
  expect(log).toHaveBeenCalledOnce();
  log.mockRestore();
});
