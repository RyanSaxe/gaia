import { expect, it } from "vitest";
import type { Part } from "../code/judged.ts";
import { saysOf } from "./remark.ts";

const told = (known: Partial<Part>): string[] => {
  const part = { line: 1, end: 9, name: "f", role: "function", users: 0 };
  const none = { quality: null, importance: null, low: [] };
  return saysOf({ ...part, ...none, ...known }).map(
    ({ name, score }) => `${name} ${score}`,
  );
};

it("a remark has only what was judged, each as a number under its real name", () => {
  const low = [
    { name: "readability", score: 0.36 },
    { name: "coupling", score: 0.2 },
  ];
  expect(told({ quality: 0.4, importance: 0.8, low })).toEqual([
    "quality 40",
    "importance 80",
    "readability 36",
    "loose coupling 20",
  ]);
  expect(told({ importance: 0.8 })).toEqual(["importance 80"]);
  expect(told({})).toEqual([]);
});
