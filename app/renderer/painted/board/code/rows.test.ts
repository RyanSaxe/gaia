import { describe, expect, it } from "vitest";
import { Rows, across } from "./rows.ts";

const never = (): boolean => false;
/** The parts of a line, as its rows show them. */
const partsOf = (rows: Rows, line: string): string[] =>
  Array.from({ length: rows.count }, (_, r) => {
    const { from, to } = rows.row(r);
    return line.slice(from, to);
  });

describe("a line longer than the board", () => {
  it("goes on between words and loses none of them", () => {
    const line = "    return one two three four five six seven";
    const rows = new Rows([line], { cols: 20, seen: 9 });
    const parts = partsOf(rows, line);
    expect(parts.map((p) => p.trim()).join(" ")).toBe(line.trim());
    parts.forEach((part, r) =>
      expect(part.length + rows.indent(r)).toBeLessThanOrEqual(20),
    );
  });

  it("goes on after a sign where no space is near, and cuts only a word that is longer than the board", () => {
    const line =
      "  return `<pre><code${cls}>${node.attrs?.highlighted ?? escapeHtml(node.value)}`;";
    const rows = new Rows([line], { cols: 44, seen: 9 });
    for (const part of partsOf(rows, line).slice(0, -1)) {
      expect(part).toMatch(/\W$|\w$(?=\s)/);
    }
    const word = "x".repeat(105);
    const cut = partsOf(new Rows([word], { cols: 20, seen: 9 }), word);
    expect(cut.join("")).toBe(word);
  });
});

describe("the board at rest", () => {
  const long = "abcdefg ".repeat(12);
  const lines = Array.from({ length: 200 }, (_, i) => (i % 3 ? "short" : long));

  it("begins and ends with a whole line, wherever one stops", () => {
    const rows = new Rows(lines, { cols: 60, seen: 23 });
    for (let at = 0; at < rows.count; at += 0.7) {
      const top = rows.restAt(at);
      expect(rows.row(top).from).toBe(0);
      const end = top + rows.wholeFrom(top);
      if (end < rows.count) expect(rows.row(end).from).toBe(0);
    }
    expect(rows.lastTop + 23).toBeGreaterThanOrEqual(rows.count);
  });

  it("stays anywhere in a line longer than the board, and shows the letter one came for", () => {
    const rows = new Rows(["abcdefg ".repeat(4000)], { cols: 60, seen: 30 });
    const letter = 20_003;
    const top = rows.topToSee(0, 0, letter);
    const row = rows.at(0, letter);
    expect(row).toBeGreaterThanOrEqual(top);
    expect(row).toBeLessThan(top + 30);
    expect(rows.restAt(200)).toBe(200);
    expect(rows.lastTop).toBe(rows.count - 30);
  });

  it("never stops inside a picture, and gives lines that are left out no room", () => {
    const text = ["one", "<picture>", "x", "</picture>", "two", "<img>", "end"];
    const rows = new Rows(text, { cols: 40, seen: 8 }, [
      { from: 1, to: 3, high: 6 },
      { from: 5, to: 5, high: 0 },
    ]);
    expect(rows.count).toBe(9);
    for (let at = 0; at < rows.count; at += 0.5) {
      expect([0, 1, 7, 8]).toContain(rows.restAt(at));
    }
  });
});

describe("going to a line", () => {
  const code = [
    ...Array.from({ length: 30 }, () => "x();"),
    "",
    "// What it does",
    "// and why.",
    "function goal() {}",
    ...Array.from({ length: 30 }, () => "y();"),
  ];
  const isComment = (line: number): boolean =>
    code[line]?.startsWith("//") ?? false;

  it("brings the comment above it along", () => {
    const rows = new Rows(code, { cols: 80, seen: 20 });
    expect(rows.topFor(33, isComment)).toBe(30);
  });
  it("shows a line one glances at in the upper third, however long those above it are", () => {
    const [cols, seen] = [30, 24];
    const wide = Array.from({ length: 90 }, (_, i) => "word ".repeat(i % 17));
    const rows = new Rows(wide, { cols, seen });
    for (let line = 20; line < 60; line++) {
      const above = rows.first(line) - rows.topAround(line);
      expect(above).toBeGreaterThanOrEqual(0);
      expect(above).toBeLessThan(seen / 3);
    }
  });
  it("moves nothing in a file that fits, nor for a letter in sight", () => {
    const rows = new Rows(code, { cols: 80, seen: 100 });
    expect(rows.topFor(33, never)).toBe(0);
    expect(new Rows(code, { cols: 80, seen: 20 }).topToSee(10, 12, 3)).toBe(10);
  });
});

it("counts tabs, accents of their own and wide signs as wide as they are drawn", () => {
  expect(["const a", "\tx", "a\tx", "e\u0300x", "·→…"].map(across)).toEqual([
    7, 3, 3, 2, 3,
  ]);
  expect(across("日本")).toBeCloseTo(3.32, 2);
});
