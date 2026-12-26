// All texts of a project, laid out so that they can be looked through while
// somebody types.

import type { ProjectCode } from "../../../../world-service/project-code.ts";
import { lettersIn, lowered } from "./words.ts";

/** What stands beside the project's own code: tests, texts, data and what others wrote. It is found last. */
const ASIDE =
  /(^|\/)(tests?|__tests__|fixtures|e2e|locale|docs?|examples?|vendor|node_modules)\/|[._-]test\.|[._-]spec\.|(^|\/)test_|\.(md|rst|txt|po|csv|json|ya?ml|lock|svg|toml)$/i;
/** From so many letters on, words that only stand aside are no longer learned. */
const LARGE = 4e6;
/** How much of a line that defines something is looked through. */
const LINE = 300;
/** How much of it is looked through for loose letters. */
export const HEAD = 160;

/** One number for a line of a file. The engine reads no file with more bytes than there is room for lines here. */
export const lineKey = (file: number, line: number): number =>
  file * 2 ** 22 + line;

/** A line that defines something. */
export interface Defining {
  readonly file: number;
  readonly line: number;
  readonly name: string;
  readonly role: string;
  readonly weight: number;
  /** Where in the file's text the line begins, the name begins, and the line ends. */
  readonly from: number;
  readonly nameAt: number;
  readonly to: number;
}

/** The texts of all lines that define something, one below the other: one short text to look through before all others. */
class DefiningLines {
  readonly text: string;
  readonly all: readonly Defining[];
  /** Where each begins in `text`, and where the last one ends. */
  readonly #from: Uint32Array;

  constructor(all: readonly Defining[], texts: readonly string[]) {
    this.all = all;
    this.#from = new Uint32Array(all.length + 1);
    const lines = all.map(({ file, from, to }, i) => {
      const end = Math.min(to, from + LINE);
      const line = `${(texts[file] as string).slice(from, end)}\n`;
      this.#from[i + 1] = (this.#from[i] as number) + line.length;
      return line;
    });
    this.text = lines.join("");
  }

  /** Every line that holds `words`, with the place where they stand in `text` for the first time. */
  *holding(
    words: string,
  ): Generator<{ defining: Defining; begins: number; at: number }> {
    let low = 0;
    let at = this.text.indexOf(words);
    while (at >= 0) {
      let high = this.all.length;
      while (low < high - 1) {
        const middle = (low + high) >> 1;
        if ((this.#from[middle] as number) <= at) low = middle;
        else high = middle;
      }
      const begins = this.#from[low] as number;
      yield { defining: this.all[low] as Defining, begins, at };
      at = this.text.indexOf(words, this.#from[low + 1]);
    }
  }
}

/** Every different word of the code, for loose letters. */
interface Words {
  readonly all: readonly string[];
  readonly letters: Uint32Array;
}

function wordsOf(paths: readonly string[], texts: readonly string[]): Words {
  const isLarge = texts.reduce((n, t) => n + t.length, 0) > LARGE;
  const found = new Set<string>();
  texts.forEach((text, file) => {
    if (isLarge && ASIDE.test(paths[file] as string)) return;
    for (const [word] of text.matchAll(/[A-Za-z_$][\w$]*/g)) {
      if (word.length > 2 && word.length < 60) found.add(word);
    }
  });
  const all = [...found];
  const letters = Uint32Array.from(all, (w) => lettersIn(w.toLowerCase()));
  return { all, letters };
}

export class Index {
  readonly paths: readonly string[];
  readonly lowPaths: readonly string[];
  readonly texts: readonly string[];
  readonly lowTexts: readonly string[];
  readonly weights: readonly number[];
  /** All files, the weightiest first. */
  readonly order: readonly number[];
  readonly defining: DefiningLines;
  readonly words: Words;
  /** The letters of each path and of each line that defines something. */
  readonly pathLetters: Uint32Array;
  readonly definingLetters: Uint32Array;
  readonly #defined = new Map<number, Defining>();
  readonly #begins = new Map<number, Uint32Array>();

  constructor({ files, definitions }: ProjectCode) {
    this.paths = files.map(({ path }) => path);
    this.lowPaths = this.paths.map((p) => p.toLowerCase());
    this.texts = files.map(({ text }) => text ?? "");
    this.lowTexts = this.texts.map(lowered);
    this.weights = files.map(
      ({ path, weight }) => weight - (ASIDE.test(path) ? 0.6 : 0),
    );
    const weightOf = (file: number): number => this.weights[file] as number;
    this.order = files
      .map((_, i) => i)
      .toSorted((a, b) => weightOf(b) - weightOf(a) || a - b);
    for (const { file, line, name, role, weight } of definitions) {
      const span = this.spanOf(file, line);
      if (span === undefined || this.definedAt(file, line)) continue;
      const short = name.slice(name.lastIndexOf(".") + 1);
      const text = (this.texts[file] as string).slice(...span);
      const at = text.indexOf(short);
      if (at < 0) continue;
      this.#defined.set(lineKey(file, line), {
        file,
        line,
        name: short,
        role,
        weight: weight + weightOf(file) * 0.5,
        from: span[0],
        nameAt: span[0] + at,
        to: span[1],
      });
    }
    const defined = [...this.#defined.values()];
    this.defining = new DefiningLines(defined, this.lowTexts);
    this.words = wordsOf(this.paths, this.texts);
    this.pathLetters = Uint32Array.from(this.lowPaths, lettersIn);
    this.definingLetters = Uint32Array.from(defined, ({ file, from, to }) =>
      lettersIn(
        (this.lowTexts[file] as string).slice(from, Math.min(to, from + HEAD)),
      ),
    );
  }

  definedAt(file: number, line: number): Defining | undefined {
    return this.#defined.get(lineKey(file, line));
  }
  /** Where the name of a file begins in its path. */
  nameIn(file: number): number {
    return (this.paths[file] as string).lastIndexOf("/") + 1;
  }
  /** Where a line begins and ends in the file's text, or undefined if there is no such line. */
  spanOf(file: number, line: number): [from: number, to: number] | undefined {
    const begins = this.#beginsOf(file);
    const from = begins[line - 1];
    if (from === undefined) return undefined;
    const next = begins[line];
    const end = (this.texts[file] as string).length;
    return [from, next === undefined ? end : next - 1];
  }
  /** The line, from 1, that holds this place of the text. */
  lineAt(file: number, at: number): number {
    const begins = this.#beginsOf(file);
    let low = 0;
    let high = begins.length - 1;
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if ((begins[middle] as number) <= at) low = middle;
      else high = middle - 1;
    }
    return low + 1;
  }

  #beginsOf(file: number): Uint32Array {
    const known = this.#begins.get(file);
    if (known !== undefined) return known;
    const text = this.texts[file] as string;
    const begins = [0];
    for (let i = text.indexOf("\n"); i >= 0; i = text.indexOf("\n", i + 1)) {
      begins.push(i + 1);
    }
    const made = Uint32Array.from(begins);
    this.#begins.set(file, made);
    return made;
  }
}
