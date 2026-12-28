// Judges small codebases for the painted world with the real engine against the
// local stand-in for OpenRouter. Nothing reaches OpenRouter.

import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  CATALOG,
  briefForJev,
  compose,
  judgeBy,
  judgedSoFar,
  nextRound,
} from "@gaia/plan";
import type { JevRequest } from "@gaia/schema";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  type StandIn,
  startOpenRouterStandIn,
} from "../../tools/openrouter-stand-in.ts";
import {
  type AskOptions,
  type JudgedGraph,
  judgedByJev,
  readBrief,
  readGraph,
} from "./ask-jev.ts";
import type { LineClient } from "./engine-client.ts";
import { dialogSays } from "./judging.ts";
import { setLimit } from "./jev-terms.ts";
import { landFile, rememberedLand } from "./land-memory.ts";
import type { PlannedCode } from "./plan-thread.ts";
import type { Planner } from "./planner.ts";
import { ENGINE_BUILD_MS, TestEngines, buildEngine } from "./test-engine.ts";

/** Each opening runs the engine and lays out a small world several times, and a test has up to nine of them. That takes many times as long on a busy machine. */
const SLOW = 300_000;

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
function codebase(
  name: string,
  folders = ["shop", "shop/till", "guide"],
): { root: string; data: string } {
  const root = join(scratch, name);
  for (const folder of folders) {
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

/** A folder with some files, and an empty folder for its store. */
function folderOf(
  name: string,
  files: Readonly<Record<string, string>>,
): { root: string; data: string } {
  const root = join(scratch, name);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(root, path, ".."), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return { root, data: join(scratch, `${name}-data`) };
}

/** The same as `startPlanner`, without a thread, which would need the app's bundle. */
const planner = (code: PlannedCode): Planner => ({
  nextRound: (says, without) =>
    Promise.resolve(nextRound({ ...code, catalog: CATALOG, says, without })),
  judgedSoFar: (says) =>
    Promise.resolve(judgedSoFar({ ...code, catalog: CATALOG, says })),
  close: (): void => {},
});

const judged = async (
  engine: LineClient,
  root: string,
  {
    memory,
    mayAsk = true,
    check = (): void => {},
    asked = (): void => {},
  }: Partial<Pick<AskOptions, "memory" | "mayAsk" | "check" | "asked">> = {},
): Promise<JudgedGraph> =>
  judgedByJev(
    {
      engine,
      root,
      planner,
      memory,
      mayAsk,
      isAwaited: true,
      ready: () => Promise.resolve(),
      check,
      asked,
      progress: () => {},
    },
    await readGraph(engine, root, true),
  );

/** Which files and folders Jev was asked to judge from the given request on, as often as he was. */
const askedAbout = ({ received }: StandIn, from = 0): string[] =>
  received
    .slice(from)
    .flatMap(({ body }) => {
      const { path } = body.state as { path?: string };
      return path === undefined ? [] : [path];
    })
    .toSorted();

/** How everything was judged that a world is painted by. */
const valuesOf = ({ graph }: JudgedGraph): Record<string, unknown> =>
  Object.fromEntries(graph.nodes.map(({ id, judged: of }) => [id, of?.value]));

/** Opens a small project again and again, each time with an engine of its own. Returns how many requests each opening sent, how often the one went out that went out most, and how the project was judged in the end. */
async function openedAgain(
  name: string,
  times: number,
  { endpoint, received }: StandIn,
): Promise<{
  readonly sent: readonly number[];
  readonly most: number;
  readonly judging: JudgedGraph["judging"] | undefined;
}> {
  const { root, data } = codebase(name, ["shop"]);
  const readme = join(root, "README.md");
  const sent: number[] = [];
  let judging: JudgedGraph["judging"] | undefined;
  while (sent.length < times) {
    const before = received.length;
    // Every request tells of it, and it is no reason to ask in vain once more.
    writeFileSync(readme, `# A shop\n\nVisit ${sent.length}.\n`);
    // oxlint-disable-next-line no-await-in-loop -- each opening comes after the one before
    ({ judging } = await judged(engines.start(data, endpoint), root));
    sent.push(received.length - before);
  }
  const each = new Map<string, number>();
  for (const { body } of received) {
    const { path, chunk, things } = body.state as Record<string, unknown>;
    const asked = Object.keys(body.questions as object);
    // The README itself is another file each time.
    if (path === "README.md") continue;
    const text = JSON.stringify([path, chunk, things, asked]);
    each.set(text, (each.get(text) ?? 0) + 1);
  }
  return { sent, most: Math.max(...each.values()), judging };
}

const answers = ({ says }: JudgedGraph): number => Object.keys(says).length;

it("delivers a request larger than Windows' command-line limit with its text intact", async () => {
  const request: JevRequest = {
    model: "typesafe/jev-1.13",
    state: { source: '"quoted"\\path\\café\r\n\t'.repeat(4096) },
    questions: { ok: { type: "noul", instructions: "Is this text present?" } },
  };
  expect(Buffer.byteLength(JSON.stringify(request))).toBeGreaterThan(32_768);
  const before = standIn.received.length;
  const engine = engines.start(join(scratch, "large-data"), standIn.endpoint);
  const { responses } = await engine.call("jev.batch", { requests: [request] });
  expect(responses[0]).toHaveProperty("answers.ok");
  expect(standIn.received.slice(before)).toEqual([
    { authorization: "Bearer local-stand-in", body: request },
  ]);
});

/** A module with one function. */
const helper = (does: string): string =>
  `"""How to ${does}."""\n\n\ndef ${does}(item):\n    return [item]\n`;

const importsOf = ({ graph }: JudgedGraph): number =>
  graph.edges.filter(({ kind }) => kind === "imports").length;

describe("judging a codebase for the painted world", () => {
  it(
    "sends source only to have the code judged, and facts alone to choose what stands for it",
    async () => {
      const { root, data } = codebase("private");
      const before = standIn.received.length;
      await judged(engines.start(data, standIn.endpoint), root);
      const sent = standIn.received.slice(before);
      for (const { authorization, body } of sent) {
        expect(authorization).toBe("Bearer local-stand-in");
        const parts = Object.keys(body).toSorted();
        expect(parts).toEqual(["model", "questions", "state"]);
      }
      const hasSource = ({ body }: (typeof sent)[number]): boolean =>
        JSON.stringify(body).includes("return x +");
      // A request that has code judged names its file or folder.
      const judges = ({ body }: (typeof sent)[number]): boolean =>
        typeof (body.state as { path?: unknown }).path === "string";
      expect(sent.filter(judges).some(hasSource)).toBe(true);
      const choices = sent.filter((one) => !judges(one));
      expect(choices.length).toBeGreaterThan(0);
      expect(choices.filter(hasSource)).toEqual([]);
    },
    SLOW,
  );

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
      // The answers come in any order, and so their costs are added up.
      const cost = expect.closeTo(spentUsd ?? 0, 9) as number;
      expect(again.judging).toEqual({ ...first.judging, spentUsd: cost });
      expect(first.isComplete).toBe(true);
    },
    SLOW,
  );

  it(
    "never asks again where his answers have changed what the code imports",
    async () => {
      // Two modules have the same name, so only Jev can tell which one is meant.
      const { root, data } = folderOf("linked", {
        "src/lend/helpers.py": helper("lend"),
        "src/keep/helpers.py": helper("keep"),
        "src/app/main.py": `"""Lends things out."""\nimport helpers\nfrom helpers import lend\n\n\ndef run(item):\n    return lend(item) + helpers.lend(item)\n`,
      });
      const unasked = await readGraph(engines.start(data), root, true);
      const first = await judged(engines.start(data, standIn.endpoint), root);
      expect(importsOf(first)).toBeGreaterThan(
        importsOf({ ...first, graph: unasked }),
      );
      const sent = standIn.received.length;
      const again = await judged(engines.start(data, standIn.endpoint), root);
      expect(standIn.received.length).toBe(sent);
      expect(again.graph.edges).toEqual(first.graph.edges);
      expect(again.says).toEqual(first.says);
    },
    SLOW,
  );

  it(
    "needs no answer for what a remembered land already settles",
    async () => {
      const { root, data } = codebase("remembered");
      const first = await judged(engines.start(data, standIn.endpoint), root);
      const { memory } = compose(
        first.graph,
        CATALOG,
        judgeBy(first.graph, first.says),
      );
      const { projectId } = first.graph;
      expect(await rememberedLand(data, projectId)).toBeUndefined();
      writeFileSync(landFile(data, projectId), JSON.stringify(memory));

      const again = await judged(engines.start(data, standIn.endpoint), root, {
        memory: await rememberedLand(data, projectId),
      });
      expect(answers(again)).toBeLessThan(answers(first) / 10);
      expect(again.isComplete).toBe(true);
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
      expect(dialogSays(judging)).toBe("The limit for this month is reached.");
      expect(graph.nodes.length).toBeGreaterThan(0);
    },
    SLOW,
  );

  it(
    "asks only about what changed, though every request tells of the README and the folders above",
    async () => {
      const { root, data } = codebase("edited");
      const readme = join(root, "README.md");
      writeFileSync(readme, "# A shop\n\nIt sells things.\n");
      await judged(engines.start(data, standIn.endpoint), root);

      const sent = standIn.received.length;
      writeFileSync(readme, "# A larger shop\n\nIt buys them as well.\n");
      const file = join(root, "shop", "price.py");
      writeFileSync(file, `${readFileSync(file, "utf8")}\nTAX = 1\n`);
      const deep = join(root, "shop", "till", "count.py");
      writeFileSync(deep, readFileSync(deep, "utf8").replace("x + 0", "x + 9"));
      const again = await judged(engines.start(data, standIn.endpoint), root);
      // Two of the three have a definition that was not there, which their folders show.
      const asked = askedAbout(standIn, sent);
      expect([...new Set(asked)]).toEqual([
        "(the repository's root)",
        "README.md",
        "shop",
        "shop/price.py",
        "shop/till/count.py",
      ]);
      // Twice at most, because Jev may want to read more. So nothing went out before the folders above it were judged.
      for (const path of asked) {
        expect(asked.filter((other) => other === path).length).toBeLessThan(3);
      }
      expect(again.isComplete).toBe(true);
    },
    SLOW,
  );

  it(
    "asks nothing about code that is once more what it was, as after a change of branch",
    async () => {
      const { root, data } = codebase("back");
      const file = join(root, "shop", "till", "price.py");
      const main = readFileSync(file, "utf8");
      const branch = `${main}\n\ndef tax(x):\n    return x / 5\n`;
      const first = await judged(engines.start(data, standIn.endpoint), root);
      writeFileSync(file, branch);
      const second = await judged(engines.start(data, standIn.endpoint), root);
      const sent = standIn.received.length;
      writeFileSync(file, main);
      const back = await judged(engines.start(data, standIn.endpoint), root);
      writeFileSync(file, branch);
      const again = await judged(engines.start(data, standIn.endpoint), root);
      const asked = standIn.received.slice(sent).map(({ body }) => body.state);
      expect(asked).toEqual([]);
      expect(back.isComplete).toBe(true);
      // Nobody was asked, and all the same the world is painted by the judgments of this code and not of the other.
      expect(valuesOf(back)).toEqual(valuesOf(first));
      expect(valuesOf(again)).toEqual(valuesOf(second));
    },
    SLOW,
  );

  it(
    "gives up what is answered with nonsense, however often the project is opened",
    async () => {
      const garbled = await startOpenRouterStandIn({ isGarbled: true });
      const { sent, most, judging } = await openedAgain("garbled", 9, garbled);
      await garbled.close();
      expect(most).toBe(2);
      // Only the README is new at every visit.
      expect(sent.at(-1)).toBeLessThanOrEqual(1);
      expect(judging).toMatchObject({ files: 0, why: "failed" });
    },
    SLOW,
  );

  it(
    "stops at the first answer that never comes, and gives up what was asked twice",
    async () => {
      const silent = await startOpenRouterStandIn({ isSilent: true });
      const { sent, most, judging } = await openedAgain("silent", 5, silent);
      await silent.close();
      expect(most).toBe(2);
      // The first request is about the repository's root, and all others wait for it.
      expect(sent.slice(0, 2)).toEqual([1, 1]);
      expect(judging).toMatchObject({ files: 0, why: "offline" });
    },
    SLOW,
  );

  it(
    "asks nothing when it was asked too often of late, and still builds on what it has",
    async () => {
      const { root, data } = codebase("often");
      const sent = standIn.received.length;
      const later = await judged(engines.start(data, standIn.endpoint), root, {
        mayAsk: false,
      });
      expect(standIn.received.length).toBe(sent);
      expect(later).toMatchObject({ isComplete: false });
      expect(later.judging).toMatchObject({ files: 0, why: "later" });
    },
    SLOW,
  );

  it(
    "tells of every request that went out, also when nobody waits for the world any more",
    async () => {
      const { root, data } = codebase("overtaken", ["shop"]);
      const sent = standIn.received.length;
      let told = 0;
      const overtaken = judged(engines.start(data, standIn.endpoint), root, {
        check: () => {
          if (standIn.received.length > sent) throw new Error("Overtaken.");
        },
        asked: (requests) => void (told += requests),
      });
      await expect(overtaken).rejects.toThrow("Overtaken.");
      expect(told).toBe(standIn.received.length - sent);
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
      expect(dialogSays(without.judging)).toBeNull();

      // A closed port on this computer.
      const nowhere = "http://127.0.0.1:9/api/alpha/decisions";
      const offline = await judged(engines.start(data, nowhere), root);
      expect(offline.says).toEqual({});
      expect(offline.judging).toMatchObject({
        files: 0,
        why: "offline",
        spentUsd: 0,
      });
      expect(dialogSays(offline.judging)).toBe(
        "OpenRouter could not be reached.",
      );
      expect(standIn.received.length).toBe(sent);
    },
    SLOW,
  );
});

it(
  "computes a deterministic project.brief over RPC and feeds it cleanly into compose",
  async () => {
    const { root, data } = folderOf("brief-rpc", {
      "README.md": "# Tiny Engine\n\nDeterministic architectural brief test.\n",
      "package.json": '{"name":"tiny-cli","dependencies":{"chalk":"^5.0.0"}}',
      "src/cli/main.ts":
        'import { run } from "../core/run.ts";\nexport const out = run();\n',
      "src/core/run.ts": "export function run(): number {\n  return 7;\n}\n",
    });
    const engine = engines.start(data);
    const [graph, brief, briefAgain] = await Promise.all([
      readGraph(engine, root, true),
      readBrief(engine, root, true),
      readBrief(engine, root, true),
    ]);
    expect(brief).toEqual(briefAgain);
    expect(brief.schemaVersion).toBe(1);
    expect(brief.project.name).toBe("brief-rpc");
    expect(brief.project.readmeSummary).toBe(
      "Deterministic architectural brief test.",
    );
    expect(brief.project.externalStack.js).toContain("chalk");
    expect(brief.clusters.length).toBeGreaterThanOrEqual(2);
    const compact = briefForJev(brief);
    expect(compact.project.name).toBe("brief-rpc");
    const { plan } = compose(graph, CATALOG, undefined, undefined, brief);
    expect(plan.vision).toBeDefined();
    expect(plan.placed.length).toBeGreaterThan(0);
  },
  SLOW,
);

it.each([
  ["one file", { "main.py": "def main():\n    return 1\n" }],
  [
    "loose files",
    {
      "src/a.ts": "export function a(): number {\n  return 1;\n}\n",
      "src/b/c.ts": 'import { a } from "../a.ts";\nexport const c = a();\n',
      "README.md": "# Loose files\n",
    },
  ],
  [
    "words alone",
    {
      "README.md": "# Notes\n\nJust words.\n",
      "docs/guide.md": "# Guide\n",
      "data/config.json": '{ "a": 1 }\n',
    },
  ],
])(
  "a folder with %s gets a land where each of its files stands",
  async (what, files) => {
    const { root, data } = folderOf(what.replace(" ", "-"), files);
    const graph = await readGraph(engines.start(data), root, true);
    const { plan } = compose(graph, CATALOG);
    const stands = new Set(plan.placed.map(({ entity }) => entity.id));
    for (const path of Object.keys(files)) {
      expect(stands).toContain(`file:${path}`);
    }
  },
  SLOW,
);
