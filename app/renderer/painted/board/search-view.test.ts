import { describe, expect, it } from "vitest";
import type { Group, Hit } from "./find/answer.ts";
import {
  type ListRow,
  MOST_IN_FILE,
  againIn,
  clipped,
  isChoosable,
  lightsOf,
  rowsOf,
} from "./search-view.ts";

const hit = (line: number): Hit => ({ line, text: `line ${line}`, marks: [] });
const uses = (path: string, lines: number): Group => ({
  kind: "use",
  path,
  hits: Array.from({ length: lines }, (_, i) => hit(i + 1)),
});

/** Rows of one file, by the text of its lines. */
const linesOf = (path: string, texts: readonly string[]): ListRow[] =>
  texts.map((text, i) => ({
    is: "line",
    path,
    line: i + 1,
    nth: i + 1,
    hit: { line: i + 1, text, marks: [] },
  }));

describe("the row that was chosen, in the answer after a commit", () => {
  const before = linesOf("a.ts", ["go", "stop", "go"]);

  it("is found by its text when its line has moved", () => {
    const rows = [
      ...linesOf("b.ts", ["stop"]),
      ...linesOf("a.ts", ["new", "new", "new", "stop"]),
    ];
    expect(againIn(rows, before[1] as ListRow)).toBe(4);
  });

  it("is the nearest of several that say the same", () => {
    const rows = linesOf("a.ts", ["go", "new", "stop", "go", "go"]).slice(1);
    const at = againIn(rows, { ...(before[2] as ListRow), line: 6 });
    expect(rows[at]?.line).toBe(5);
  });

  it("is nowhere if nothing says so any more", () => {
    const rows = linesOf("a.ts", ["", "", "", "come"]).slice(3);
    expect(againIn(rows, before[1] as ListRow)).toBe(-1);
  });
});

describe("the list of a search", () => {
  it("shows a few lines of each file, says how many more there are, and shows them once asked", () => {
    const groups = [uses("a.ts", 30), uses("b.ts", 2)];
    const rows = rowsOf(groups, new Set());
    const more = rows.find((r) => r.is === "more");
    expect(rows.map((r) => r.is)).toEqual([
      "file",
      ...Array.from({ length: MOST_IN_FILE }, () => "line"),
      "more",
      "file",
      "line",
      "line",
    ]);
    expect(more?.count).toBe(30 - MOST_IN_FILE);
    const all = rowsOf(groups, new Set([more?.group ?? ""]));
    expect(all.filter((r) => r.is === "line")).toHaveLength(32);
  });

  it("counts every match once, whether one sees it or not", () => {
    const named: Group = {
      kind: "name",
      path: "c.ts",
      hits: [{ line: 0, text: "c.ts", marks: [[0, 1]] }, hit(4)],
    };
    const rows = rowsOf([uses("a.ts", 30), named], new Set());
    const last = rows.filter((r) => r.path === "c.ts");
    expect(last.map((r) => r.nth)).toEqual([31, 32]);
  });

  it("lets one choose a file only if its own name answers", () => {
    const named: Group = {
      kind: "name",
      path: "c.ts",
      hits: [{ line: 0, text: "c.ts", marks: [] }],
    };
    const files = rowsOf([uses("a.ts", 1), named], new Set()).filter(
      (r) => r.is === "file",
    );
    expect(files.map(isChoosable)).toEqual([false, true]);
  });
});

describe("a line that is too long for the list", () => {
  const text = `    const names = ${"x".repeat(200)} + goal;`;
  const at = text.indexOf("goal");

  it("is cut so that its first match is in sight", () => {
    const cut = clipped({ text, marks: [[at, at + 4]] }, 60);
    const [mark] = cut.marks;
    expect(cut.text.length).toBeLessThanOrEqual(60);
    expect(cut.text.slice(...(mark ?? []))).toBe("goal");
  });
  it("begins at a word otherwise, unless there is none before the match", () => {
    const long = "toward the farthest, most distant and only goal of all";
    const match = long.indexOf("goal");
    expect(
      clipped({ text: long, marks: [[match, match + 4]] }, 30).text,
    ).toMatch(/^and only goal/);
    const solid = `${"x".repeat(50)}goal`;
    expect(clipped({ text: solid, marks: [[50, 54]] }, 30).text).toBe(
      `${"x".repeat(10)}goal`,
    );
  });
  it("begins where its code begins if the match is seen there", () => {
    expect(clipped({ text, marks: [[10, 15]] }, 60)).toMatchObject({
      text: `${text.slice(4, 63)}…`,
      marks: [[6, 11]],
    });
  });
});

it("lights the house of the chosen file most, and every house once", () => {
  const groups = [uses("a.ts", 1), uses("b.ts", 1), uses("a.ts", 2)];
  const [a, b, ...others] = lightsOf(groups, "b.ts");
  expect(others).toEqual([]);
  expect(b).toEqual({ id: "file:b.ts", strength: 1 });
  expect(a?.strength).toBeLessThan(1);
});
