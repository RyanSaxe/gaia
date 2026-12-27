import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve, sep } from "node:path";
import type { CodeGraph } from "@gaia/schema";
import { expect, it, onTestFinished } from "vitest";
import graph from "../app/example/graph.json";

const repo = resolve(import.meta.dirname, "..");

it("the showcase's code is the one it was judged from: run pnpm showcase --judge jev after changing it", () => {
  const folder = mkdtempSync(join(tmpdir(), "gaia-showcase-"));
  onTestFinished(() => rmSync(folder, { recursive: true }));
  const write = ["--import", "tsx", "tools/showcase.ts", "--code", folder];
  execFileSync(process.execPath, write, { cwd: repo, stdio: "pipe" });
  const written = readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((one) => one.isFile())
    .map(({ parentPath, name }) => join(parentPath, name));
  const lines = written.map((path): [string, number] => [
    relative(folder, path).split(sep).join("/"),
    readFileSync(path, "utf8").split("\n").length - 1,
  ]);
  const judged = (graph as unknown as CodeGraph).nodes.flatMap((node) =>
    node.kind === "file" ? [[node.path, node.measures.lines] as const] : [],
  );
  expect(new Map(lines)).toEqual(new Map(judged));
});
