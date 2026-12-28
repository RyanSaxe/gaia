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

/** Answers every question in the chosen mode, always the option whose name comes last, and counts the rounds that takes. */
function askedOut(
  of: CodeGraph,
  mode: "coherent" | "full" = "coherent",
): {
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
      mode,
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
const { says, rounds, perRound } = askedOut(graph, "coherent");
const FEW = Math.max(5, Math.ceil(Object.keys(says).length * 0.3));

const openIn = (of: CodeGraph): number =>
  judgedSoFar({
    graph: of,
    catalog: CATALOG,
    says,
    mode: "coherent",
  }).open.flatMap(({ questions }) => Object.keys(questions)).length;

/** What a request tells of each thing it asks about. */
const thingsOf = ({ request }: Asked): [string, { path?: string }][] =>
  Object.entries((request.state as { things: object }).things);
const criteriaIn = (one: Asked): [string, string][] =>
  Object.values(one.request.questions).flatMap((q) =>
    Object.entries((q as { criteria: Record<string, string> }).criteria),
  );
const isOfRegions = (one: Asked): boolean =>
  thingsOf(one).some(([name]) => name.startsWith("region"));
const isOfVision = (one: Asked): boolean =>
  thingsOf(one).some(([name]) => name === "whole world");

const withNodes = (change: (node: GraphNode) => GraphNode): CodeGraph => ({
  ...graph,
  nodes: graph.nodes.map(change),
});

describe("asking what stands for the code", () => {
  it(
    "completes coherent multi-stage dialogue (vision -> districts -> packed hero plots -> hero looks) and settles world answers",
    () => {
      expect(rounds).toBe(4);
      expect(openIn(graph)).toBe(0);
      const { plan } = compose(graph, CATALOG, judgeBy(graph, says));
      expect(plan.vision).toBeDefined();
      const working = plan.placed.filter((p) => p.kind === "working");
      expect(working.length).toBeGreaterThan(0);
      expect(new Set(working.map((p) => p.chosen.kind))).toEqual(
        new Set(["workshop"]),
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
    "settles a new minor function deterministically without extra Jev spend",
    () => {
      const beside = graph.nodes.find((n) => n.id === "def:shop/f3.py#d1");
      const added = {
        ...(beside as GraphNode),
        id: "def:shop/f3.py#brand_new",
        lineage: "shop/f3.py#brand_new",
        name: "brand_new",
      } as GraphNode;
      const open = openIn({ ...graph, nodes: [...graph.nodes, added] });
      expect(open).toBeLessThan(FEW);
    },
    SLOW,
  );

  it(
    "asks Stage 0 World Vision first, then districts with vision context, then packed hero plots with district kit context, then hero looks",
    () => {
      const allOpen = judgedSoFar({
        graph,
        catalog: CATALOG,
        says: {},
        mode: "coherent",
      }).open;
      const visionRequests = allOpen.filter(isOfVision);
      expect(visionRequests).toHaveLength(1);
      const regionRequests = allOpen.filter(isOfRegions);
      expect(regionRequests).toHaveLength(1);
      expect(
        (regionRequests[0] as Asked).request.state as { vision?: unknown },
      ).toHaveProperty("vision");

      const stage0 = perRound[0] ?? [];
      expect(stage0).toHaveLength(1);
      expect(stage0.every(isOfVision)).toBe(true);

      const stage1 = perRound[1] ?? [];
      expect(stage1).toHaveLength(1);
      expect(stage1.every(isOfRegions)).toBe(true);

      const stage2 = perRound[2] ?? [];
      expect(stage2.length).toBeGreaterThan(0);
      // Hero plots are packed into multi-file requests and every plot carries its settled district kit.
      const totalGroundQuestions = stage2.reduce(
        (n, one) => n + Object.keys(one.questions).length,
        0,
      );
      expect(stage2.length).toBeLessThan(totalGroundQuestions);
      for (const one of stage2) {
        const entries = Object.values(
          (
            one.request.state as {
              things: Record<string, Record<string, unknown>>;
            }
          ).things,
        );
        expect(entries.length).toBeGreaterThan(0);
        for (const told of entries) {
          expect(told).toHaveProperty("district vernacular");
          expect(told).toHaveProperty("district ecology");
          expect(told).toHaveProperty("district civic theme");
        }
      }

      const allCriteria = perRound.flat().flatMap(criteriaIn);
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
