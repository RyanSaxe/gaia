import {
  CATALOG,
  type Memory,
  type Placed,
  type Plan,
  type Point,
  type Question,
  buildOf,
  compose,
  memoryFrom,
} from "@gaia/plan";
import type { CodeGraph, GraphNode } from "@gaia/schema";
import { describe, expect, it } from "vitest";
import { project } from "./project.ts";

/** Laying out a world takes about a second, and many times that on a busy machine. */
const SLOW = 120_000;

const PATHS = Array.from({ length: 60 }, (_, i) => {
  const folder = ["", "guide/", "guide/start/", "shop/", "shop/till/"][i % 5];
  return `${folder as string}f${i}.py`;
});
const NEW = "guide/new.py";
const MARKET = Array.from({ length: 50 }, (_, i) => `market/m${i}.py`);
/** Two projects side by side in one, neither of which imports the other. */
const withMarket = (one: CodeGraph, other: CodeGraph): CodeGraph => ({
  ...one,
  nodes: [...one.nodes, ...other.nodes.filter((n) => n.id !== "dir:")],
  edges: [...one.edges, ...other.edges],
});
/** All of the code there ever is. What a file imports does not change when others come and go. */
const ever = withMarket(project([...PATHS, NEW]), project(MARKET));

/** The path of the file that something lies in. */
const fileOf = (id: string): string => id.replace(/^\w+:|#.*$/g, "");
/** The project while it holds only some of its files. */
function holding(is: (path: string) => boolean): CodeGraph {
  const nodes = ever.nodes.filter((node) => {
    if (node.kind !== "dir") return is(fileOf(node.id));
    const isAbove = (path: string): boolean =>
      node.path === "" || path.startsWith(`${node.path}/`);
    return [...PATHS, NEW, ...MARKET].some((p) => is(p) && isAbove(p));
  });
  const edges = ever.edges.filter(
    ({ from, to }) => is(fileOf(from)) && is(fileOf(to)),
  );
  return { ...ever, nodes, edges };
}
const isFirst = (path: string): boolean => PATHS.includes(path);
const graph = holding(isFirst);
const first = compose(graph, CATALOG);

/** What a file would give back. */
const read = (memory: Memory): Memory =>
  memoryFrom(JSON.parse(JSON.stringify(memory)), graph.projectId) as Memory;
const again = (next: CodeGraph, memory = first.memory): Plan =>
  compose(next, CATALOG, undefined, read(memory)).plan;

const isHouse = (p: Placed): boolean => p.stature === "walls";
const between = (a: Placed, b: Placed): number =>
  Math.hypot(a.x - b.x, a.z - b.z);

/** The things of a plan that stand elsewhere in another, by their ids there. */
function moved(
  from: Plan,
  to: Plan,
  nameNow = (id: string): string => id,
): readonly string[] {
  const now = new Map(to.placed.map((p) => [p.entity.id, p]));
  return from.placed
    .map((was) => ({ was, is: now.get(nameNow(was.entity.id)) }))
    .filter(({ was, is }) => is !== undefined && between(was, is) > 0)
    .map(({ was }) => was.entity.id);
}

const housesOf = (plan: Plan): ReadonlySet<string> =>
  new Set(plan.placed.filter(isHouse).map((p) => p.entity.id));

/** Whether a point lies in still water, told by how many times a line from it crosses the shore. */
const isIn = (shore: readonly Point[], x: number, z: number): boolean =>
  shore.filter(([ax, az], i) => {
    const [bx, bz] = shore[(i + 1) % shore.length] as Point;
    return az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax;
  }).length %
    2 ===
  1;

/** Everything that is wrong with where the houses and ways of a plan lie. */
function faultsOf({ placed, ways, ground }: Plan): string[] {
  const houses = placed.filter(isHouse);
  const wet = houses.filter(({ x, z }) =>
    ground.waters.some((w) => isIn(w.shore, x, z)),
  );
  const onWay = houses.filter((h) =>
    ways.some((w) =>
      w.points.some(([x, z]) => Math.hypot(x - h.x, z - h.z) < h.foot + 0.5),
    ),
  );
  const crowded = houses.filter((h) =>
    houses.some((o) => o !== h && between(h, o) < h.foot + o.foot + 2.9),
  );
  const isMet = ([x, z]: Point, own: number): boolean =>
    houses.some((h) => Math.hypot(x - h.x, z - h.z) < h.foot + 9) ||
    ways.some(
      (w, i) => i !== own && w.points.some(([a, b]) => a === x && b === z),
    );
  const loose = ways.filter(
    (w, i) =>
      !isMet(w.points[0] as Point, i) || !isMet(w.points.at(-1) as Point, i),
  );
  return [
    ...wet.map((h) => `${h.entity.id} stands in water`),
    ...onWay.map((h) => `${h.entity.id} stands on a way`),
    ...crowded.map((h) => `${h.entity.id} stands too close to another`),
    ...loose.map((w) => `the way from ${w.from} to ${w.to} leads nowhere`),
  ];
}

/** The graph with a folder under another name. What the engine calls lineage stays with the code. */
function renamed(from: string, to: string): CodeGraph {
  const next = (id: string): string =>
    id.replace(new RegExp(`(?<=^|:)${from}(?=/|$)`), to);
  const nodes = graph.nodes.map((node): GraphNode => {
    if (node.kind === "def") {
      return { ...node, id: next(node.id), file: next(node.file) };
    }
    return node.kind === "block"
      ? node
      : { ...node, id: next(node.id), path: next(node.path) };
  });
  const edges = graph.edges.map((edge) => ({
    ...edge,
    from: next(edge.from),
    to: next(edge.to),
  }));
  return { ...graph, nodes, edges };
}

const inStore = (id: string): string =>
  id.replace(/^(\w+:)shop(?=\/|$)/, "$1store");

const isAnswered = ({ name }: Question): boolean => name === "stands.plot";

const palettes = (plan: Plan): string[] => plan.regions.map((r) => r.palette);

describe("a world that is remembered", () => {
  it(
    "comes out the same when nothing has changed",
    () => {
      const next = compose(graph, CATALOG, undefined, read(first.memory));
      expect(next.plan).toEqual(first.plan);
      expect(next.memory).toEqual(first.memory);
    },
    SLOW,
  );

  it(
    "keeps its houses and nearly everything else when files come and go",
    () => {
      const gone = "shop/f3.py";
      const plan = again(
        holding((p) => p === NEW || (isFirst(p) && p !== gone)),
      );
      expect(plan.placed.map((p) => p.entity.id)).toContain(`file:${NEW}`);
      const elsewhere = moved(first.plan, plan);
      const houses = housesOf(first.plan);
      expect(elsewhere.filter((id) => houses.has(id))).toEqual([]);
      expect(elsewhere.length).toBeLessThan(0.03 * first.plan.placed.length);
      expect(plan.size).toBe(first.plan.size);
      expect(faultsOf(plan)).toEqual([]);
    },
    SLOW,
  );

  it(
    "gives a large new folder land of its own and leaves the rest alone",
    () => {
      const plan = again(holding((p) => isFirst(p) || MARKET.includes(p)));
      expect(plan.regions.map((r) => r.directory)).toContain("market");
      const houses = housesOf(first.plan);
      const elsewhere = moved(first.plan, plan);
      expect(elsewhere.filter((id) => houses.has(id))).toEqual([]);
      expect(faultsOf(plan)).toEqual([]);
    },
    SLOW,
  );

  it(
    "leaves no way that leads nowhere when a folder is gone",
    () => {
      const plan = again(holding((p) => isFirst(p) && !p.startsWith("shop/")));
      expect(moved(first.plan, plan).length).toBeLessThan(
        0.03 * first.plan.placed.length,
      );
      expect(faultsOf(plan)).toEqual([]);
    },
    SLOW,
  );

  it(
    "knows code again under another name, by its place and its look",
    () => {
      const plan = again(renamed("shop", "store"));
      const elsewhere = moved(first.plan, plan, inStore);
      expect(elsewhere.length).toBeLessThan(0.03 * first.plan.placed.length);
      const looks = new Map(
        first.plan.placed.map((p) => [inStore(p.entity.id), buildOf(p).name]),
      );
      const others = plan.placed.filter(
        (p) => looks.get(p.entity.id) !== buildOf(p).name,
      );
      expect(others.map((p) => p.entity.id)).toEqual([]);
    },
    SLOW,
  );

  it(
    "asks again only for what was guessed, and lets an answer win",
    () => {
      const heard: string[] = [];
      const judge = Object.assign(
        (question: Question): Record<string, number> => {
          heard.push(question.name);
          const [option] = Object.keys(question.options).toSorted();
          return { [option as string]: 1 };
        },
        { hasSaid: isAnswered },
      );
      const said = compose(graph, CATALOG, judge, read(first.memory));
      const plots = said.plan.placed.filter((p) => p.seat === "plot");
      const before = new Map(
        first.plan.placed.map((p) => [p.entity.id, p.kind]),
      );
      expect(heard).toContain("stands.plot");
      expect(plots.some((p) => before.get(p.entity.id) !== p.kind)).toBe(true);
      expect(palettes(said.plan)).toEqual(palettes(first.plan));

      heard.length = 0;
      const next = compose(graph, CATALOG, judge, read(said.memory));
      const asked = heard.filter((name) => name === "stands.plot");
      expect(asked.length).toBeLessThan(plots.length / 2);
      expect(JSON.stringify(next.plan)).toBe(JSON.stringify(said.plan));
    },
    SLOW,
  );

  it("is none when it is another project's, of another version or cut short", () => {
    const { memory } = first;
    expect(memoryFrom(memory, "another")).toBeUndefined();
    expect(
      memoryFrom({ ...memory, version: 0 }, graph.projectId),
    ).toBeUndefined();
    const { places: _, ...short } = memory;
    expect(memoryFrom(short, graph.projectId)).toBeUndefined();
    expect(memoryFrom("nothing", graph.projectId)).toBeUndefined();
  });
});
