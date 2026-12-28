// What the pages of the board ask of a project.

import type {
  CodeDefinition,
  CodeLink,
  ProjectCode,
} from "../../../../world-service/project-code.ts";
import { type Answer, type Group, type Hit, cut } from "../find/answer.ts";
import { Index } from "../find/index.ts";
import { type Picture, picturesIn } from "./drawings.ts";
import { grammarOf } from "./grammar.ts";
import { Imports } from "./imports.ts";
import { type Judgment, type Part, weakOnes } from "./judged.ts";
import { type Openings, lexLine, openingsOf } from "./lex.ts";
import { type Goal, type Lead, Leads } from "./links.ts";

/** A definition on a page. */
export interface Defined {
  readonly line: number;
  readonly end: number;
  readonly name: string;
}

/** A file or subfolder that stands beside this page in the same folder. */
export interface Sibling {
  readonly name: string;
  readonly path: string;
  readonly isFolder: boolean;
}

/** A file as the board shows it, or a folder, whose lines are the names of what lies in it. */
export interface Page {
  /** That of a folder ends with a slash, and a slash alone is the project. */
  readonly path: string;
  readonly isFolder: boolean;
  readonly lines: readonly string[];
  readonly openings: Openings;
  readonly definitions: readonly Defined[];
  /** Files and subfolders in the same directory (folders first, sorted). */
  readonly siblings: readonly Sibling[];
  readonly links: readonly Lead[];
  readonly imported: readonly Lead[];
  /** How many files use it, and on how many of their lines: just what the list of its uses counts. */
  readonly users: number;
  readonly places: number;
  /** Absent for a folder and for what can't be read. */
  readonly judgment?: Judgment;
  /** Every definition as a part of the file, and of these the few weak ones to mark. */
  readonly parts: readonly Part[];
  readonly weak: readonly Part[];
  readonly pictures: readonly Picture[];
}

const lastPart = (name: string): string =>
  name.slice(name.lastIndexOf(".") + 1);
const isMarkdown = (path: string): boolean =>
  /\.(md|mdx|markdown)$/i.test(path);
const parentInsideOf = (path: string): string | undefined => {
  if (path === "/") return undefined;
  const trimmed = path.replace(/\/$/, "");
  const slash = trimmed.lastIndexOf("/");
  return slash < 0 ? "" : `${trimmed.slice(0, slash)}/`;
};

/** The page of what can't be read. Its name is still on the board. */
export const emptyPage = (path: string): Page => ({
  path,
  isFolder: path.endsWith("/"),
  lines: [],
  openings: { cases: [""], at: new Uint16Array() },
  definitions: [],
  siblings: [],
  links: [],
  imported: [],
  users: 0,
  places: 0,
  parts: [],
  weak: [],
  pictures: [],
});

/** Lists by a key. */
class Lists<K, V> {
  readonly #lists = new Map<K, V[]>();

  add(key: K, value: V): void {
    const known = this.#lists.get(key);
    if (known === undefined) this.#lists.set(key, [value]);
    else known.push(value);
  }
  get(key: K): readonly V[] {
    return this.#lists.get(key) ?? [];
  }
}

function answerOf(groups: readonly Group[], more: boolean): Answer {
  const matches = groups.reduce((n, { hits }) => n + hits.length, 0);
  return { groups, matches, files: groups.length, more, isWhole: !more };
}

export class Project {
  readonly #code: ProjectCode;
  readonly #numbers: ReadonlyMap<string, number>;
  readonly #definitions = new Lists<number, CodeDefinition>();
  readonly #links = new Lists<number, CodeLink>();
  readonly #lines = new Map<number, readonly string[]>();
  readonly #imports: Imports;
  #index: Index | undefined;
  #imported: readonly CodeLink[][] | undefined;
  #users: ReadonlyMap<string, ReadonlySet<number>> | undefined;
  #relying: readonly ReadonlySet<number>[] | undefined;

  constructor(code: ProjectCode) {
    this.#code = code;
    this.#numbers = new Map(code.files.map(({ path }, i) => [path, i]));
    for (const d of code.definitions) this.#definitions.add(d.file, d);
    for (const l of code.links) this.#links.add(l.file, l);
    this.#imports = new Imports(code, (file) => this.#linesOf(file));
  }

  /** Everything the search looks through. It is made when it is asked for the first time. */
  get index(): Index {
    return (this.#index ??= new Index(this.#code));
  }

  /** Where a thing of the world stands in the code, by its ID. For a folder these are its files. */
  placeOf(id: string): Goal | undefined {
    const at = id.indexOf(":");
    const [kind, rest] = [id.slice(0, at), id.slice(at + 1)];
    if (kind === "dir") return { path: `${rest}/`, line: 1 };
    if (kind === "file") {
      return this.#numbers.has(rest) ? { path: rest, line: 1 } : undefined;
    }
    const definition = this.#code.definitions.find(
      ({ file, key }) => `${this.#pathOf(file)}#${key}` === rest,
    );
    return (
      definition && {
        path: this.#pathOf(definition.file),
        line: definition.line,
      }
    );
  }

  /** The page of a file or a folder, or undefined if there is no such file. */
  page(path: string): Page | undefined {
    if (path.endsWith("/")) return this.#folder(path);
    const file = this.#numbers.get(path);
    const code = file === undefined ? undefined : this.#code.files[file];
    if (file === undefined || code === undefined) return undefined;
    const lines = this.#linesOf(file);
    const all = this.#definitions.get(file);
    const parts = this.#partsOf(file);
    const { quality, importance } = code;
    const leading = [...this.#linesInto(file).values()];
    const slash = path.lastIndexOf("/");
    const inside = slash < 0 ? "" : path.slice(0, slash + 1);
    return {
      ...emptyPage(path),
      lines,
      openings: openingsOf(lines, path),
      definitions: all
        .map(({ line, end, name }) => ({ line, end, name: lastPart(name) }))
        .toSorted((a, b) => a.line - b.line),
      siblings: this.#siblingsIn(inside),
      links: this.#links.get(file).map((l) => this.#leadOf(l)),
      imported: this.#importedBy(file).map((l) => this.#leadOf(l)),
      users: leading.length,
      places: leading.reduce((sum, { size }) => sum + size, 0),
      judgment: { quality, importance },
      parts,
      weak: weakOnes(parts),
      pictures: isMarkdown(path)
        ? picturesIn(lines, path, (p) => this.#textAt(p))
        : [],
    };
  }

  /**
   * Every line that uses what is defined at this place, or for a whole file every line that leads into it. Lines that
   * only import it are left out where the file uses it as well. `most` lines are enough for a first look, and then
   * `more` says whether there are others.
   */
  uses(goal: Goal, most = Infinity): Answer {
    const file = this.#numbers.get(goal.path);
    if (file === undefined) return answerOf([], false);
    if (goal.line === 0) return this.#usesOfFile(file);
    const { weights } = this.index;
    const users = [...this.#usersOf(file, goal.line)].toSorted(
      (a, b) => (weights[b] as number) - (weights[a] as number) || a - b,
    );
    const groups: Group[] = [];
    let found = 0;
    for (const user of users) {
      if (found >= most) return answerOf(groups, true);
      const hits = this.#usesIn(user, goal);
      if (hits.length === 0) continue;
      groups.push({ kind: "use", path: this.#pathOf(user), hits });
      found += hits.length;
    }
    return answerOf(groups, false);
  }

  #pathOf(file: number): string {
    return this.#code.files[file]?.path ?? "";
  }
  #textAt(path: string): string | null | undefined {
    const file = this.#numbers.get(path);
    return file === undefined ? undefined : this.#code.files[file]?.text;
  }
  #linesOf(file: number): readonly string[] {
    const known = this.#lines.get(file);
    if (known !== undefined) return known;
    const text = this.#code.files[file]?.text ?? null;
    const lines = text === null ? [] : text.split("\n");
    this.#lines.set(file, lines);
    return lines;
  }
  #leadOf({ line, name, to, toLine }: CodeLink): Lead {
    return { line, name, goal: { path: this.#pathOf(to), line: toLine } };
  }

  #entriesIn(inside: string): string[] {
    const names = this.#code.files
      .filter((f) => f.path.startsWith(inside))
      .map((f) => f.path.slice(inside.length))
      .map((rest) => /^[^/]*\/?/.exec(rest)?.[0] ?? rest);
    return [...new Set(names)].toSorted((a, b) => {
      const foldersFirst = Number(b.endsWith("/")) - Number(a.endsWith("/"));
      return foldersFirst || (a < b ? -1 : 1);
    });
  }

  #siblingsIn(inside: string): Sibling[] {
    return this.#entriesIn(inside).map((name) => ({
      name,
      path: inside + name,
      isFolder: name.endsWith("/"),
    }));
  }

  #folder(path: string): Page {
    const inside = path === "/" ? "" : path;
    const lines = this.#entriesIn(inside);
    const parent = parentInsideOf(path);
    return {
      ...emptyPage(path),
      lines,
      openings: { cases: [""], at: new Uint16Array(lines.length) },
      siblings: parent === undefined ? [] : this.#siblingsIn(parent),
      links: lines.map((name, i) => ({
        line: i + 1,
        name,
        goal: { path: inside + name, line: 1 },
      })),
    };
  }

  #partsOf(file: number): Part[] {
    return this.#definitions.get(file).map((d): Part => {
      const { line, end, name, role, quality, importance, low } = d;
      const users = [...this.#usersOf(file, line)].filter((f) => f !== file);
      return {
        line,
        end,
        name,
        role,
        quality,
        importance,
        low,
        users: users.length,
      };
    });
  }

  #importedBy(file: number): readonly CodeLink[] {
    this.#imported ??= this.#code.files.map((_, i) => this.#imports.of(i));
    return this.#imported[file] ?? [];
  }

  /** Which files lead to a definition. */
  #usersOf(file: number, line: number): ReadonlySet<number> {
    this.#users ??= this.#findUsers();
    return this.#users.get(`${file}:${line}`) ?? new Set();
  }
  #findUsers(): Map<string, Set<number>> {
    const users = new Map<string, Set<number>>();
    const add = ({ file, to, toLine }: CodeLink): void => {
      const goal = `${to}:${toLine}`;
      users.set(goal, (users.get(goal) ?? new Set()).add(file));
    };
    this.#code.links.filter((l) => l.name !== null).forEach(add);
    for (const file of this.#code.files.keys()) {
      this.#importedBy(file).forEach(add);
    }
    return users;
  }

  /** The files that rely on each file. What a file imports is sure, but the graph may have met another thing of the same name. */
  get #reliedOn(): readonly ReadonlySet<number>[] {
    if (this.#relying !== undefined) return this.#relying;
    const relying = this.#code.files.map(() => new Set<number>());
    for (const file of this.#code.files.keys()) {
      const sure = new Map(
        this.#importedBy(file).map(({ name, to }) => [name, to]),
      );
      for (const { name, to } of this.#links.get(file)) {
        const known = sure.get(name);
        if (to !== file && (known ?? to) === to) relying[to]?.add(file);
      }
    }
    this.#relying = relying;
    return relying;
  }

  /** The lines that lead into a file, by the files they stand in. */
  #linesInto(file: number): ReadonlyMap<number, ReadonlySet<number>> {
    const relying = this.#reliedOn[file] ?? new Set();
    const lines = new Map<number, Set<number>>();
    for (const link of this.#code.links) {
      if (link.to !== file || !relying.has(link.file)) continue;
      const known = lines.get(link.file) ?? new Set();
      lines.set(link.file, known.add(link.line));
    }
    return lines;
  }
  #usesOfFile(file: number): Answer {
    const weightOf = (f: number): number => this.#code.files[f]?.weight ?? 0;
    const groups = [...this.#linesInto(file)]
      .toSorted(([a], [b]) => weightOf(b) - weightOf(a))
      .map(([user, on]): Group => {
        const texts = this.#linesOf(user);
        const hits = [...on]
          .toSorted((a, b) => a - b)
          .map((line) => ({ line, text: texts[line - 1] ?? "", marks: [] }));
        return { kind: "use", path: this.#pathOf(user), hits };
      });
    return answerOf(groups, false);
  }

  /** The lines of one file that use a goal: those on which the very words stand that lead there on its page. */
  #usesIn(file: number, goal: Goal): Hit[] {
    const path = this.#pathOf(file);
    const lines = this.#linesOf(file);
    const leads = new Leads(
      this.#links.get(file).map((l) => this.#leadOf(l)),
      this.#importedBy(file).map((l) => this.#leadOf(l)),
    );
    const names = leads.namesOf(goal);
    const grammar = grammarOf(path);
    const { cases, at } = openingsOf(lines, path);
    const hits = lines.flatMap((text, i): Hit[] => {
      const isGoal = path === goal.path && i + 1 === goal.line;
      if (isGoal || ![...names].some((name) => text.includes(name))) return [];
      const [pieces] = lexLine(text, cases[at[i] ?? 0] ?? "", grammar);
      const line = { number: i + 1, text };
      const uses = leads.usesOn(line, pieces, names, goal);
      const [first] = uses;
      if (first === undefined) return [];
      const [part, from] = cut(text, first[0]);
      const marks = uses
        .map(([a, b]) => [a - from, b - from] as const)
        .filter(([, b]) => b <= part.length);
      return [{ line: i + 1, text: part, marks, at: [first[0], first[1]] }];
    });
    const importing = this.#imports.linesOf(file);
    const using = hits.filter(({ line }) => !importing.has(line));
    return using.length > 0 ? using : hits;
  }
}
