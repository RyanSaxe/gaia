import type { CodeGraph, GraphEdge, GraphNode } from "@gaia/schema";

const parentOf = (path: string): string =>
  path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";

/** Every folder over a path, the project's own included. */
function foldersOver(path: string): string[] {
  const folder = parentOf(path);
  return folder === "" ? [""] : [folder, ...foldersOver(folder)];
}

/** A project of plain functions, four in each file, whose files import one another. */
export function project(
  paths: readonly string[],
  projectId = "plain",
): CodeGraph {
  const folders = [...new Set(paths.flatMap(foldersOver))];
  const nodes: GraphNode[] = [
    ...folders.map((path): GraphNode => ({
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
  const edges = paths.slice(1).map((path, i): GraphEdge => ({
    kind: "imports",
    from: `file:${path}`,
    to: `file:${paths[i >> 1] as string}`,
    by: { by: "rule" },
  }));
  return { projectId, name: "plain", nodes, edges, pending: [] };
}
