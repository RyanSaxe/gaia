// Follows the names of an import to where they are defined, also through files
// that only pass them on. A name that could mean two things leads nowhere: no link
// is better than one to the wrong place.

import type {
  CodeDefinition,
  CodeLink,
  ProjectCode,
} from "../../../../world-service/project-code.ts";
import {
  type Statement,
  readStatement,
  statementAt,
  withoutComments,
} from "./statements.ts";

const IDENTIFIER = /[\p{L}_$][\p{L}\p{N}_$]*/gu;
/** Files that may pass a name on, one to the next. */
const MOST_PASSES = 12;

/** Which definition a name stands for. */
interface Origin {
  readonly file: number;
  readonly line: number;
}
/** A name in another file that is passed on. */
interface Source {
  readonly file: number;
  readonly name: string;
}
interface Import extends Statement {
  readonly to: number;
  /** Its first and last line, from 0. */
  readonly first: number;
  readonly last: number;
}

/** What a script gives away in lists of its own, `export { a, b as c }`: by the name outside that inside, with its default. */
function givenByLists(text: string): ReadonlyMap<string, string> {
  const given = new Map<string, string>();
  if (!text.includes("export")) return given;
  const lists = text.matchAll(/\bexport\s*(?:type\s*)?\{([^}]*)\}(?!\s*from)/g);
  for (const [, list = ""] of lists) {
    for (const item of withoutComments(list).split(",")) {
      const [inside = "", outside = inside] = item
        .trim()
        .replace(/^type\s+/, "")
        .split(/\s+as\s+/);
      if (inside !== "") given.set(outside, inside);
    }
  }
  const main =
    /\bexport\s+default\s+(?:async\s+)?(?:abstract\s+)?(?:class|function\*?)?\s*([\p{L}_$][\p{L}\p{N}_$]*)/u.exec(
      text,
    )?.[1];
  if (main !== undefined) given.set("default", main);
  return given;
}

/** Works a thing out once for each file. */
function oncePerFile<T>(make: (file: number) => T): (file: number) => T {
  const made = new Map<number, T>();
  return (file) => {
    const known = made.get(file);
    if (known !== undefined) return known;
    const value = make(file);
    made.set(file, value);
    return value;
  };
}

export class Imports {
  readonly #code: ProjectCode;
  readonly #lines: (file: number) => readonly string[];
  /** The definitions of each file that lie in no other, by name. Null where two have the same. */
  readonly #defined: readonly Map<string, CodeDefinition | null>[];
  readonly #toFiles: readonly CodeLink[][];
  readonly #given = oncePerFile((file) =>
    this.#isScript(file)
      ? givenByLists(this.#code.files[file]?.text ?? "")
      : new Map<string, string>(),
  );
  readonly #imports = oncePerFile((file) => this.#importsOf(file));
  readonly #origins = new Map<string, Origin | undefined>();

  constructor(code: ProjectCode, lines: (file: number) => readonly string[]) {
    this.#code = code;
    this.#lines = lines;
    this.#defined = code.files.map(() => new Map());
    for (const definition of code.definitions) {
      if (definition.key.includes(".")) continue;
      const own = this.#defined[definition.file];
      const isSecond = own?.has(definition.name) === true;
      own?.set(definition.name, isSecond ? null : definition);
    }
    this.#toFiles = code.files.map(() => []);
    for (const link of code.links) {
      if (link.name === null) this.#toFiles[link.file]?.push(link);
    }
  }

  /** The names a file imports with where each is defined, as links the graph has no place for. */
  of(file: number): CodeLink[] {
    return this.#imports(file).flatMap((statement) => {
      const lineOf = this.#firstLines(file, statement);
      return statement.names.flatMap(({ name, own }): CodeLink[] => {
        const line = lineOf.get(own);
        const isItsOwn = this.#defined[file]?.has(own) === true;
        if (line === undefined || isItsOwn) return [];
        const origin = this.#originOf(statement.to, name, MOST_PASSES);
        if (origin === undefined) return [];
        return [
          { file, line, name: own, to: origin.file, toLine: origin.line },
        ];
      });
    });
  }

  /** The lines of a file, from 1, that only bring names in. */
  linesOf(file: number): ReadonlySet<number> {
    return new Set(
      this.#imports(file).flatMap(({ first, last }) =>
        Array.from({ length: last - first + 1 }, (_, i) => first + i + 1),
      ),
    );
  }

  #isScript(file: number): boolean {
    return /\.[mc]?[jt]sx?$/.test(this.#code.files[file]?.path ?? "");
  }

  /** The line, from 1, on which each word of a statement stands first. */
  #firstLines(file: number, { first, last }: Import): Map<string, number> {
    const lineOf = new Map<string, number>();
    for (let i = first; i <= last; i++) {
      const line = this.#lines(file)[i] as string;
      for (const [word] of line.matchAll(IDENTIFIER)) {
        if (!lineOf.has(word)) lineOf.set(word, i + 1);
      }
    }
    return lineOf;
  }

  #importsOf(file: number): Import[] {
    const lines = this.#lines(file);
    const path = this.#code.files[file]?.path ?? "";
    const found = new Map<string, Import>();
    for (const { line, to } of this.#toFiles[file] ?? []) {
      if (to === file) continue;
      const [first, last] = statementAt(lines, line - 1);
      const key = `${first} ${to}`;
      if (found.has(key)) continue;
      const text = lines.slice(first, last + 1).join("\n");
      found.set(key, { to, first, last, ...readStatement(text, path) });
    }
    return [...found.values()];
  }

  /** The one definition behind a name that a file gives away, or undefined if there is none or more than one. */
  #originOf(
    file: number,
    name: string,
    passes: number,
    onTheWay: ReadonlySet<string> = new Set(),
  ): Origin | undefined {
    const key = `${file} ${name}`;
    if (this.#origins.has(key)) return this.#origins.get(key);
    if (passes === 0 || onTheWay.has(key)) return undefined;
    const on = new Set([...onTheWay, key]);
    const origin = this.#traced(file, name, (source) =>
      this.#originOf(source.file, source.name, passes - 1, on),
    );
    this.#origins.set(key, origin);
    return origin;
  }
  #traced(
    file: number,
    name: string,
    goOn: (source: Source) => Origin | undefined,
  ): Origin | undefined {
    const inside =
      this.#given(file).get(name) ?? (name === "default" ? "" : name);
    const own = this.#defined[file]?.get(inside);
    if (own === null) return undefined;
    if (own && this.#givesAway(file, name, own)) {
      return { file, line: own.line };
    }
    return onlyOne(this.#sourcesOf(file, name, inside).map(goOn));
  }

  #givesAway(file: number, name: string, { line }: CodeDefinition): boolean {
    if (!this.#isScript(file) || this.#given(file).has(name)) return true;
    return /^\s*export\b/.test(this.#lines(file)[line - 1] ?? "");
  }

  /** Where a name comes from that a file passes on. */
  #sourcesOf(file: number, name: string, inside: string): Source[] {
    const isListed = this.#given(file).has(name);
    const imports = this.#imports(file);
    const named = imports
      .filter(({ passesOn }) => passesOn || isListed)
      .flatMap(({ to, names }) =>
        names
          .filter(({ own }) => own === inside)
          .map((n) => ({ file: to, name: n.name })),
      );
    if (named.length > 0 || name === "default") return named;
    return imports
      .filter(({ all, passesOn }) => all && passesOn)
      .map(({ to }) => ({ file: to, name }));
  }
}

/** What several ways lead to, if it is the same place. Ways that lead nowhere don't count. */
function onlyOne(origins: readonly (Origin | undefined)[]): Origin | undefined {
  const known = origins.filter((o) => o !== undefined);
  const [first] = known;
  const isSame = known.every(
    (o) => o.file === first?.file && o.line === first.line,
  );
  return isSame ? first : undefined;
}
