// Judges small codebases for the painted world with the real engine against the
// local stand-in for OpenRouter. Nothing reaches OpenRouter.

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CATALOG, judgedSoFar, nextRound } from "@gaia/plan";
import type { CodeGraph } from "@gaia/schema";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  type StandIn,
  startOpenRouterStandIn,
} from "../../tools/openrouter-stand-in.ts";
import {
  type JudgedGraph,
  judgedByJev,
  readGraph,
  tellJudged,
} from "./ask-jev.ts";
import type { LineClient } from "./engine-client.ts";
import { sentenceOf } from "./judging.ts";
import { setLimit } from "./jev-terms.ts";
import type { Planner } from "./planner.ts";
import { ENGINE_BUILD_MS, TestEngines, buildEngine } from "./test-engine.ts";

/** Each opening runs the engine and lays out a small world several times. */
const SLOW = 60_000;

let scratch = "";
let standIn: StandIn;
const engines = new TestEngines();
beforeAll(async () => {
  buildEngine();
  scratch = mkdtempSync(join(tmpdir(), "gaia-ask-jev-"));
  standIn = await startOpenRouterStandIn();
}, ENGINE_BUILD_MS);
afterAll(async () => {
  engines.stop();
  await standIn?.close();
  if (scratch !== "") rmSync(scratch, { recursive: true, force: true });
});

/** A small codebase, and an empty folder for its store. */
function codebase(name: string): { root: string; data: string } {
  const root = join(scratch, name);
  for (const folder of ["shop", "shop/till", "guide"]) {
    mkdirSync(join(root, folder), { recursive: true });
    for (const [i, what] of ["count", "price", "greet"].entries()) {
      writeFileSync(
        join(root, folder, `${what}.py`),
        `"""How to ${what}."""\n\n\ndef ${what}(x):\n    return x + ${i}\n\n\nLIMIT = ${i}\n`,
      );
    }
  }
  return { root, data: join(scratch, `${name}-data`) };
}

/** The same as `startPlanner`, without a thread, which would need the app's bundle. */
const planner = (graph: CodeGraph): Planner => ({
  nextRound: (says, without) =>
    Promise.resolve(nextRound({ graph, catalog: CATALOG, says, without })),
  judgedSoFar: (says) =>
    Promise.resolve(judgedSoFar({ graph, catalog: CATALOG, says })),
  close: (): void => {},
});

const judged = async (engine: LineClient, root: string): Promise<JudgedGraph> =>
  judgedByJev(
    {
      engine,
      root,
      planner,
      ready: () => Promise.resolve(),
      check: () => {},
      progress: () => {},
      tell: () => {},
    },
    await readGraph(engine, root),
  );

describe("judging a codebase for the painted world", () => {
  it(
    "has every file judged and everything chosen, and never asks the same again",
    async () => {
      const { root, data } = codebase("whole");
      const first = await judged(engines.start(data, standIn.endpoint), root);
      const { files, of, isGuessed, why, spentUsd } = first.judging;
      expect([files, of, isGuessed, why]).toEqual([9, 9, false, null]);
      expect(Object.keys(first.says).length).toBeGreaterThan(0);
      expect(spentUsd).toBeGreaterThan(0);

      const sent = standIn.received.length;
      const again = await judged(engines.start(data, standIn.endpoint), root);
      expect(standIn.received.length).toBe(sent);
      expect(again.says).toEqual(first.says);
      expect(again.judging).toEqual(first.judging);

      // The dialog says the same when nobody looks for open questions any more.
      expect(first.isComplete).toBe(true);
      const says: (string | null)[] = [];
      await tellJudged(
        {
          engine: engines.start(data),
          tell: (about) => void says.push(about.says),
        },
        first.graph,
      );
      expect(says).toEqual([sentenceOf(first.judging)]);
    },
    SLOW,
  );

  it(
    "sends no more than the limit allows, says so, and builds on what it has",
    async () => {
      const { root, data } = codebase("poor");
      const usd = 0.0008;
      const quiet = engines.start(data);
      const { projectId } = await quiet.call("project.graph", { root });
      await setLimit(quiet, projectId, usd);
      const { judging, graph, isComplete } = await judged(
        engines.start(data, standIn.endpoint),
        root,
      );
      expect(judging.spentUsd).toBeGreaterThan(0);
      expect(judging.spentUsd).toBeLessThanOrEqual(usd);
      expect([judging.why, isComplete]).toEqual(["cost", false]);
      expect(judging.files < judging.of || judging.isGuessed).toBe(true);
      expect(sentenceOf(judging)).toContain(
        "has reached its limit for this month",
      );
      expect(graph.nodes.length).toBeGreaterThan(0);
    },
    SLOW,
  );

  it(
    "goes on without Jev when there is no key, and when nobody answers",
    async () => {
      const { root, data } = codebase("alone");
      const sent = standIn.received.length;
      const without = await judged(engines.start(data), root);
      expect(without.says).toEqual({});
      expect(without.judging).toMatchObject({ files: 0, why: "key" });

      // A closed port on this computer.
      const nowhere = "http://127.0.0.1:9/api/alpha/decisions";
      const offline = await judged(engines.start(data, nowhere), root);
      expect(offline.says).toEqual({});
      expect(offline.judging).toMatchObject({
        files: 0,
        why: "offline",
        spentUsd: 0,
      });
      expect(sentenceOf(offline.judging)).toBe(
        "Jev judged 0 of 9 files of this project, for $0 of at most $1 this month. The other 9 are not judged, and what stands for the code is guessed where he has not chosen it, because OpenRouter could not be reached.",
      );
      expect(standIn.received.length).toBe(sent);
    },
    SLOW,
  );
});
