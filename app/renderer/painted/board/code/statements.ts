// Reads a statement that brings names into a file. The graph knows which file an
// import leads to, in any language. Which names it brings along stands only in
// its text.

/** Lines that one statement may take. */
const LONGEST = 400;
const BEGINS =
  /^\s*(?:import|export|from|(?:pub(?:\([^)]*\))?\s+)?use|using|require|include|const|let|var)\b/;
const NAME = /^[\p{L}_$][\p{L}\p{N}_$]*$/u;
const SCRIPT = /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs|vue|svelte|astro)$/;

/** A text without its comments. Every other sign stays where it was. */
export const withoutComments = (text: string): string =>
  text.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*|#[^\n]*/g, (comment) =>
    comment.replace(/[^\n]/g, " "),
  );

/** How many more brackets a line opens than it closes. */
function opened(line: string): number {
  let n = 0;
  for (const sign of withoutComments(line)) {
    if ("([{".includes(sign)) n++;
    else if (")]}".includes(sign)) n--;
  }
  return n;
}

/** The first and last line, from 0, of the statement around a line. The graph gives its first line in some languages and its last in others. */
export function statementAt(
  lines: readonly string[],
  line: number,
): [first: number, last: number] {
  const begins = (i: number): boolean => BEGINS.test(lines[i] as string);
  let first = line;
  while (first > 0 && line - first < LONGEST && !begins(first)) first--;
  if (!begins(first)) return [line, line];
  let last = first;
  let open = opened(lines[first] as string);
  while (last + 1 < lines.length && last - first < LONGEST) {
    if (open <= 0 && last >= line) break;
    last++;
    open += opened(lines[last] as string);
  }
  return [first, last];
}

/** A name as the other file calls it, and as this one does. */
export interface Brought {
  readonly name: string;
  readonly own: string;
}
export interface Statement {
  readonly names: readonly Brought[];
  /** Whether it brings everything the other file gives away. */
  readonly all: boolean;
  /** Whether it passes the names on to whoever imports this file. */
  readonly passesOn: boolean;
}
const NOTHING: Statement = { names: [], all: false, passesOn: false };

/** The names of a list such as `a, b as c`. */
const listed = (list: string): Brought[] =>
  list
    .split(",")
    .map((item) =>
      item
        .trim()
        .replace(/^type /, "")
        .split(/ as /),
    )
    .flatMap(([name = "", own = name]) =>
      NAME.test(name) ? [{ name, own: own.trim() }] : [],
    );

function inScript(text: string): Statement {
  const [, verb, what = ""] =
    /^(import|export) (?:type )?(.*?) ?from ?["']/.exec(text) ?? [];
  if (verb === undefined) return NOTHING;
  const passesOn = verb === "export";
  const first = /^([\p{L}_$][\p{L}\p{N}_$]*)(?: ?,| ?$)/u.exec(what)?.[1];
  const names = listed(/\{(.*)\}/.exec(what)?.[1] ?? "");
  if (first !== undefined && !passesOn) {
    names.push({ name: "default", own: first });
  }
  return { names, all: passesOn && what.trim() === "*", passesOn };
}

function inPython(text: string): Statement {
  const what = /^from \S+ import (.*)$/.exec(text)?.[1];
  if (what === undefined) return NOTHING;
  return {
    names: listed(what.replace(/[()]/g, "")),
    all: what.trim() === "*",
    passesOn: true,
  };
}

function inRust(text: string): Statement {
  const found = /^(pub(?:\([^)]*\))? )?use (.*?);?$/.exec(text);
  if (found === null) return NOTHING;
  const names = (found[2] as string)
    .replace(/[{}]/g, ",")
    .replace(/[\w]+::/g, "");
  return {
    names: listed(names).filter(({ own }) => own !== "self"),
    all: false,
    passesOn: found[1] !== undefined,
  };
}

/** Any other language: the last name of the statement is what it brings. */
function inOthers(text: string): Statement {
  const [, name, own] =
    /([\p{L}_$][\p{L}\p{N}_$]*)(?: as ([\p{L}_$][\p{L}\p{N}_$]*))? ?;?$/u.exec(
      text,
    ) ?? [];
  if (name === undefined || !BEGINS.test(text)) return NOTHING;
  return { ...NOTHING, names: [{ name, own: own ?? name }] };
}

/** What a statement in the file at `path` brings. */
export function readStatement(statement: string, path: string): Statement {
  const text = withoutComments(statement).replace(/\s+/g, " ").trim();
  if (SCRIPT.test(path)) return inScript(text);
  if (/\.pyi?$/.test(path)) return inPython(text);
  return path.endsWith(".rs") ? inRust(text) : inOthers(text);
}
