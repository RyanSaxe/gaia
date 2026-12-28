import { describe, expect, it } from "vitest";
import type { Judgment } from "../code/judged.ts";
import { type Head, type Word, factsOf, headOf } from "./head.ts";
import { sizesOf } from "./sizes.ts";

const textOf = (words: readonly Word[]): string =>
  words.map(({ text }) => text).join("");
const told = (
  judgment: Judgment | undefined,
  [places, users] = [0, 0],
): string[] =>
  factsOf({ users, places, ...(judgment !== undefined && { judgment }) }).map(
    textOf,
  );

const wordOf = (quality: number): Word | undefined =>
  factsOf({
    judgment: { quality, importance: 0.1 },
    users: 0,
    places: 0,
  })[0]?.[1];

describe("what is told of a file", () => {
  it("is only what was judged", () => {
    expect(told({ quality: 0.4, importance: 0.8 }, [1, 1])).toEqual([
      "quality 40",
      "importance 80",
      "used by 1 place in 1 file",
    ]);
    expect(told({ quality: 0.4, importance: null })).toEqual(["quality 40"]);
  });
  it("is only who uses it where nothing was judged", () => {
    const none = { quality: null, importance: null };
    expect(told(none, [43, 12])).toEqual(["used by 43 places in 12 files"]);
    expect(told(none, [3, 1])).toEqual(["used by 3 places in 1 file"]);
    expect(told(none)).toEqual([]);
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
    places: 43,
  });
  const head = (
    name: string,
    folder: string,
    width: number,
    known = facts,
  ): Head => {
    const { title, font } = sizesOf(
      { width, height: 600 },
      { isNarrow: width < 600 },
    );
    return headOf({
      name,
      folder,
      facts: known,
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

  it("has nothing but the folder and who uses it, and no gap, where nothing was judged", () => {
    const judgment = { quality: null, importance: null };
    const linesWith = (users: number): string[] => {
      const known = factsOf({ judgment, users, places: users });
      const { lines } = head("a.ts", "app/board", 340, known);
      return lines.map(({ words }) => textOf(words));
    };
    expect(linesWith(3)).toEqual(["app/board", "used by 3 places in 3 files"]);
    expect(linesWith(0)).toEqual(["app/board"]);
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

  it("splits folder paths into clickable breadcrumb segments and includes Walk there when standing in the world", () => {
    const withPlace = factsOf({
      judgment: { quality: 0.8, importance: null },
      users: 0,
      places: 0,
      hasPlace: true,
    });
    expect(withPlace.map(textOf)).toEqual(["quality 80", "Walk there"]);
    expect(withPlace[1]?.[0]).toEqual({ text: "Walk there", mark: "walk" });

    const { lines } = head("view.ts", "app/renderer/board", 1000, withPlace);
    const folderWords = lines.find((l) => l.is === "folder")?.words ?? [];
    expect(folderWords).toEqual([
      { text: "app", mark: "folder-part", path: "app/" },
      { text: "/" },
      { text: "renderer", mark: "folder-part", path: "app/renderer/" },
      { text: "/" },
      { text: "board", mark: "folder-part", path: "app/renderer/board/" },
    ]);

    const root = head("src", "/", 1000, []);
    expect(root.lines.find((l) => l.is === "folder")?.words).toEqual([
      { text: "/", mark: "folder-part", path: "/" },
    ]);
  });
});
