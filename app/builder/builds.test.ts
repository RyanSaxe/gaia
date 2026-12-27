import { expect, it, vi } from "vitest";
import { Builds } from "./builds.ts";
import type { BuiltWorld, FromBuilder, ToBuilder } from "./protocol.ts";

type Order = Extract<ToBuilder, { type: "build" }>;
const WORLD: BuiltWorld = { name: "world", sky: "sky.bin.gz", land: [] };

const orderOf = (id: number): Order =>
  ({ type: "build", id, worlds: `worlds ${id}` }) as unknown as Order;

/** A build that ends when it is told to, or when it is stopped. */
function byHand(): {
  readonly builds: Builds;
  readonly told: FromBuilder[];
  /** What began and what ended, in that order. */
  readonly log: string[];
  readonly end: () => void;
  readonly start: (id: number) => void;
} {
  const log: string[] = [];
  const told: FromBuilder[] = [];
  let end: (() => void) | undefined;
  const builds = new Builds(async ({ id }, signal) => {
    signal.throwIfAborted();
    log.push(`${id} begins`);
    await new Promise<void>((resolve) => {
      end = resolve;
      signal.addEventListener("abort", () => resolve());
    });
    log.push(`${id} ends`);
    signal.throwIfAborted();
    return WORLD;
  }, Promise.resolve());
  const start = (id: number): void =>
    builds.start(orderOf(id), (message) => told.push(message));
  return { builds, told, log, end: () => end?.(), start };
}

const settled = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 10));

it("a build that is ordered stops the last one and begins after it", async () => {
  const { told, log, end, start } = byHand();
  start(1);
  await settled();
  start(2);
  await settled();
  end();
  await settled();
  expect(log).toEqual(["1 begins", "1 ends", "2 begins", "2 ends"]);
  expect(told).toEqual([
    { type: "cancelled", id: 1 },
    { type: "built", id: 2, world: WORLD },
  ]);
});

it("a build fails and says why when nothing is ready for it", async () => {
  const told: FromBuilder[] = [];
  const builds = new Builds(
    () => Promise.resolve(WORLD),
    Promise.reject(new Error("no folder")),
  );
  builds.start(orderOf(1), (message) => told.push(message));
  await settled();
  builds.start(orderOf(2), (message) => told.push(message));
  await settled();
  expect(told).toEqual([
    { type: "failed", id: 1, message: "no folder" },
    { type: "built", id: 2, world: WORLD },
  ]);
});

it("a build that is stopped before it begins never begins, and says so", async () => {
  const { builds, told, log, start } = byHand();
  start(1);
  builds.cancel(1);
  builds.cancel(7);
  await settled();
  expect(log).toEqual([]);
  expect(told).toEqual([{ type: "cancelled", id: 1 }]);
});

it("what is done ahead of a build ends when the build comes, which begins after it", async () => {
  const { builds, told, log, end, start } = byHand();
  builds.ahead(1, async (signal) => {
    log.push("ahead begins");
    await new Promise<void>((resolve) => {
      signal.addEventListener("abort", () => resolve());
    });
    log.push("ahead ends");
    signal.throwIfAborted();
  });
  await settled();
  start(2);
  await settled();
  end();
  await settled();
  expect(log).toEqual(["ahead begins", "ahead ends", "2 begins", "2 ends"]);
  expect(told).toEqual([{ type: "built", id: 2, world: WORLD }]);
});

it("a build comes also when what was done ahead of it failed, or was stopped before", async () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  const { builds, told, end, start } = byHand();
  builds.ahead(1, () => Promise.reject(new Error("no thread")));
  await settled();
  expect(error).toHaveBeenCalledOnce();
  const ran = vi.fn(() => Promise.resolve());
  builds.ahead(2, async (signal) => {
    signal.throwIfAborted();
    await ran();
  });
  builds.cancel(2);
  await settled();
  expect(ran).not.toHaveBeenCalled();
  expect(error).toHaveBeenCalledOnce();
  start(3);
  await settled();
  end();
  await settled();
  expect(told).toEqual([{ type: "built", id: 3, world: WORLD }]);
  error.mockRestore();
});
