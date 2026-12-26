import {
  CATALOG,
  type Judge,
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
/** Meters between the places that a walk is tried on. */
const STRIDE = 1;

/** The houses whose door nobody comes to who sets out from the first one. One may wade through a brook, but not cross still water, a wall, anything tall or the land's edge. */
function outOfReach({ placed, ground, size }: Plan): string[] {
  const { min, step, n, region } = ground.grid;
  const across = Math.ceil(size / STRIDE);
  const at = (x: number, z: number): number =>
    Math.floor((z + size / 2) / STRIDE) * across +
    Math.floor((x + size / 2) / STRIDE);
  const isLand = (x: number, z: number): boolean => {
    const cell =
      Math.floor((z - min) / step) * n + Math.floor((x - min) / step);
    return (region[cell] ?? -1) >= 0;
  };
  const shut = Uint8Array.from({ length: across ** 2 }, (_, q) => {
    const x = ((q % across) + 0.5) * STRIDE - size / 2;
    const z = (Math.floor(q / across) + 0.5) * STRIDE - size / 2;
    const isWet = ground.waters.some((w) => isIn(w.shore, x, z));
    const isTaken = placed.some(
      (p) => p.stature !== "low" && Math.hypot(p.x - x, p.z - z) < p.foot + 0.3,
    );
    return isLand(x, z) && !isWet && !isTaken ? 0 : 1;
  });
  const doorOf = ({ x, z, foot, turn }: Placed): number[] =>
    [1, 2, 3].map((far) =>
      at(x + Math.sin(turn) * (foot + far), z + Math.cos(turn) * (foot + far)),
    );
  const houses = placed.filter(isHouse);
  const reached = new Set(
    doorOf(houses[0] as Placed).filter((q) => shut[q] === 0),
  );
  for (const q of reached) {
    for (const next of [q - 1, q + 1, q - across, q + across]) {
      if (shut[next] === 0) reached.add(next);
    }
  }
  return houses
    .filter((house) => !doorOf(house).some((q) => reached.has(q)))
    .map((house) => house.entity.id);
}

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

/** What stands for each piece of code. */
const kindsOf = (plan: Plan): Record<string, string> =>
  Object.fromEntries(plan.placed.map((p) => [p.entity.id, p.kind]));

const thingIn = (of: Plan, id: string): Placed =>
  of.placed.find((p) => p.entity.id === id) as Placed;

/** Somebody who has read the code and answers everything, always with the option whose name comes first, or last. */
const answering = (isFirstNamed: boolean): Judge =>
  Object.assign(
    ({ options }: Question): Record<string, number> => {
      const names = Object.keys(options).toSorted();
      return { [(isFirstNamed ? names[0] : names.at(-1)) as string]: 1 };
    },
    { hasSaid: (): boolean => true },
  );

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
    "lets a person walk to every house, old and new, change after change",
    () => {
      const steps = [
        graph,
        holding((p) => isFirst(p) || p === NEW),
        holding((p) => p !== "shop/f3.py"),
        holding((p) => !p.startsWith("guide/start/")),
      ];
      let memory: Memory | undefined;
      for (const step of steps) {
        const next = compose(step, CATALOG, undefined, memory);
        expect(outOfReach(next.plan)).toEqual([]);
        memory = read(next.memory);
      }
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

      // What an answer has settled holds, whatever is said the next time.
      const contrary = Object.assign(
        (question: Question): Record<string, number> => {
          const option = Object.keys(question.options).toSorted().at(-1);
          return { [option as string]: 1 };
        },
        { hasSaid: isAnswered },
      );
      const later = compose(graph, CATALOG, contrary, read(said.memory));
      expect(JSON.stringify(later.plan)).toBe(JSON.stringify(said.plan));

      heard.length = 0;
      const next = compose(graph, CATALOG, judge, read(said.memory));
      expect(heard).not.toContain("stands.plot");
      expect(JSON.stringify(next.plan)).toBe(JSON.stringify(said.plan));
    },
    SLOW,
  );

  it(
    "holds what was answered while other code comes and goes",
    () => {
      const before = compose(graph, CATALOG, answering(true));
      const more = holding((p) => isFirst(p) || MARKET.includes(p));
      const contrary = answering(false);
      const grown = compose(more, CATALOG, contrary, read(before.memory));
      const after = compose(graph, CATALOG, contrary, read(grown.memory));
      expect(kindsOf(after.plan)).toEqual(kindsOf(before.plan));
    },
    SLOW,
  );

  it(
    "follows a file to its new name when another takes the old one",
    () => {
      const [old, next] = ["guide/f1.py", "guide/moved.py"];
      const code = renamed(old, next);
      const newcomer = graph.nodes
        .filter((n) => n.kind !== "dir" && fileOf(n.id) === old)
        .map((n) => ({ ...n, lineage: `${n.lineage}, another` }));
      const plan = again({ ...code, nodes: [...code.nodes, ...newcomer] });
      const was = thingIn(first.plan, `file:${old}`);
      expect(between(thingIn(plan, `file:${next}`), was)).toBe(0);
      expect(between(thingIn(plan, `file:${old}`), was)).toBeGreaterThan(0);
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
