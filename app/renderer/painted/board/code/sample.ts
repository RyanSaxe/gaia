// Small projects for the tests of the board.

import type { CodeGraph, GraphEdge, GraphNode } from "@gaia/schema";
import {
  type ProjectCode,
  projectCode,
} from "../../../../world-service/project-code.ts";

export interface Judged {
  readonly quality: number | null;
  readonly importance: number | null;
}
export interface SampleDefinition {
  readonly path: string;
  readonly line: number;
  readonly end?: number;
  readonly name: string;
  readonly role?: string;
  readonly judged?: Judged;
}
export interface Sample {
  /** Texts by path. Null for a file that is no text. */
  readonly files: Readonly<Record<string, string | null>>;
  readonly definitions?: readonly SampleDefinition[];
  /** From a line of one file to another file, or to a folder if it ends with a slash. */
  readonly imports?: readonly (readonly [
    from: string,
    line: number,
    to: string,
  ])[];
  /** From a line of a file to a definition. */
  readonly calls?: readonly (readonly [
    from: string,
    line: number,
    path: string,
    name: string,
  ])[];
  readonly judged?: Readonly<Record<string, Judged>>;
}

const judgment = (judged: Judged | undefined): Pick<GraphNode, "judged"> =>
  judged === undefined
    ? {}
    : { judged: { value: { ...judged, concepts: {} } } };

function nodesOf({ files, definitions = [], judged }: Sample): GraphNode[] {
  const common = { lineage: "", measures: { lines: 1 } };
  const paths = Object.keys(files);
  const folders = new Set(
    paths.flatMap((p) =>
      p.split("/").map((_, i, all) => all.slice(0, i).join("/")),
    ),
  );
  return [
    ...[...folders].map((path): GraphNode => ({
      ...common,
      kind: "dir",
      id: `dir:${path}`,
      path,
    })),
    ...paths.map((path): GraphNode => ({
      ...common,
      ...judgment(judged?.[path]),
      kind: "file",
      id: `file:${path}`,
      path,
      language: null,
      bytes: 1,
      hash: path,
      binary: files[path] === null,
      unparsed: 0,
      conventions: [],
    })),
    ...definitions.map((d): GraphNode => ({
      ...common,
      ...judgment(d.judged),
      kind: "def",
      id: `def:${d.path}#${d.name}`,
      file: `file:${d.path}`,
      name: d.name,
      role: d.role ?? "function",
      span: { start: d.line, end: d.end ?? d.line },
      signature: "",
      exported: true,
    })),
  ];
}

const edge = (
  kind: GraphEdge["kind"],
  from: string,
  line: number,
  to: string,
): GraphEdge => ({
  from: `file:${from}`,
  to,
  kind,
  by: { by: "rule" },
  at: { start: line, end: line },
});

export function graphOf(sample: Sample): CodeGraph {
  const { imports = [], calls = [] } = sample;
  return {
    projectId: "sample",
    name: "sample",
    nodes: nodesOf(sample),
    edges: [
      ...imports.map(([from, line, to]) =>
        edge(
          "imports",
          from,
          line,
          to.endsWith("/") ? `dir:${to.slice(0, -1)}` : `file:${to}`,
        ),
      ),
      ...calls.map(([from, line, path, name]) =>
        edge("calls", from, line, `def:${path}#${name}`),
      ),
    ],
    pending: [],
  };
}

export const codeOf = (sample: Sample): ProjectCode =>
  projectCode(graphOf(sample), sample.files);
