import {
  type Asked,
  CATALOG,
  type Says,
  compose,
  judgeBy,
  judgedSoFar,
  nextRound,
  saysOf,
} from "@gaia/plan";
import { type CodeGraph, type GraphNode, type JevAnswer } from "@gaia/schema";
import { describe, expect, it } from "vitest";
import { project } from "./project.ts";

/** Laying out a world takes about a second, and many times that on a busy machine. */
const SLOW = 120_000;

const NOTHING: ReadonlySet<string> = new Set();
const graph = project(
  Array.from({ length: 40 }, (_, i) => {
    const folder = ["", "guide/", "guide/start/", "shop/", "shop/till/"][i % 5];
    return `${folder}f${i}.py`;
  }),
);

/** Answers every question, always the option whose name comes last, and counts the rounds that takes. */
function askedOut(of: CodeGraph): {
  readonly says: Says;
  readonly rounds: number;
} {
  const says: Record<string, Says[string]> = {};
  for (let rounds = 0; ; rounds++) {
    const asked = nextRound({
      graph: of,
      catalog: CATALOG,
      says,
      without: NOTHING,
    });
    if (asked.length === 0) return { says, rounds };
    for (const one of asked) {
      const answers = Object.fromEntries(
        Object.entries(one.questions).map(([id, { options }]) => {
          const last = options.toSorted().at(-1);
          const answer: JevAnswer = {
            type: "choice",
            choice: last as string,
            probabilities: { [last as string]: 1 },
            confidence: 1,
          };
          return [id, answer];
        }),
      );
      Object.assign(
        says,
        saysOf(one, { answers, model: "jev", costUsd: 0, ms: 1 }),
      );
    }
  }
}
const { says, rounds } = askedOut(graph);
const FEW = Object.keys(says).length / 10;

const openIn = (of: CodeGraph): number =>
  judgedSoFar({ graph: of, catalog: CATALOG, says }).open.flatMap(
    ({ questions }) => Object.keys(questions),
  ).length;

/** What a request tells of each thing it asks about. */
const thingsOf = ({ request }: Asked): [string, { path?: string }][] =>
  Object.entries((request.state as { things: object }).things);
const isOfRegions = (one: Asked): boolean =>
  thingsOf(one).some(([name]) => name.startsWith("region"));

const withNodes = (change: (node: GraphNode) => GraphNode): CodeGraph => ({
  ...graph,
  nodes: graph.nodes.map(change),
});

describe("asking what stands for the code", () => {
  it(
    "is done after five rounds, and the world is then what was answered",
    () => {
      expect(rounds).toBe(5);
      expect(openIn(graph)).toBe(0);
      const { placed } = compose(graph, CATALOG, judgeBy(graph, says)).plan;
      const trees = placed.filter((p) => p.kind === "tree");
      expect(trees.length).toBeGreaterThan(0);
      expect(new Set(trees.map((p) => p.chosen.stance))).toEqual(
        new Set(["spreading"]),
      );
    },
    SLOW,
  );

  it(
    "asks nothing anew when code is judged worse, and little when a file moves",
    () => {
      const worse = withNodes((n) => ({
        ...n,
        judged: { value: { importance: null, quality: 0.2, concepts: {} } },
      }));
      expect(openIn(worse)).toBe(0);
      const moved = JSON.parse(
        JSON.stringify(graph).replaceAll("shop/till/f4.py", "shop/f4.py"),
      ) as CodeGraph;
      const kept = {
        ...moved,
        nodes: moved.nodes.map((n, i) => ({
          ...n,
          lineage: (graph.nodes[i] as GraphNode).lineage,
        })),
      };
      // Its new neighbors weigh differently against each other, so some are offered something else.
      expect(openIn(kept)).toBeLessThan(FEW);
    },
    SLOW,
  );

  it(
    "asks about a new function and little else",
    () => {
      const beside = graph.nodes.find((n) => n.id === "def:shop/f3.py#d1");
      const added = {
        ...(beside as GraphNode),
        id: "def:shop/f3.py#brand_new",
        lineage: "shop/f3.py#brand_new",
        name: "brand_new",
      } as GraphNode;
      const open = openIn({ ...graph, nodes: [...graph.nodes, added] });
      expect(open).toBeGreaterThan(0);
      expect(open).toBeLessThan(FEW);
    },
    SLOW,
  );

  /**
   * With up to 96 files in one request and short names for the options, Jev made
   * trees of most files that he had made houses when he was asked about each by
   * itself with every option in full: 4 houses for 120 files, and not 24.
   */
  it(
    "asks about one file in a request, with every option in full, and about all regions at once",
    () => {
      const asked = judgedSoFar({ graph, catalog: CATALOG, says: {} }).open;
      expect(asked.filter(isOfRegions)).toHaveLength(1);
      for (const one of asked.filter((each) => !isOfRegions(each))) {
        const files = thingsOf(one).flatMap(([, { path }]) => path ?? []);
        expect(new Set(files).size).toBeLessThanOrEqual(1);
      }
      const [first] = nextRound({
        graph,
        catalog: CATALOG,
        says: {},
        without: NOTHING,
      });
      const [question] = Object.values((first as Asked).request.questions);
      const { criteria } = question as { criteria: Record<string, string> };
      const home = CATALOG.blocks.find(({ id }) => id === "home");
      expect(criteria["home"]).toBe(home?.says);
    },
    SLOW,
  );

  it(
    "leaves out an answer that is none of what was offered",
    () => {
      const [one] = nextRound({
        graph,
        catalog: CATALOG,
        says: {},
        without: NOTHING,
      });
      const answers = Object.fromEntries(
        Object.keys((one as Asked).questions).map((id): [string, JevAnswer] => [
          id,
          {
            type: "choice",
            choice: "castle",
            probabilities: { castle: 1 },
            confidence: 1,
          },
        ]),
      );
      const response = { answers, model: "jev", costUsd: 0, ms: 1 };
      expect(saysOf(one as Asked, response)).toEqual({});
    },
    SLOW,
  );
});
