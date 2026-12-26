import { describe, expect, it } from "vitest";
import { type SampleDefinition, codeOf } from "../code/sample.ts";
import { type Answer, answerTo } from "./answer.ts";
import { Index } from "./index.ts";
import { Question } from "./question.ts";

interface Search {
  readonly files: Readonly<Record<string, string | null>>;
  readonly definitions?: readonly SampleDefinition[];
}

/** Files whose path begins with `vip` matter much more than others. */
const indexOf = ({ files, definitions = [] }: Search): Index =>
  new Index(
    codeOf({
      files,
      definitions,
      judged: Object.fromEntries(
        Object.keys(files).map((path) => [
          path,
          { quality: 1, importance: path.startsWith("vip") ? 0.9 : 0.3 },
        ]),
      ),
    }),
  );
function ask(index: Index, text: string): Answer {
  const question = new Question(index, text);
  question.work();
  return answerTo(question, 300);
}
const pathsFor = (search: Search, text: string): string[] =>
  ask(indexOf(search), text).groups.map((g) => g.path);

const filler = (length: number): string => '"at":[1,2],'.repeat(length / 11);
/** One endless line of data with a text deep in it. */
const data = (text: string): string =>
  `{${filler(90_000)}"text":"${text}",${filler(5000)}}`;

describe("the order of what is found", () => {
  it("puts a line that defines a thing before an important file that only mentions it", () => {
    const files = {
      "vip.ts": "// see class plugin\nuse(new Plugin());\nplugin.start();",
      "notes/other.ts": "const a = 1;\n\nexport class PluginManager {}\n",
    };
    expect(pathsFor({ files }, "class plugin")[0]).toBe("notes/other.ts");
    const [first] = ask(indexOf({ files }), "PluginManager").groups;
    expect(first?.hits[0]?.line).toBe(3);
  });

  it("puts a name that begins with the word first, then the word itself, then names that only have its letters inside", () => {
    const files = {
      "vip.ts": "export const Terrain = 1;",
      "b.ts": "// when the rain comes",
      "c.ts": "export const rainOn = 2;",
    };
    const definitions = [
      { path: "vip.ts", line: 1, name: "Terrain" },
      { path: "c.ts", line: 1, name: "rainOn" },
    ];
    expect(pathsFor({ files, definitions }, "rain")).toEqual([
      "c.ts",
      "b.ts",
      "vip.ts",
    ]);
  });

  it("puts what lies deep in an endless line last, also when its file matters more", () => {
    const files = {
      "vip-data.json": data("a class plugin"),
      "a.ts": "// the class plugin is gone",
    };
    expect(pathsFor({ files }, "class plugin")).toEqual([
      "a.ts",
      "vip-data.json",
    ]);
  });

  it("puts a file with nothing to read behind lines one can read, unless it is asked for by its name", () => {
    const files = {
      "lib/tree-sitter-lua.wasm": null,
      "a.rs": "//! tree-sitter reads the code",
    };
    expect(pathsFor({ files }, "tree-sitter")).toEqual([
      "a.rs",
      "lib/tree-sitter-lua.wasm",
    ]);
    expect(pathsFor({ files }, "tree-sitter-lua.wasm")[0]).toBe(
      "lib/tree-sitter-lua.wasm",
    );
  });
});

describe("a search", () => {
  const files = {
    "a.ts": "export function renderTree(node) {}\nrenderTree(root);",
    "b.ts": "// the root of a tree\nif (tree) root(tree);\n",
    "deep/build-index.ts": "const indexes = [];\n",
  };
  const definitions = [{ path: "a.ts", line: 1, name: "renderTree" }];
  const index = indexOf({ files, definitions });

  it("counts every line that holds the exact text, once, in any case of its letters", () => {
    expect(ask(index, "rendertree").matches).toBe(2);
    expect(ask(index, "tree").matches).toBe(4);
  });

  it("takes several words in any order if no line holds them as they stand", () => {
    const [whole, inside] = ask(index, "tree root").groups;
    expect(whole).toMatchObject({
      path: "b.ts",
      hits: [{ line: 1 }, { line: 2 }],
    });
    expect(inside).toMatchObject({ path: "a.ts", hits: [{ line: 2 }] });
  });

  it("guesses from loose letters, and doesn't count a guess as a match", () => {
    for (const [typed, path] of [
      ["rndtree", "a.ts"],
      ["bldidx", "deep/build-index.ts"],
    ] as const) {
      const { groups, matches } = ask(index, typed);
      expect(groups[0], typed).toMatchObject({ kind: "loose", path });
      expect(matches, typed).toBe(0);
    }
  });

  it("ends letter by letter where asking at once ends", () => {
    let last: Question | undefined;
    for (const typed of ["r", "ro", "roo", "root", "root("]) {
      const question = new Question(index, typed, last);
      question.work();
      expect(answerTo(question, 300), typed).toEqual(ask(index, typed));
      last = question;
    }
  });

  it("answers with nothing where nothing is asked", () => {
    expect(ask(index, "   ").groups).toEqual([]);
  });
});

describe("an endless line", () => {
  it("answers several words only where they stand close together", () => {
    const apart = `{"error":1,${filler(9000)}"boundary":2}`;
    const close = `{${filler(9000)}"error":"at the boundary"}`;
    const files = { "apart.json": apart, "close.json": close };
    expect(pathsFor({ files }, "boundary error")).toEqual(["close.json"]);
  });

  it("is cut to the part around its match, and still says where that lies", () => {
    const line = data("PluginManager");
    const files = { "d.json": line };
    const [hit] =
      ask(indexOf({ files }), "pluginmanager").groups[0]?.hits ?? [];
    expect(hit?.text.length).toBeLessThanOrEqual(400);
    expect(hit?.text.slice(...(hit.marks[0] ?? []))).toBe("PluginManager");
    expect(line.slice(...(hit?.at ?? []))).toBe("PluginManager");
  });
});
