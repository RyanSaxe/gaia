import type { Cloned, Copy, Located } from "@gaia/schema";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { LineClient } from "./engine-client.ts";
import {
  type FetchOptions,
  type Fetched,
  RETRY_EVERY_MS,
  catchUpLater,
  fetchFrom,
} from "./fetching.ts";
import type { Opening } from "./protocol.ts";

const ADDRESS = "github.com/a/b";
const COPY: Copy = { owner: "a", repo: "b", root: "/clones/a/b" };
const OFFLINE: Located = { found: false, why: "offline", copy: COPY };
const NOWHERE: Located = { found: false, why: "offline" };

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

type Hear = (note: { address: string; share: number }) => void;
const nobody: Hear = () => {};

/** An engine that answers with what was given last, and tells two notes with every clone. */
function engineOf(answers: { located: Located; cloned?: Cloned }): {
  readonly engine: FetchOptions["engine"] & FetchOptions["notes"];
  readonly asked: string[];
} {
  const asked: string[] = [];
  let hear: Hear = nobody;
  const engine = {
    call: async (method: string): Promise<unknown> => {
      asked.push(method);
      if (method === "project.locate") return answers.located;
      hear({ address: "github.com/else/where", share: 0.9 });
      hear({ address: ADDRESS, share: 0.4 });
      // An engine that was started again begins anew.
      hear({ address: ADDRESS, share: 0.1 });
      return answers.cloned;
    },
    on: (_: string, listener: Hear): (() => void) => {
      hear = listener;
      return () => (hear = nobody);
    },
  } as unknown as LineClient;
  return { engine, asked };
}

const fetchWith = async (
  answers: Parameters<typeof engineOf>[0],
): Promise<{ readonly end: Fetched; readonly told: Opening[] }> => {
  const { engine } = engineOf(answers);
  const notes = engine;
  const told: Opening[] = [];
  const progress = (opening: Opening): void => void told.push(opening);
  const end = await fetchFrom({
    engine,
    notes,
    address: ADDRESS,
    progress,
  });
  return { end, told };
};

it("says how far a repository is that comes for the first time", async () => {
  const { end, told } = await fetchWith({
    located: { found: true, ...COPY, kept: false },
    cloned: { cloned: true, ...COPY, fetched: false },
  });
  expect(end).toEqual({ root: COPY.root, github: "a/b", isBehind: false });
  const stage = { stage: "fetching", name: "a/b", isNew: true };
  expect(told).toEqual([
    { stage: "reading", root: COPY.root },
    { ...stage, share: 0 },
    { ...stage, share: 0.4 },
  ]);
});

it("takes the copy that is here when GitHub can't be reached, before or during the fetch", async () => {
  const behind = { root: COPY.root, github: "a/b", isBehind: true };
  expect((await fetchWith({ located: OFFLINE })).end).toEqual(behind);
  const { end } = await fetchWith({
    located: { found: true, ...COPY, kept: true },
    cloned: { cloned: true, ...COPY, fetched: false },
  });
  expect(end).toEqual(behind);
});

it("says why it has none", async () => {
  expect((await fetchWith({ located: NOWHERE })).end).toEqual({
    why: "offline",
  });
  const { end } = await fetchWith({
    located: { found: true, ...COPY, kept: false },
    cloned: { cloned: false, why: "room" },
  });
  expect(end).toEqual({ why: "room" });
});

it("brings a copy up to date once GitHub is there again, and then stops", async () => {
  const answers: Parameters<typeof engineOf>[0] = { located: OFFLINE };
  const { engine, asked } = engineOf(answers);
  catchUpLater(engine, ADDRESS);
  await vi.advanceTimersByTimeAsync(RETRY_EVERY_MS);
  expect(asked).toEqual(["project.locate"]);
  answers.located = { found: true, ...COPY, kept: true };
  answers.cloned = { cloned: true, ...COPY, fetched: true };
  await vi.advanceTimersByTimeAsync(RETRY_EVERY_MS * 5);
  expect(asked).toEqual(["project.locate", "project.locate", "project.clone"]);
});
