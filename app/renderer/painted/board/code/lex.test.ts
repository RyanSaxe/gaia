import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { showcaseFiles } from "../../../terrain/showcase-code.ts";
import { grammarOf } from "./grammar.ts";
import { type Kind, lexLine, openingsOf } from "./lex.ts";

/** The words of one kind in some lines of code. */
function wordsOf(
  kind: Kind,
  path: string,
  ...lines: readonly string[]
): string[] {
  const { cases, at } = openingsOf(lines, path);
  return lines.flatMap((line, i) => {
    const open = cases[at[i] as number] as string;
    const [pieces] = lexLine(line, open, grammarOf(path));
    return pieces
      .filter(([, , k]) => k === kind)
      .map(([from, to]) => line.slice(from, to));
  });
}

describe("the pieces of a line", () => {
  it("cover every letter of every file once", () => {
    const bundle = readFileSync(
      new URL("../../../terrain/fixtures/showcase-code.txt", import.meta.url),
      "utf8",
    );
    for (const [path, text] of showcaseFiles(bundle)) {
      const lines = text.split("\n");
      const { cases, at } = openingsOf(lines, path);
      for (const [i, line] of lines.entries()) {
        const open = cases[at[i] as number] as string;
        const [pieces] = lexLine(line, open, grammarOf(path));
        const read = pieces.map(([from, to]) => line.slice(from, to)).join("");
        expect(read, `${path}:${i + 1}`).toBe(line);
      }
    }
  });

  it("take the code inside a template for code, and go on with the text after it", () => {
    const line = 'return `<b>${escape(a ?? "")}</b>${f({ a: 1 })}`; // end';
    expect(wordsOf("name", "a.ts", line)).toEqual(["escape", "a", "f", "a"]);
    expect(wordsOf("comment", "a.ts", line)).toEqual(["// end"]);
  });

  it("know a pattern from a division", () => {
    const pattern = 'return text.replace(/"/g, "&quot;"); // end';
    expect(wordsOf("comment", "a.ts", pattern)).toEqual(["// end"]);
    const division = "const half = a / 2 / b; // end";
    expect(wordsOf("comment", "a.ts", division)).toEqual(["// end"]);
  });

  it("go on over lines in comments, long texts and templates", () => {
    const comment = ["/* one", "two */ let x", "y"];
    expect(wordsOf("name", "a.ts", ...comment)).toEqual(["x", "y"]);
    const text = ['x = """a', 'b"""', "c"];
    expect(wordsOf("name", "a.py", ...text)).toEqual(["x", "c"]);
    const template = ["`a ${", "f(1)", "} b`", "c"];
    expect(wordsOf("name", "a.ts", ...template)).toEqual(["f", "c"]);
  });

  it("hold key words only of their own language, and never after a dot", () => {
    expect(wordsOf("key", "a.py", "def f(self):")).toEqual(["def", "self"]);
    expect(wordsOf("key", "a.ts", "x.delete(1); delete y")).toEqual(["delete"]);
    expect(wordsOf("key", "notes.txt", "return this for now")).toEqual([]);
  });
});
