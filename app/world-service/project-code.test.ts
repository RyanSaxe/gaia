import { describe, expect, it } from "vitest";
import type { CodeGraph, DefNode } from "@gaia/schema";
import {
  type Concept,
  packCode,
  projectCode,
  unpackCode,
} from "./project-code.ts";

type Concepts = Readonly<Record<string, number | null>>;

/** A file with one function for each set of concepts. */
function graphOf(all: readonly Concepts[]): CodeGraph {
  const common = { lineage: "", measures: { lines: 1 } };
  return {
    projectId: "p",
    name: "p",
    nodes: [
      {
        ...common,
        kind: "file",
        id: "file:a.ts",
        path: "a.ts",
        language: null,
        bytes: 1,
        hash: "",
        binary: false,
        unparsed: 0,
        conventions: [],
      },
      ...all.map((concepts, i): DefNode => ({
        ...common,
        kind: "def",
        id: `def:a.ts#f${i}`,
        file: "file:a.ts",
        name: `f${i}`,
        role: "function",
        span: { start: i + 1, end: i + 1 },
        signature: "",
        exported: true,
        judged: { value: { importance: 0.5, quality: 0.5, concepts } },
      })),
    ],
    edges: [],
    pending: [],
  };
}
const lowOf = (all: readonly Concepts[]): (readonly Concept[])[] =>
  projectCode(graphOf(all), { "a.ts": "x" }).definitions.map((d) => d.low);

describe("the concepts in which a definition is low", () => {
  it("are those it lacks alone, not those that nearly all lack", () => {
    const [first, second] = lowOf(
      Array.from({ length: 40 }, (_, i) => ({
        robustness: 0,
        testability: i === 0 ? 0.3 : 0.9,
      })),
    );
    expect(first).toEqual([{ name: "testability", score: 0.3 }]);
    expect(second).toEqual([]);
  });
  it("are none in good code, whose lowest is still good", () => {
    const good = Array.from({ length: 40 }, (_, i) => ({
      readability: 0.8 + i / 400,
    }));
    expect(lowOf(good)[0]).toEqual([]);
  });
});

describe("the code of a project", () => {
  it("is the same after its way through bytes", () => {
    const code = projectCode(graphOf([{ cohesion: null }]), {
      "a.ts": "é\r\n日本\r\n",
    });
    expect(unpackCode(packCode(code))).toEqual(code);
    expect(code.files[0]?.text).toBe("é\n日本");
  });
  it("can't be made while a text is missing", () => {
    expect(() => projectCode(graphOf([]), {})).toThrow("a.ts has no text");
  });
});
