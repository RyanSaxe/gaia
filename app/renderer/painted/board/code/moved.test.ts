import { describe, expect, it } from "vitest";
import { movedTo } from "./moved.ts";

const text = [
  "import a",
  "",
  "one() {",
  "  go",
  "}",
  "",
  "two() {",
  "  go",
  "}",
];
/** The text at a line and where that line is afterward. */
const follow = (after: readonly string[], line: number): string | undefined =>
  after[movedTo(text, after, line)];

describe("a line after a commit", () => {
  it("stays where it is if only something below it changed", () => {
    expect(movedTo(text, [...text, "three() {", "}"], 6)).toBe(6);
  });

  it("goes down with what was written above it, also one that is there twice", () => {
    const after = ["import a", "import b", "import c", ...text.slice(1)];
    expect(movedTo(text, after, 6)).toBe(8);
    expect(movedTo(text, after, 7)).toBe(9);
  });

  it("goes by the lines around it if both sides of it changed", () => {
    const after = ["import z", "import a", ...text.slice(1), "three()"];
    expect(follow(after, 6)).toBe("two() {");
    expect(movedTo(text, after, 7)).toBe(8);
  });

  it("goes by the nearest line above it if it is gone", () => {
    const after = ["new", ...text.slice(0, 7), "  come", "}", "new"];
    expect(movedTo(text, after, 7)).toBe(8);
    expect(after[8]).toBe("  come");
  });

  it("is within the text, however little is left of it", () => {
    expect(movedTo(text, ["all new"], 8)).toBe(0);
    expect(movedTo(text, [""], 3)).toBe(0);
    expect(movedTo([""], text, 0)).toBeLessThan(text.length);
  });
});
