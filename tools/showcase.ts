// Writes the synthetic showcase and its repaired variant, or judges it and keeps
// its graph, which `pnpm painted-checksum` builds from
// (docs/reference/showcase.md).
// Keep variants in separate stores so held judgments do not cross between them.
// Usage: pnpm showcase --code DIR [--v1 fixed]
//        GAIA_DATA_DIR=dir pnpm showcase --judge jev|local [--v1 fixed] [--spend-up-to 0.4]

import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { createInterface } from "node:readline";
import { parseArgs } from "node:util";
import type { CodeGraph, GraphNode, UnderstandProgress } from "@gaia/schema";
import { showcaseFiles } from "../app/example/files.ts";
import { createEngineClient } from "../app/world-service/engine-client.ts";
import { startOpenRouterStandIn } from "./openrouter-stand-in.ts";
import { engineBinary } from "./engine-binary.ts";
import { cargoEnv } from "./cargo-env.ts";

const repo = resolve(import.meta.dirname, "..");
const fixtures = resolve(repo, "app/renderer/terrain/fixtures");
const args = parseArgs({
  options: {
    code: { type: "string" },
    judge: { type: "string" },
    v1: { type: "string" },
    "spend-up-to": { type: "string" },
  },
}).values;
if (args.v1 !== undefined && args.v1 !== "broken" && args.v1 !== "fixed") {
  throw new Error("--v1 is broken (the default) or fixed.");
}
const fixedV1 = args.v1 === "fixed";
const files = showcaseFiles(
  readFileSync(resolve(repo, "app/example/code.txt"), "utf8"),
);
if (fixedV1) {
  const fixed = showcaseFiles(
    readFileSync(resolve(fixtures, "showcase-code-v1-fixed.txt"), "utf8"),
  );
  const broken = [...files.keys()].filter((path) => path.startsWith("v1/"));
  if (broken.join("\n") !== [...fixed.keys()].join("\n")) {
    throw new Error(
      "The fixed v1 must hold exactly the files the broken one does, in the same order, so the land lays out the same.",
    );
  }
  for (const [path, text] of fixed) files.set(path, text);
}

type JudgedValue = NonNullable<NonNullable<GraphNode["judged"]>["value"]>;

function judgedStand(
  n: GraphNode,
): { judged: { value: JudgedValue } } | Record<string, never> {
  return n.judged?.value === undefined
    ? {}
    : { judged: { value: n.judged.value } };
}

function keepLayoutEdge(e: CodeGraph["edges"][number]): boolean {
  return (
    e.kind === "imports" ||
    ((e.kind === "calls" || e.kind === "references") && e.to.startsWith("def:"))
  );
}

/**
 * Reduces the graph to what the layout reads. It keeps directories, files and
 * definitions with only the understanding pass's importance and quality, the
 * imports between files, and the calls and references into definitions. A
 * definition's building or landmark scales with its incoming calls, as a
 * file's scales with its importers. Blocks and other edges are dropped, and
 * each definition keeps only the fields that place and size it.
 */
function judgedGraph(graph: CodeGraph): CodeGraph {
  const nodes = graph.nodes.flatMap((n): GraphNode[] => {
    switch (n.kind) {
      case "block":
        return [];
      case "def":
        return [
          {
            kind: "def",
            id: n.id,
            lineage: n.lineage,
            file: n.file,
            ...(n.parent === undefined ? {} : { parent: n.parent }),
            name: n.name,
            role: n.role,
            span: n.span,
            signature: n.signature,
            ...(n.doc === undefined ? {} : { doc: n.doc }),
            exported: n.exported,
            measures: { lines: n.measures.lines },
            ...judgedStand(n),
          },
        ];
      case "dir":
      case "file": {
        const { judged: _, ...rest } = n;
        return [{ ...rest, ...judgedStand(n) }];
      }
      default:
        return n satisfies never;
    }
  });
  return {
    ...graph,
    nodes,
    edges: graph.edges.filter(keepLayoutEdge),
    pending: [],
  };
}

/** Writes the showcase's source to a folder outside Gaia's repository. */
function writeCode(dir: string): void {
  const inside = relative(repo, dir);
  const outside =
    inside === ".." || inside.startsWith(`..${sep}`) || isAbsolute(inside);
  if (!outside && !inside.split(sep).includes("node_modules")) {
    throw new Error(
      `Write the showcase's code outside Gaia's repository or under node_modules, or Gaia's own world reads it: ${dir}.`,
    );
  }
  for (const [path, text] of files) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
}

if (args.code !== undefined) {
  writeCode(resolve(args.code));
  console.log(
    `showcase: wrote the showcase's ${files.size} files to ${resolve(args.code)}`,
  );
  process.exit(0);
}

const judge = args.judge;
if (judge !== "jev" && judge !== "local") {
  throw new Error(
    "Write the showcase's source (--code DIR) or judge it (--judge jev|local).",
  );
}
const data = process.env.GAIA_DATA_DIR;
if (data === undefined) {
  throw new Error(
    "Set GAIA_DATA_DIR to the store that keeps Jev's answers about the showcase, so a later run asks only what changed.",
  );
}
// The showcase uses the same folder on every run, so the store keeps its answers under the same project. The folder's
// name is the codebase's name, as a checkout's folder is.
const root = resolve(data, "gaia");
writeCode(root);

const standIn =
  judge === "local" ? await startOpenRouterStandIn({ delayMs: 0 }) : undefined;
execFileSync("cargo", ["build", "-p", "gaia-engine", "--release", "--quiet"], {
  cwd: repo,
  env: cargoEnv(),
  stdio: "inherit",
});
const engine: ChildProcess = spawn(engineBinary(repo, "release"), ["rpc"], {
  env: {
    ...process.env,
    GAIA_DATA_DIR: resolve(data),
    ...(standIn === undefined
      ? {}
      : { GAIA_JEV: "live", GAIA_JEV_ENDPOINT: standIn.endpoint }),
  },
  stdio: ["pipe", "pipe", "inherit"],
});
const client = createEngineClient((line) => engine.stdin?.write(`${line}\n`));
if (engine.stdout !== null) {
  createInterface({ input: engine.stdout }).on("line", (line) =>
    client.receive(line),
  );
}

try {
  const status = await client.call("jev.status", {});
  if (!status.live || !status.key) {
    throw new Error("Jev needs GAIA_JEV=live and OPENROUTER_API_KEY.");
  }
  const { estimate } = await client.call("understanding.plan", { root });
  const needed = estimate.estimatedUsd * 2;
  console.error(
    `showcase: about ${estimate.requests} requests, about $${estimate.estimatedUsd.toFixed(4)}`,
  );
  const allowed = Number(args["spend-up-to"] ?? "0");
  if (judge === "jev" && !(allowed >= needed)) {
    throw new Error(
      `Refusing to spend: pass --spend-up-to ${needed.toFixed(4)} or more to ask Jev.`,
    );
  }
  let slice: UnderstandProgress;
  do {
    slice = await client.call("understanding.next", { root });
    const isStuck =
      slice.left > 0 && slice.sent === 0 && slice.settled.length === 0;
    if (slice.failed > 0 || isStuck) {
      throw new Error(`Jev failed: ${JSON.stringify(slice.failures)}`);
    }
  } while (slice.left > 0);
  const read = await client.call("project.graph", { root, judged: true });
  const snapshot: CodeGraph = { ...judgedGraph(read), projectId: "showcase" };
  // The first variant is also the example that comes with the app.
  const file = fixedV1
    ? resolve(fixtures, "showcase-fixed-graph.json")
    : resolve(repo, "app/example/graph.json");
  writeFileSync(file, `${JSON.stringify(snapshot)}\n`);
  console.log(`showcase: kept the judged graph in ${relative(repo, file)}`);
} finally {
  engine.kill();
  await standIn?.close();
}
