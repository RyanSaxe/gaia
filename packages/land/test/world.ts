// A small world to stand on: a project of plain functions in a few folders.

import { CATALOG, type Plan, compose } from "@gaia/plan";
import type { CodeGraph, GraphNode } from "@gaia/schema";

const FOLDERS = ["", "guide", "guide/start", "shop", "shop/till"] as const;

const fileIn = (i: number): string => {
  const folder = FOLDERS[i % FOLDERS.length] as string;
  return folder === "" ? `f${i}.py` : `${folder}/f${i}.py`;
};

function graphOf(files: number): CodeGraph {
  const paths = Array.from({ length: files }, (_, i) => fileIn(i));
  const nodes = [
    ...FOLDERS.map((path): GraphNode => ({
      kind: "dir",
      id: `dir:${path}`,
      lineage: path,
      path,
      measures: { lines: 1 },
    })),
    ...paths.flatMap((path, i): GraphNode[] => [
      {
        kind: "file",
        id: `file:${path}`,
        lineage: path,
        path,
        language: "python",
        bytes: 1000,
        hash: path,
        binary: false,
        unparsed: 0,
        conventions: [],
        measures: { lines: 60 + ((i * 37) % 200) },
      },
      ...[0, 1, 2, 3].map((k): GraphNode => ({
        kind: "def",
        id: `def:${path}#d${k}`,
        lineage: `${path}#d${k}`,
        file: `file:${path}`,
        name: `d${k}`,
        role: "function",
        span: { start: 10 * k + 1, end: 10 * k + 9 },
        signature: `def d${k}()`,
        exported: true,
        measures: { lines: 8 + 5 * k },
      })),
    ]),
  ];
  return {
    projectId: "plain",
    name: "plain",
    nodes,
    edges: paths.slice(1).map((path, i) => ({
      kind: "imports",
      from: `file:${path}`,
      to: `file:${paths[i >> 1] as string}`,
      by: { by: "rule" },
    })),
    pending: [],
  };
}

export const planOf = (files: number): Plan =>
  compose(graphOf(files), CATALOG).plan;
