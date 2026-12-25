import {
  CATALOG,
  type Placed,
  type Plan,
  type Point,
  type Question,
  compose,
} from "@gaia/plan";
import type { CodeGraph, GraphEdge, GraphNode } from "@gaia/schema";
import { describe, expect, it } from "vitest";

const parentOf = (path: string): string =>
  path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";

/** Every folder over a path, the project's own included. */
function foldersOver(path: string): string[] {
  const folder = parentOf(path);
  return folder === "" ? [""] : [folder, ...foldersOver(folder)];
}

/** A project of plain functions, four in each file, whose files import one another. */
function project(paths: readonly string[], projectId = "plain"): CodeGraph {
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

/** Laying out a world takes about a second, and many times that on a busy machine. */
const SLOW = 60_000;

const PATHS = Array.from({ length: 60 }, (_, i) => {
  const folder = ["", "guide/", "guide/start/", "shop/", "shop/till/"][i % 5];
  return `${folder}f${i}.py`;
});
const graph = project(PATHS);
const plan = compose(graph, CATALOG);

const between = (a: Placed, b: Placed): number =>
  Math.hypot(a.x - b.x, a.z - b.z);
const houses = plan.placed.filter((p) => p.stature === "walls");

/** Whether a point lies in still water, told by how many times a line from it crosses the shore. */
const isIn = (shore: readonly Point[], x: number, z: number): boolean =>
  shore.filter(([ax, az], i) => {
    const [bx, bz] = shore[(i + 1) % shore.length] as Point;
    return az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax;
  }).length %
    2 ===
  1;

/** How many groups the regions fall into when one walks only on ways. */
function groupsOnFoot({ regions, ways }: Plan): number {
  const next = new Map<string, string>();
  const end = (id: string): string => {
    const to = next.get(id);
    return to === undefined ? id : end(to);
  };
  for (const { from, to } of ways) {
    if (end(from) !== end(to)) next.set(end(from), end(to));
  }
  return new Set(regions.map((r) => end(r.lead))).size;
}

describe("the plan of a painted world", () => {
  it(
    "is the same whenever it is made, and another project's with the same files is not",
    () => {
      expect(compose(graph, CATALOG)).toEqual(plan);
      const other = compose(project(PATHS, "another"), CATALOG);
      expect(other.regions.map((r) => r.chosen)).not.toEqual(
        plan.regions.map((r) => r.chosen),
      );
    },
    SLOW,
  );

  it("gives every file and definition one place on the land", () => {
    const stands = plan.placed.map((p) => p.entity.id);
    expect(new Set(stands).size).toBe(stands.length);
    const code = graph.nodes.filter((n) => n.kind !== "dir").map((n) => n.id);
    expect(code.filter((id) => !stands.includes(id))).toEqual([]);
  });

  it("builds no house in the water, on a way or in another house", () => {
    const { waters } = plan.ground;
    const steps = plan.ways.flatMap((way) => way.points);
    for (const house of houses) {
      const { x, z, foot } = house;
      expect(waters.filter((w) => isIn(w.shore, x, z))).toEqual([]);
      const nearest = Math.min(
        ...steps.map((step) => Math.hypot(step[0] - x, step[1] - z)),
      );
      expect(nearest).toBeGreaterThan(foot);
      const crowding = houses.filter(
        (h) => h !== house && between(h, house) < h.foot + foot,
      );
      expect(crowding).toEqual([]);
    }
  });

  it(
    "leads to every region on foot, also where no code links to any other",
    () => {
      expect(plan.regions.length).toBeGreaterThan(1);
      expect(groupsOnFoot(plan)).toBe(1);
      expect(groupsOnFoot(compose({ ...graph, edges: [] }, CATALOG))).toBe(1);
    },
    SLOW,
  );

  it(
    "follows whoever judges wherever there is a choice",
    () => {
      const offered = new Set<string>();
      const judge = ({ options, about }: Question): Record<string, number> => {
        if ("rock" in options) offered.add(about);
        const [first] = Object.keys(options);
        return { ["rock" in options ? "rock" : (first as string)]: 1 };
      };
      const { placed } = compose(graph, CATALOG, judge);
      const stones = placed.filter(
        (p) => p.seat === "company" && offered.has(p.entity.id),
      );
      expect(stones.length).toBeGreaterThan(0);
      expect(new Set(stones.map((p) => p.kind))).toEqual(new Set(["rock"]));
    },
    SLOW,
  );
});
