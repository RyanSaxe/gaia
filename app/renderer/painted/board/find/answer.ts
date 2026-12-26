// What the search shows for a question: groups of lines, one for each file, in the
// order in which somebody would want them.

import type { Defining, Index } from "./index.ts";
import {
  LONG,
  type LineHit,
  type LooseHit,
  NEAR,
  type NameHit,
  type Question,
} from "./question.ts";
import { lowered } from "./words.ts";

type Mark = readonly [from: number, to: number];

/** A line that answers, or the path of a file if its line is 0. */
export interface Hit {
  readonly line: number;
  /** Of an endless line only the part around its first match. */
  readonly text: string;
  /** What is found in `text`. */
  readonly marks: readonly Mark[];
  /** Where the first of them lies in the whole line. */
  readonly at?: Mark;
}
/**
 * The matches in one file. `name`: it is called so, or something is that it
 * defines. `use`: lines with the very text. `some`: lines with all the words.
 * `loose`: lines that have the letters in their order.
 */
export interface Group {
  readonly kind: "name" | "use" | "some" | "loose";
  readonly path: string;
  readonly hits: readonly Hit[];
}
export interface Answer {
  readonly groups: readonly Group[];
  readonly matches: number;
  readonly files: number;
  /** Whether there are more matches than are counted. */
  readonly more: boolean;
  /** Whether everything has been looked through. */
  readonly isWhole: boolean;
}
export const NO_ANSWER: Answer = {
  groups: [],
  matches: 0,
  files: 0,
  more: false,
  isWhole: false,
};

/** Hits of one file that are shown, of each kind. */
const MOST_IN_FILE = { name: 60, line: 80 } as const;
/** Loose guesses are only shown while there is little else, and only the best of them. */
const LOOSE = { below: 120, most: 80 } as const;
/** How far below the best name of a file another one still stands beside it. */
const BESIDE = 14;
/** A line scores this much if it holds the text as a whole word. */
const WHOLE = 6;

/** The part of a line round a column, and where that begins. */
export function cut(
  line: string,
  column: number,
): [part: string, from: number] {
  const from = line.length > LONG && column > NEAR ? column - 60 : 0;
  return [line.slice(from, from + LONG).replace(/\r$/, ""), from];
}

function placesOf(low: string, word: string): Mark[] {
  if (word === "") return [];
  const places: Mark[] = [];
  let at = low.indexOf(word);
  while (at >= 0) {
    places.push([at, at + word.length]);
    at = low.indexOf(word, at + word.length);
  }
  return places;
}

/** Every place of the question in a text: the whole of it, or else each of its words. */
function marksOf({ low, words }: Question, text: string): Mark[] {
  const lowText = lowered(text);
  const whole = placesOf(lowText, low.trimEnd());
  if (whole.length > 0) return whole;
  return words
    .flatMap((word) => placesOf(lowText, word))
    .toSorted((a, b) => a[0] - b[0]);
}

/** Single letters, those side by side as one mark. */
function joined(at: readonly number[]): Mark[] {
  const marks: [number, number][] = [];
  for (const i of at) {
    const last = marks.at(-1);
    if (last?.[1] === i) last[1]++;
    else marks.push([i, i + 1]);
  }
  return marks;
}

/** What it costs that a match lies deep in an endless line of data. */
const sunk = (column: number): number =>
  column < NEAR ? 0 : Math.min(14, 3 * Math.log2(column / 100));

/** How much a line says: most if it defines the text, also where the graph knows nothing of it, more than a whole word and an important file together. */
const sayingOf = (hit: LineHit): number =>
  (hit.isWhole ? WHOLE : 0) + (hit.isDefining ? 14 : 0) - sunk(hit.column);

/** Whether one of these lines defines the text or holds it as a whole word. */
const saysMuch = ([, hits]: readonly [number, LineHit[]]): boolean =>
  hits.some((h) => sayingOf(h) >= WHOLE);

interface NamesIn {
  readonly file: number;
  readonly score: number;
  readonly isInside: boolean;
  /** Whether the file itself is called so. */
  readonly isFile: boolean;
  readonly defining: readonly Defining[];
}

const byLine = (
  a: { readonly of: Defining },
  b: { readonly of: Defining },
): number => a.of.line - b.of.line;

/** The names that answer in one file. The best stand first, the others in the order of their lines. */
function namesIn(file: number, hits: readonly NameHit[]): NamesIn {
  const score = Math.max(...hits.map((h) => h.score));
  const defining = hits.flatMap((h) =>
    h.defining === undefined ? [] : [{ of: h.defining, score: h.score }],
  );
  const isBest = (d: { readonly score: number }): boolean =>
    d.score > score - BESIDE;
  const best = defining
    .filter(isBest)
    .toSorted((a, b) => b.score - a.score || byLine(a, b));
  const rest = defining.filter((d) => !isBest(d)).toSorted(byLine);
  return {
    file,
    score,
    isInside: hits.every((h) => h.isInside),
    isFile: hits.some((h) => h.defining === undefined),
    defining: [...best, ...rest].map((d) => d.of),
  };
}

function groupedBy<T extends { readonly file: number }>(
  hits: readonly T[],
): Map<number, T[]> {
  const files = new Map<number, T[]>();
  for (const hit of hits) {
    const known = files.get(hit.file);
    if (known === undefined) files.set(hit.file, [hit]);
    else known.push(hit);
  }
  return files;
}

/** Collects groups until there are enough. */
class Page {
  readonly groups: Group[] = [];
  readonly #question: Question;
  readonly #most: number;
  #hits = 0;

  constructor(question: Question, most: number) {
    this.#question = question;
    this.#most = most;
  }

  get #index(): Index {
    return this.#question.index;
  }
  get hits(): number {
    return this.#hits;
  }
  #add(kind: Group["kind"], file: number, hits: () => Hit[]): void {
    if (this.#hits >= this.#most) return;
    const path = this.#index.paths[file] as string;
    const made = hits();
    this.groups.push({ kind, path, hits: made });
    this.#hits += made.length;
  }

  #path(file: number, letters?: readonly number[]): Hit {
    const text = this.#index.paths[file] as string;
    const marks =
      letters === undefined ? marksOf(this.#question, text) : joined(letters);
    return { line: 0, text, marks };
  }
  #line(
    file: number,
    line: number,
    column: number,
    letters?: readonly number[],
  ): Hit {
    const span = this.#index.spanOf(file, line) as [number, number];
    const whole = (this.#index.texts[file] as string).slice(...span);
    const [text, from] = cut(whole, column);
    const marks =
      letters === undefined
        ? marksOf(this.#question, text)
        : joined(letters.map((x) => x - from));
    const [first] = marks;
    if (first === undefined) return { line, text, marks };
    return { line, text, marks, at: [first[0] + from, first[1] + from] };
  }

  names(all: readonly NamesIn[]): void {
    for (const { file, isFile, defining } of all) {
      this.#add("name", file, () => [
        ...(isFile ? [this.#path(file)] : []),
        ...defining
          .slice(0, MOST_IN_FILE.name)
          .map((d) => this.#line(file, d.line, d.nameAt - d.from)),
      ]);
    }
  }
  lines(
    kind: "use" | "some",
    files: readonly (readonly [number, LineHit[]])[],
  ): void {
    const weightOf = ([file, hits]: readonly [number, LineHit[]]): number =>
      (this.#index.weights[file] as number) * 4 +
      Math.max(...hits.map(sayingOf)) +
      Math.min(1.5, Math.log2(hits.length) * 0.4);
    const sorted = files
      .map((entry) => ({ entry, weight: weightOf(entry) }))
      .toSorted((a, b) => b.weight - a.weight || a.entry[0] - b.entry[0]);
    for (const { entry } of sorted) {
      const [file, hits] = entry;
      this.#add(kind, file, () =>
        hits
          .toSorted(
            (a, b) =>
              Number(b.isDefining) - Number(a.isDefining) || a.line - b.line,
          )
          .slice(0, MOST_IN_FILE.line)
          .map(({ line, column }) => this.#line(file, line, column)),
      );
    }
  }
  loose(all: readonly LooseHit[]): void {
    const best = all.toSorted((a, b) => b.score - a.score).slice(0, LOOSE.most);
    for (const [file, hits] of groupedBy(best)) {
      this.#add("loose", file, () =>
        hits.map(({ line, at }) =>
          line === undefined
            ? this.#path(file, at)
            : this.#line(file, line, at[0] ?? 0, at),
        ),
      );
    }
  }
}

/** What a question has found by now, with about `most` hits. */
export function answerTo(question: Question, most: number): Answer {
  const { index, names, words } = question;
  // There is nothing to read in a file without a text, so it waits behind everything one can read, unless it was asked for by its name.
  const isMute = ({ file, defining }: NameHit): boolean =>
    defining === undefined &&
    index.texts[file] === "" &&
    index.lowPaths[file]?.slice(index.nameIn(file)) !== words[0];
  const byFile = groupedBy(names.filter((n) => !isMute(n)));
  const called = [...byFile]
    .map(([file, hits]) => namesIn(file, hits))
    .toSorted((a, b) => b.score - a.score || a.file - b.file);
  const uses = [...question.uses];

  const page = new Page(question, most);
  // A name that only has the letters somewhere inside waits behind lines that say it word for word.
  page.names(called.filter((n) => !n.isInside));
  page.lines("use", uses.filter(saysMuch));
  page.names(called.filter((n) => n.isInside));
  page.lines(
    "use",
    uses.filter((entry) => !saysMuch(entry)),
  );
  page.lines("some", [...question.scattered]);
  page.names(names.filter(isMute).map((n) => namesIn(n.file, [n])));
  if (page.hits < LOOSE.below && question.isLoose) page.loose(question.loose);
  return { groups: page.groups, isWhole: false, ...question.count };
}
