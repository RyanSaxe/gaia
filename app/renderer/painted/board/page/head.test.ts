import { describe, expect, it } from "vitest";
import type { Judgment } from "../code/judged.ts";
import { type Head, type Word, factsOf, headOf } from "./head.ts";
import { sizesOf } from "./sizes.ts";

const textOf = (words: readonly Word[]): string =>
  words.map(({ text }) => text).join("");
const told = (judgment: Judgment | undefined, users = 0): string[] =>
  factsOf({ users, ...(judgment !== undefined && { judgment }) }).map(textOf);

const wordOf = (quality: number): Word | undefined =>
  factsOf({ judgment: { quality, importance: 0.1 }, users: 0 })[0]?.[1];

describe("what is told of a file", () => {
  it("is only what was judged", () => {
    expect(told({ quality: 0.4, importance: 0.8 }, 1)).toEqual([
      "quality 40",
      "importance 80",
      "used by 1 file",
    ]);
    expect(told({ quality: 0.4, importance: null })).toEqual(["quality 40"]);
    expect(told({ quality: null, importance: null }, 3)).toEqual([
      "not judged",
      "used by 3 files",
    ]);
  });
  it("is nothing for a folder", () => {
    expect(told(undefined)).toEqual([]);
  });
  it("is never rounded up to a number that would be sound, and only a low quality is colored", () => {
    expect(wordOf(0.6999)).toEqual({ text: "69", mark: "low" });
    expect(wordOf(0.7)).toEqual({ text: "70", mark: "score" });
  });
});

describe("the head of a page", () => {
  const facts = factsOf({
    judgment: { quality: 0.5, importance: 0.5 },
    users: 12,
  });
  const head = (name: string, folder: string, width: number): Head => {
    const { title, font } = sizesOf(
      { width, height: 600 },
      { isNarrow: width < 600 },
    );
    return headOf({
      name,
      folder,
      facts,
      title,
      font,
      width,
      widthOf: (text, size) => text.length * size,
    });
  };

  it("stands beside the name where there is room, and is no higher than usual", () => {
    const { lines, more } = head("a.ts", "app/board", 1000);
    expect(lines.map((l) => l.is)).toEqual(["folder", "facts"]);
    expect(more).toBe(0);
  });

  it("goes under the name otherwise, and leaves nothing out", () => {
    const folder = "a-long-folder/within/another/one/and/one-more".repeat(4);
    const { lines, more, size } = head("a-very-long-name.test.ts", folder, 340);
    expect(more).toBeGreaterThan(0);
    const parts = (is: string): string =>
      lines
        .filter((l) => l.is === is)
        .map((l) => textOf(l.words))
        .join("");
    expect(parts("folder")).toBe(folder);
    for (const fact of facts) expect(parts("facts")).toContain(textOf(fact));
    // The name itself is written smaller, so that it ends before the edge.
    const { title } = sizesOf({ width: 340, height: 600 }, { isNarrow: true });
    const end = title.x + "a-very-long-name.test.ts".length * size;
    expect(end).toBeLessThanOrEqual(340);
  });
});
