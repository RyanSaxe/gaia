// Splits a line of code into its pieces, well enough to color it. A text or a
// comment may be longer than a line, so each line is read with what earlier ones
// left open.

import { type Grammar, type Prose, grammarOf } from "./grammar.ts";

export type Kind = "plain" | "comment" | "text" | "number" | "name" | "key";
export type Piece = readonly [from: number, to: number, Kind];

/**
 * What is still open, the innermost last, one letter each: `c` a comment, `d` and
 * `s` a text in three double or single quotes, a backtick a template, `$` and `{`
 * code inside a template.
 */
export type Open = string;

/** A line longer than this is data, and is neither colored nor followed. */
export const ENDLESS = 5000;
/** More than this never lies open in code that a person wrote. */
const DEEPEST = 24;

const IDENTIFIER = /[\p{L}_$][\p{L}\p{N}_$]*/uy;
const DIGITS =
  /(?:0[xXbBoO][\da-fA-F_]+|\d[\d_]*(?:\.\d[\d_]*)?(?:[eE][+-]?\d+)?)\w*/y;
/** What a slash comes after where it begins a pattern and divides nothing. */
const BEFORE_PATTERN =
  /(?:^|[(,=:[!&|?{};+\-*%~^<>]|\breturn|\btypeof|\bcase|=>)\s*$/;
const ONE_SIGN = /^'(?:\\.[^']*|[^'\\])'/;
const LOOSE = /[\s)\]>,;.:=]/;

class Line {
  readonly text: string;
  readonly grammar: Grammar;
  readonly pieces: Piece[] = [];
  at = 0;
  open: Open;

  constructor(text: string, open: Open, grammar: Grammar) {
    this.text = text;
    this.open = open;
    this.grammar = grammar;
  }

  get sign(): string {
    return this.text[this.at] as string;
  }
  begins(mark: string): boolean {
    return this.text.startsWith(mark, this.at);
  }
  close(): void {
    this.open = this.open.slice(0, -1);
  }
  take(to: number, kind: Kind): true {
    if (to > this.at) this.pieces.push([this.at, to, kind]);
    this.at = to;
    return true;
  }
  /** Takes all up to the end of `mark`, or the whole line if it isn't there. Then what it would have closed stays open. */
  takeThrough(mark: string, kind: Kind, from = this.at): true {
    const found = this.text.indexOf(mark, from);
    if (found < 0) return this.take(this.text.length, kind);
    this.close();
    return this.take(found + mark.length, kind);
  }
  match(pattern: RegExp): string | undefined {
    pattern.lastIndex = this.at;
    return pattern.exec(this.text)?.[0];
  }
}

/** Takes the next piece if it is one of its own, and says whether it was. */
type Rule = (line: Line) => boolean;

const insideComment: Rule = (line) =>
  line.open.endsWith("c") &&
  line.takeThrough(line.grammar.block?.[1] ?? "", "comment");

const insideLongText: Rule = (line) =>
  (line.open.endsWith("d") && line.takeThrough('"""', "text")) ||
  (line.open.endsWith("s") && line.takeThrough("'''", "text"));

const insideTemplate: Rule = (line) => {
  if (!line.open.endsWith("`")) return false;
  const { text } = line;
  const holdsCode = line.grammar.tick === "template";
  let end = line.at;
  while (end < text.length && text[end] !== "`") {
    if (holdsCode && text.startsWith("${", end)) break;
    end += holdsCode && text[end] === "\\" ? 2 : 1;
  }
  if (end >= text.length) return line.take(text.length, "text");
  if (text[end] === "`") {
    line.close();
    return line.take(end + 1, "text");
  }
  line.open += "$";
  return line.take(end + 2, "text");
};

const lineComment: Rule = (line) => {
  const mark = line.grammar.line.find((m) => line.begins(m));
  if (mark === undefined) return false;
  // A # in the middle of a word is part of it.
  const isInWord =
    mark === "#" && line.at > 0 && /\S/.test(line.text[line.at - 1] as string);
  return !isInWord && line.take(line.text.length, "comment");
};

const blockComment: Rule = (line) => {
  const { block } = line.grammar;
  if (block === undefined || !line.begins(block[0])) return false;
  line.open += "c";
  return line.takeThrough(block[1], "comment", line.at + block[0].length);
};

const longText: Rule = (line) => {
  if (line.grammar.triple !== true) return false;
  const quotes = ['"""', "'''"].find((q) => line.begins(q));
  if (quotes === undefined) return false;
  line.open += quotes === '"""' ? "d" : "s";
  return line.takeThrough(quotes, "text", line.at + 3);
};

const template: Rule = (line) => {
  if (line.sign !== "`" || line.grammar.tick === undefined) return false;
  line.open += "`";
  return line.take(line.at + 1, "text");
};

const quoted: Rule = (line) => {
  const { text, at, sign: quote, grammar } = line;
  if (!grammar.quotes.includes(quote)) return false;
  const isAlone =
    quote === "'" &&
    grammar.short === true &&
    !ONE_SIGN.test(text.slice(at, at + 12));
  if (isAlone) return false;
  let end = at + 1;
  while (end < text.length && text[end] !== quote) {
    end += text[end] === "\\" ? 2 : 1;
  }
  return line.take(Math.min(text.length, end + 1), "text");
};

/** Where a pattern that begins here ends, or the end of the line. Inside of brackets a slash is a sign like any other. */
function endOfPattern(text: string, from: number): number {
  let isInGroup = false;
  let end = from + 1;
  while (end < text.length && (isInGroup || text[end] !== "/")) {
    if (text[end] === "\\") end++;
    else if (text[end] === "[") isInGroup = true;
    else if (text[end] === "]") isInGroup = false;
    end++;
  }
  return end;
}

const pattern: Rule = (line) => {
  const { text, at, grammar } = line;
  if (line.sign !== "/" || grammar.regex !== true) return false;
  if (!BEFORE_PATTERN.test(text.slice(0, at))) return false;
  let end = endOfPattern(text, at);
  if (end >= text.length) return false;
  end++;
  while (/[a-z]/.test(text[end] ?? "")) end++;
  return line.take(end, "text");
};

/** Counts the braces of code inside a template, whose last one leads back into the text. */
const brace: Rule = (line) => {
  if (line.open === "") return false;
  if (line.sign === "{") line.open += "{";
  if (line.sign !== "}") return false;
  const leadsBack = line.open.endsWith("$");
  line.close();
  return leadsBack && line.take(line.at + 1, "text");
};

const word: Rule = (line) => {
  const found = line.match(IDENTIFIER);
  if (found === undefined) return false;
  const { keys, fold } = line.grammar;
  const isKey =
    keys.has(fold === true ? found.toLowerCase() : found) &&
    line.text[line.at - 1] !== ".";
  return line.take(line.at + found.length, isKey ? "key" : "name");
};

const digits: Rule = (line) => {
  const found = line.match(DIGITS);
  return found !== undefined && line.take(line.at + found.length, "number");
};

/** Any other sign. Those that stand loosely between words are taken together. */
const other: Rule = (line) => {
  const { text } = line;
  let end = line.at + 1;
  if (LOOSE.test(line.sign)) {
    while (end < text.length && LOOSE.test(text[end] as string)) end++;
  }
  return line.take(end, "plain");
};

const RULES: readonly Rule[] = [
  insideComment,
  insideLongText,
  insideTemplate,
  lineComment,
  blockComment,
  longText,
  template,
  quoted,
  pattern,
  brace,
  word,
  digits,
  other,
];

function lexProse(text: string, open: Open, { bare }: Prose): [Piece[], Open] {
  const all = (kind: Kind): Piece[] =>
    text === "" ? [] : [[0, text.length, kind]];
  if (bare === true) return [all("plain"), ""];
  if (/^\s*(```|~~~)/.test(text)) return [all("comment"), open ? "" : "`"];
  if (open !== "") return [all("text"), open];
  if (/^#{1,6}\s/.test(text)) return [all("key"), ""];
  const pieces: Piece[] = [];
  let at = 0;
  for (const { 0: found, index } of text.matchAll(/`[^`]+`|<!--.*?-->/g)) {
    if (index > at) pieces.push([at, index, "plain"]);
    at = index + found.length;
    pieces.push([index, at, found.startsWith("`") ? "text" : "comment"]);
  }
  if (at < text.length) pieces.push([at, text.length, "plain"]);
  return [pieces, ""];
}

/** The pieces of a line that begins with `open`, and what it leaves open. */
export function lexLine(
  text: string,
  open: Open,
  grammar: Grammar | Prose,
): [Piece[], Open] {
  if ("prose" in grammar) return lexProse(text, open, grammar);
  const line = new Line(text, open, grammar);
  while (line.at < text.length) RULES.some((rule) => rule(line));
  return [line.pieces, line.open];
}

/** What is open at the beginning of every line, so that any of them can be colored alone. */
export interface Openings {
  /** Every different case once. */
  readonly cases: readonly Open[];
  /** The number of its case for each line. */
  readonly at: Uint16Array;
}

export function openingsOf(lines: readonly string[], path: string): Openings {
  const grammar = grammarOf(path);
  const numbers = new Map<Open, number>([["", 0]]);
  const at = new Uint16Array(lines.length);
  let open: Open = "";
  lines.forEach((line, i) => {
    const known = numbers.get(open);
    const number = known ?? numbers.size;
    if (known === undefined) numbers.set(open, number);
    at[i] = number;
    if (line.length > ENDLESS) return;
    open = lexLine(line, open, grammar)[1].slice(0, DEEPEST);
  });
  return { cases: [...numbers.keys()], at };
}
