import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { CodeGraph } from "@gaia/schema";
import { projectCode } from "../../../../world-service/project-code.ts";
import { showcaseFiles } from "../../../../example/files.ts";
import { Leads } from "./links.ts";
import { Project } from "./project.ts";
import { type Judged, type Sample, codeOf } from "./sample.ts";

const projectOf = (sample: Sample): Project => new Project(codeOf(sample));

/** Where a word on a line leads, as `path:line`. */
function leadOf(
  project: Project,
  path: string,
  line: number,
  word: string,
): string | undefined {
  const page = project.page(path);
  const goal = new Leads(page?.links ?? [], page?.imported ?? []).find(
    line,
    word,
    false,
  );
  return goal && `${goal.path}:${goal.line}`;
}

const fixture = (name: string): string =>
  readFileSync(new URL(`../../../../example/${name}`, import.meta.url), "utf8");
function showcase(): { graph: CodeGraph; project: Project } {
  const graph = JSON.parse(fixture("graph.json")) as CodeGraph;
  const texts = Object.fromEntries(showcaseFiles(fixture("code.txt")));
  return { graph, project: new Project(projectCode(graph, texts)) };
}

describe("where a name leads", () => {
  it("follows a name through the index of another package, also under another name", () => {
    const project = projectOf({
      files: {
        "app/a.ts":
          'import {\n  type World,\n  compose as build,\n} from "@x/world";\nbuild({} as World);\n',
        "world/index.ts":
          'export * from "./compose.ts";\nexport type { World } from "./types.ts";\n',
        "world/compose.ts": "function compose() {}\nexport { compose };\n",
        "world/types.ts": "\nexport interface World {}\n",
      },
      imports: [
        ["app/a.ts", 4, "world/index.ts"],
        ["world/index.ts", 1, "world/compose.ts"],
        ["world/index.ts", 2, "world/types.ts"],
      ],
      definitions: [
        { path: "world/compose.ts", line: 1, name: "compose" },
        { path: "world/types.ts", line: 2, name: "World" },
      ],
    });
    expect(leadOf(project, "app/a.ts", 5, "build")).toBe("world/compose.ts:1");
    expect(leadOf(project, "app/a.ts", 5, "World")).toBe("world/types.ts:2");
  });

  it("leads nowhere where a name could mean two things, is not given away, or is the file's own", () => {
    const project = projectOf({
      files: {
        "a.ts":
          'import { twice, secret, mine } from "./i.ts";\nfunction mine() {}\n',
        "i.ts": 'export * from "./b.ts";\nexport * from "./c.ts";\n',
        "b.ts":
          "export const twice = 1;\nconst secret = 2;\nexport const mine = 3;\n",
        "c.ts": "export const twice = 1;\n",
      },
      imports: [
        ["a.ts", 1, "i.ts"],
        ["i.ts", 1, "b.ts"],
        ["i.ts", 2, "c.ts"],
      ],
      definitions: [
        { path: "b.ts", line: 1, name: "twice" },
        { path: "c.ts", line: 1, name: "twice" },
        { path: "b.ts", line: 2, name: "secret" },
        { path: "b.ts", line: 3, name: "mine" },
        { path: "a.ts", line: 2, name: "mine" },
      ],
    });
    expect(project.page("a.ts")?.imported).toEqual([]);
  });

  it("comes to an end where files import each other in a ring", () => {
    const project = projectOf({
      files: {
        "a.ts": 'import { x } from "./b.ts";\n',
        "b.ts": 'export * from "./c.ts";\n',
        "c.ts": 'export * from "./b.ts";\n',
      },
      imports: [
        ["a.ts", 1, "b.ts"],
        ["b.ts", 1, "c.ts"],
        ["c.ts", 1, "b.ts"],
      ],
    });
    expect(project.page("a.ts")?.imported).toEqual([]);
  });

  it("trusts what a file imports more than another thing of that name", () => {
    const project = projectOf({
      files: {
        "a.ts": 'import { seed } from "./right.ts";\nseed();\nthing.seed();\n',
        "right.ts": "export const seed = 1;\n",
        "wrong.ts": "export const seed = 2;\n",
      },
      imports: [["a.ts", 1, "right.ts"]],
      definitions: [
        { path: "right.ts", line: 1, name: "seed" },
        { path: "wrong.ts", line: 1, name: "seed" },
      ],
      calls: [["a.ts", 2, "wrong.ts", "seed"]],
    });
    expect(leadOf(project, "a.ts", 2, "seed")).toBe("right.ts:1");
    expect(project.uses({ path: "wrong.ts", line: 1 }).groups).toEqual([]);
  });

  it("reads the imports of Python and Rust, and enters a package by its own door", () => {
    const python = projectOf({
      files: {
        "main.py":
          "from pkg import (  # all of it\n    load,\n    Box as Case,\n)\nload(Case)\n",
        "pkg/__init__.py": "from .io import load\nfrom .box import *\n",
        "pkg/io.py": "def load(x):\n    pass\n",
        "pkg/box.py": "class Box:\n    pass\n",
      },
      imports: [
        ["main.py", 1, "pkg/"],
        ["pkg/__init__.py", 1, "pkg/io.py"],
        ["pkg/__init__.py", 2, "pkg/box.py"],
      ],
      definitions: [
        { path: "pkg/io.py", line: 1, name: "load" },
        { path: "pkg/box.py", line: 1, name: "Box" },
      ],
    });
    expect(leadOf(python, "main.py", 5, "load")).toBe("pkg/io.py:1");
    expect(leadOf(python, "main.py", 5, "Case")).toBe("pkg/box.py:1");
    const rust = projectOf({
      files: {
        "a.rs":
          "use crate::model::{Node, Span as S};\nfn f(n: Node, s: S) {}\n",
        "model.rs": "pub struct Node;\npub struct Span;\n",
      },
      imports: [["a.rs", 1, "model.rs"]],
      definitions: [
        { path: "model.rs", line: 1, name: "Node" },
        { path: "model.rs", line: 2, name: "Span" },
      ],
    });
    expect(leadOf(rust, "a.rs", 2, "S")).toBe("model.rs:2");
  });
});

describe("who uses a definition", () => {
  it("names the lines that use it, and those that import it only where nothing else does", () => {
    const project = projectOf({
      files: {
        "a.ts": "export function run() {}\nexport const idle = 1;\n",
        "b.ts":
          'import { run } from "./a.ts";\n// run on\nrun();\nx.run();\nconst y = { run: 1 };\n',
        "c.ts": 'import { run } from "./a.ts";\n',
      },
      imports: [
        ["b.ts", 1, "a.ts"],
        ["c.ts", 1, "a.ts"],
      ],
      definitions: [
        { path: "a.ts", line: 1, name: "run" },
        { path: "a.ts", line: 2, name: "idle" },
      ],
    });
    const { groups, matches } = project.uses({ path: "a.ts", line: 1 });
    expect(groups).toMatchObject([
      { path: "b.ts", hits: [{ line: 3 }] },
      { path: "c.ts", hits: [{ line: 1 }] },
    ]);
    expect(matches).toBe(2);
    expect(project.uses({ path: "a.ts", line: 2 }).matches).toBe(0);
  });

  it("finds in a real project only words that lead there on their page", () => {
    const { project } = showcase();
    const goal = { path: "packages/engine/escape.ts", line: 2 };
    const { groups, files } = project.uses(goal);
    expect(files).toBeGreaterThan(3);
    for (const { path, hits } of groups) {
      for (const { line, text, marks } of hits) {
        expect(marks).not.toEqual([]);
        for (const [from, to] of marks) {
          const lead = leadOf(project, path, line, text.slice(from, to));
          expect(lead).toBe(`${goal.path}:${goal.line}`);
        }
      }
    }
    expect(project.uses(goal, 2).more).toBe(true);
  });

  it("lists for every file just as many places and files as its page says", () => {
    const { project, graph } = showcase();
    const paths = graph.nodes.flatMap((n) => (n.kind === "file" ? n.path : []));
    const said = paths.map((path) => {
      const { places = 0, users = 0 } = project.page(path) ?? {};
      return { places, users };
    });
    expect(said.some(({ places, users }) => places > users)).toBe(true);
    const listed = paths.map((path) => {
      const { matches, files } = project.uses({ path, line: 0 });
      return { places: matches, users: files };
    });
    expect(said).toEqual(listed);
  });
});

describe("a page", () => {
  it("is there for everything that stands in a world, with its line on it", () => {
    const { graph, project } = showcase();
    for (const { id, kind } of graph.nodes) {
      if (kind === "block") continue;
      const place = project.placeOf(id);
      const page = project.page(place?.path ?? "");
      expect(page?.lines.length, id).toBeGreaterThanOrEqual(place?.line ?? 1);
    }
  });

  it("takes any path as it is written, and any name", () => {
    const path = "samples/C#/main.ts";
    const project = projectOf({
      files: { [path]: "a\nb\nc\nd\ne\n", "b.ts": "x\n" },
      definitions: [{ path, line: 3, end: 5, name: "Box.#open" }],
      calls: [["b.ts", 1, path, "Box.#open"]],
    });
    expect(project.placeOf(`def:${path}#Box.#open`)).toEqual({ path, line: 3 });
    expect(leadOf(project, "b.ts", 1, "#open")).toBe(`${path}:3`);
  });

  it("is empty for a file that is no text, and missing for one that isn't there", () => {
    const project = projectOf({ files: { "a.png": null } });
    expect(project.page("a.png")?.lines).toEqual([]);
    expect(project.page("b.png")).toBeUndefined();
  });

  it("lists what lies in a folder, folders first, each leading on", () => {
    const files = {
      "src/z.ts": "",
      "src/a.ts": "",
      "src/deep/a.ts": "",
      "b.ts": "",
    };
    const project = projectOf({ files });
    expect(project.page("src/")?.lines).toEqual(["deep/", "a.ts", "z.ts"]);
    expect(project.page("/")?.lines).toEqual(["src/", "b.ts"]);
    expect(leadOf(project, "src/", 1, "deep/")).toBe("src/deep/:1");
    expect(project.page("src/z.ts")?.siblings).toEqual([
      { name: "deep/", path: "src/deep/", isFolder: true },
      { name: "a.ts", path: "src/a.ts", isFolder: false },
      { name: "z.ts", path: "src/z.ts", isFolder: false },
    ]);
    expect(project.page("src/")?.siblings).toEqual([
      { name: "src/", path: "src/", isFolder: true },
      { name: "b.ts", path: "b.ts", isFolder: false },
    ]);
    expect(project.page("/")?.siblings).toEqual([]);
  });
});

const judged = (quality: number, importance = 0.5): Judged => ({
  quality,
  importance,
});

describe("the marks on a page", () => {
  it("stand at the few weak parts that do something, never at short ones or inside another", () => {
    const project = projectOf({
      files: { "a.ts": "x\n".repeat(400) },
      definitions: [
        [1, 40, 0.4, "weak"],
        [5, 14, 0.3, "within"],
        [50, 53, 0.1, "short"],
        [60, 90, 0.1, "Shape", "interface"],
        [100, 130, 0.1, "Data", "class"],
        ...Array.from({ length: 16 }, (_, i) => [
          150 + i * 10,
          157 + i * 10,
          0.95,
          `sound${i}`,
        ]),
      ].map(([line, end, quality, name, role = "function"]) => ({
        path: "a.ts",
        line: line as number,
        end: end as number,
        name: name as string,
        role: role as string,
        judged: judged(quality as number),
      })),
    });
    const page = project.page("a.ts");
    expect(page?.weak.map((p) => p.name)).toEqual(["within"]);
    expect(page?.parts).toHaveLength(21);
  });

  it("says of a file only what was judged, and how many others use it", () => {
    const project = projectOf({
      files: { "a.ts": "x\n", "b.ts": 'import "./a.ts"\n' },
      imports: [["b.ts", 1, "a.ts"]],
      judged: { "a.ts": { quality: 0.4, importance: null } },
    });
    const page = project.page("a.ts");
    expect(page?.judgment).toEqual({ quality: 0.4, importance: null });
    expect(page?.users).toBe(1);
    expect(project.page("b.ts")?.judgment).toEqual({
      quality: null,
      importance: null,
    });
    expect(project.page("/")?.judgment).toBeUndefined();
  });
});
