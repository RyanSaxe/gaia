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
  readonly perRound: readonly (readonly Asked[])[];
} {
  const says: Record<string, Says[string]> = {};
  const perRound: Asked[][] = [];
  for (let rounds = 0; ; rounds++) {
    const asked = nextRound({
      graph: of,
      catalog: CATALOG,
      says,
      without: NOTHING,
    });
    if (asked.length === 0) return { says, rounds, perRound };
    perRound.push(asked);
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
const { says, rounds, perRound } = askedOut(graph);
const FEW = Object.keys(says).length / 10;

const openIn = (of: CodeGraph): number =>
  judgedSoFar({ graph: of, catalog: CATALOG, says }).open.flatMap(
    ({ questions }) => Object.keys(questions),
  ).length;

/** What a request tells of each thing it asks about. */
const thingsOf = ({ request }: Asked): [string, { path?: string }][] =>
  Object.entries((request.state as { things: object }).things);
const filesIn = (one: Asked): number =>
  new Set(thingsOf(one).flatMap(([, { path }]) => path ?? [])).size;
const criteriaIn = (one: Asked): [string, string][] =>
  Object.values(one.request.questions).flatMap((q) =>
    Object.entries((q as { criteria: Record<string, string> }).criteria),
  );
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
      const working = placed.filter((p) => p.kind === "working");
      expect(working.length).toBeGreaterThan(0);
      expect(new Set(working.map((p) => p.chosen.kind))).toEqual(
        new Set(["workshop"]),
      );
      const yardcraft = placed.filter((p) => p.kind === "yardcraft");
      expect(yardcraft.length).toBeGreaterThan(0);
      expect(new Set(yardcraft.map((p) => p.chosen.kind))).toEqual(
        new Set(["trellis-row"]),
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
   * With many files in one request in round 0 or short names for the options,
   * Jev turned houses into trees and skewed shrubs and flowers. Round 0 stays
   * at one file per request, regions share one request, and rounds 2-4 pack up
   * to four files per request while keeping every option in full and hoisting
   * repeated notes once into `state.notes`.
   */
  it(
    "asks round 0 one file at a time, all regions at once, and rounds 2-4 up to four files with full options",
    () => {
      const allOpen = judgedSoFar({ graph, catalog: CATALOG, says: {} }).open;
      const regionRequests = allOpen.filter(isOfRegions);
      expect(regionRequests).toHaveLength(1);
      const regionThingNames = thingsOf(regionRequests[0] as Asked).map(
        ([name]) => name,
      );
      expect(regionThingNames).toContain("whole world");
      expect(regionThingNames).toContain("region 1");
      const round0 = perRound[0] ?? [];
      for (const one of round0) {
        const files = thingsOf(one).flatMap(([, { path }]) => path ?? []);
        expect(new Set(files).size).toBeLessThanOrEqual(1);
      }
      const [first] = round0;
      const [question] = Object.values((first as Asked).request.questions);
      const { criteria } = question as { criteria: Record<string, string> };
      const home = CATALOG.blocks.find(({ id }) => id === "home");
      expect(criteria["home"]).toBe(home?.says);

      const later = perRound.slice(2).flat();
      const fileCounts = later.map(filesIn);
      expect(Math.max(...fileCounts)).toBeGreaterThan(1);
      expect(Math.max(...fileCounts)).toBeLessThanOrEqual(4);
      expect(
        later.every((one) => Object.keys(one.request.questions).length <= 48),
      ).toBe(true);
      const hasNotes = later.some((one) => {
        const { notes } = one.request.state as {
          notes?: Record<string, string>;
        };
        return notes !== undefined && Object.keys(notes).length > 0;
      });
      expect(hasNotes).toBe(true);
      const allCriteria = later.flatMap(criteriaIn);
      expect(allCriteria.every(([opt, desc]) => desc.length > opt.length)).toBe(
        true,
      );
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
