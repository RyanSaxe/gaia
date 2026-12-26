// Finds what somebody types in names, paths and texts. A question is worked on in
// short stretches, so the next letter never waits for the last one.
//
// The order never needs a switch: the exact text comes first, where it defines a
// name and then where it is used, then lines that hold every word, then loose
// letters.

import { type Defining, HEAD, type Index, lineKey } from "./index.ts";
import {
  type Fit,
  beginsWord,
  isInWord,
  isWhole,
  lettersIn,
  looseFit,
  lowered,
} from "./words.ts";

/** Lines kept for one question. Past that there are "more". */
const MOST_LINES = 4000;
const MOST_DEFINING = 6000;
/** From so many matches on nobody needs a guess. */
const ENOUGH = 40;
/** How close together words have to stand on a line longer than `long`. */
export const NEAR = 200;
export const LONG = 400;
/** Below this, letters only happen to lie in that order. */
const GOOD = 5.4;
const MOST_LOOSE = { hits: 200, words: 4, uses: 300, inFile: 6 } as const;

/** Words that say what kind of thing a line defines. */
const KINDS = new Set(
  "class interface function def type const func struct enum trait fn module method".split(
    " ",
  ),
);
/** What may stand before a name on the line that defines it: `export async function `, `pub(crate) struct `, `const `. */
const DEFINES =
  /^\s*(?:[\w()]+\s+){0,4}?(?:class|interface|function|def|type|const|let|var|func|struct|enum|trait|fn|mod|module|macro_rules!)\s+[\w$]*$/;

/** A file or a definition whose name answers. */
export interface NameHit {
  readonly file: number;
  /** Absent for the file itself. */
  readonly defining?: Defining;
  readonly score: number;
  /** Whether the letters only lie somewhere inside a word of the name, as `rain` in `Terrain`. */
  readonly isInside: boolean;
}
/** A line that answers. */
export interface LineHit {
  readonly line: number;
  /** Where in the line the match begins. */
  readonly column: number;
  readonly isWhole: boolean;
  readonly isDefining: boolean;
}
/** A line or a path that only has the letters in their order. */
export interface LooseHit {
  readonly file: number;
  /** Absent for the path of the file. */
  readonly line?: number;
  readonly role?: string;
  readonly at: readonly number[];
  readonly score: number;
}
type LineHits = Map<number, LineHit[]>;

interface LooseWord extends Fit {
  readonly word: string;
}

const longestFirst = (words: readonly string[]): string[] =>
  words.toSorted((a, b) => b.length - a.length);
const byScore = (
  a: { readonly score: number },
  b: { readonly score: number },
): number => b.score - a.score;

/** Whether a line holds a word. One of up to three letters has to begin a word there, or every `is` would lie in `this`. */
function holds(text: string, low: string, word: string): boolean {
  if (word.length > 3 || !isInWord(word[0])) return low.includes(word);
  let at = low.indexOf(word);
  while (at >= 0) {
    if (beginsWord(text, at)) return true;
    at = low.indexOf(word, at + 1);
  }
  return false;
}

/** How well a name answers: the name itself, its beginning, the beginning of a word in it, anywhere in it. The letters' own case decides between equals. */
function rankOf(
  name: string,
  at: number,
  length: number,
  typed: string,
): number {
  const inName = beginsWord(name, at) ? 16 : 6;
  const place = at === 0 ? 24 : inName;
  const isSameCase = name.slice(at, at + length) === typed.slice(-length);
  return (
    (length >= name.length ? 40 : place) +
    (isSameCase ? 3 : 0) -
    Math.min(6, (name.length - length) * 0.12)
  );
}

/** A word of the code that has the letters in their order, in a list of its own, or none. */
function looseWord(word: string, letters: string): LooseWord[] {
  const low = word.toLowerCase();
  const fit = low.includes(letters) ? null : looseFit(letters, word, low);
  return fit !== null && fit.score >= GOOD + 1.4 ? [{ word, ...fit }] : [];
}

export class Question {
  readonly index: Index;
  /** As it was typed, and in small letters. White space at its end belongs to it. */
  readonly typed: string;
  readonly low: string;
  readonly words: readonly string[];

  names: NameHit[] = [];
  readonly uses: LineHits = new Map();
  /** Lines that hold all the words, but not one after the other. */
  readonly scattered: LineHits = new Map();
  loose: LooseHit[] = [];

  /** Whether everything is found but loose letters. */
  isLoose = false;
  /** Whether there are more lines than are kept. */
  hasMore = false;
  #lines = 0;
  /** The lines that are found already. */
  readonly #had = new Set<number>();
  readonly #files = new Set<number>();
  /** The files that hold the exact text, once all have been looked through. */
  #holding: number[] = [];
  #hasAllExact = false;
  readonly #pool: readonly number[];
  readonly #work: Generator<void, void>;

  /** `before` is the question asked last. If this one only goes on from it, only what answered it is looked through. */
  constructor(index: Index, text: string, before?: Question) {
    this.index = index;
    this.typed = text.trimStart();
    this.low = lowered(this.typed);
    this.words = this.low.split(/\s+/).filter(Boolean);
    const pool = before?.index === index ? before.poolFor(this.low) : undefined;
    this.#pool = pool ?? index.order;
    this.#work = this.#search();
  }

  /** The files that can hold a longer question, or undefined if that is not known. */
  poolFor(longer: string): readonly number[] | undefined {
    const isKnown = this.#hasAllExact && !this.hasMore && this.low !== "";
    return isKnown && longer.startsWith(this.low) ? this.#holding : undefined;
  }

  /** Goes on for some milliseconds, and says whether nothing is left to do. */
  work(milliseconds = Infinity): boolean {
    const end = performance.now() + milliseconds;
    do {
      if (this.#work.next().done === true) return true;
    } while (performance.now() <= end);
    return false;
  }

  /** What one is told. Loose guesses are no matches. */
  get count(): {
    readonly matches: number;
    readonly files: number;
    readonly more: boolean;
  } {
    const files = new Set([...this.#files, ...this.names.map((n) => n.file)]);
    return {
      matches: this.names.length + this.#lines,
      files: files.size,
      more: this.hasMore,
    };
  }

  *#search(): Generator<void, void> {
    if (this.words.length === 0) return;
    this.#findNames();
    yield;
    for (const file of this.#pool) {
      if (this.hasMore) break;
      this.#findExact(file);
      yield;
    }
    this.#hasAllExact = true;
    if (this.words.length > 1) yield* this.#eachFileWithRoom();
    const typed = this.low.trim().length;
    const found = this.#lines + this.names.length;
    let looseWords: readonly LooseWord[] = [];
    if (typed > 2 && found < ENOUGH) {
      looseWords = yield* this.#findLoose();
      this.loose = this.loose.toSorted(byScore).slice(0, MOST_LOOSE.hits);
    }
    this.isLoose = true;
    if (looseWords.length > 0) yield* this.#findUsesOf(looseWords);
  }

  *#eachFileWithRoom(): Generator<void, void> {
    const words = longestFirst(this.words);
    for (const file of this.index.order) {
      if (this.#lines >= MOST_LINES) return;
      this.#findScattered(file, words);
      yield;
    }
  }

  // Names

  #findNames(): void {
    this.#findDefining();
    const isOneWord = this.words.length === 1;
    if (isOneWord) this.#findFiles(this.words[0] as string);
    else this.#findDefiningAll();
    this.names = this.names.toSorted(byScore);
    for (const { file, defining } of this.names) {
      if (defining === undefined) continue;
      this.#had.add(lineKey(file, defining.line));
      this.#files.add(file);
    }
  }

  /** The exact text on lines that define something. */
  #findDefining(): void {
    const typed = this.typed.trimEnd();
    const word = this.low.trim();
    const lines = this.index.defining;
    for (const { defining, begins, at } of lines.holding(this.low)) {
      const from = at - begins - (defining.nameAt - defining.from);
      const to = from + this.low.trimEnd().length;
      const { name, file, weight } = defining;
      if (to <= 0) {
        // The word before the name, as in `class`.
        const isWord = isWhole(lines.text, at, word.length);
        const score = (KINDS.has(word) && isWord ? 26 : 10) + weight * 5;
        this.names.push({ file, defining, isInside: !isWord, score });
      } else if (from < name.length) {
        const first = Math.max(0, from);
        const length = Math.min(name.length, to) - first;
        const isSame =
          name.slice(first, first + length) === typed.slice(-length);
        this.names.push({
          file,
          defining,
          isInside: first > 0 && !beginsWord(name, first),
          score:
            rankOf(name, first, length, typed) + weight * 5 + (isSame ? 1 : 0),
        });
      }
      if (this.names.length > MOST_DEFINING) return;
    }
  }

  /** All the words on a line that defines something, one of them in its name. */
  #findDefiningAll(): void {
    const had = new Set(this.names.map((n) => n.defining));
    const words = longestFirst(this.words);
    const { defining: lines, texts } = this.index;
    for (const { defining, begins } of lines.holding(words[0] as string)) {
      if (had.has(defining)) continue;
      const { file, from, weight } = defining;
      const low = lines.text.slice(begins, lines.text.indexOf("\n", begins));
      const text = (texts[file] as string).slice(from, from + low.length);
      const name = defining.name.toLowerCase();
      const inName = words.filter((w) => name.includes(w));
      if (inName.length === 0 || !words.every((w) => holds(text, low, w))) {
        continue;
      }
      const covered = inName.reduce((n, w) => n + w.length, 0) / name.length;
      const all = inName.length === words.length ? 6 : 0;
      const score = 4 + all + covered * 4 + weight * 5;
      this.names.push({ file, defining, isInside: true, score });
    }
  }

  #findFiles(word: string): void {
    const { paths, lowPaths, weights } = this.index;
    const isPath = word.includes("/");
    lowPaths.forEach((low, file) => {
      const nameAt = this.index.nameIn(file);
      const at = low.indexOf(word, isPath ? 0 : nameAt);
      if (at < 0) return;
      const weight = weights[file] as number;
      const name = (paths[file] as string).slice(nameAt);
      const from = Math.max(0, at - nameAt);
      const stem = name.replace(/\.[^.]+$/, "");
      const isExact = [stem.length, name.length].includes(word.length);
      const rank = isExact ? 41 : rankOf(name, from, word.length, this.typed);
      this.names.push({
        file,
        isInside: !isPath && from > 0 && !beginsWord(name, from),
        score: isPath ? 30 + weight : rank + weight * 5,
      });
    });
  }

  // Lines

  #keep(
    into: LineHits,
    file: number,
    line: number,
    hit: Omit<LineHit, "line">,
  ): void {
    const key = lineKey(file, line);
    if (this.#had.has(key)) return;
    this.#had.add(key);
    if (this.#lines >= MOST_LINES) {
      this.hasMore = true;
      return;
    }
    this.#lines++;
    this.#files.add(file);
    const known = into.get(file);
    if (known === undefined) into.set(file, [{ line, ...hit }]);
    else known.push({ line, ...hit });
  }

  /** The lines of a file that hold a text, each with the first place where it stands. */
  *#linesWith(
    file: number,
    text: string,
  ): Generator<{ line: number; from: number; to: number; at: number }> {
    const { index } = this;
    const low = index.lowTexts[file] as string;
    let at = low.indexOf(text);
    while (at >= 0) {
      const line = index.lineAt(file, at);
      const [from, to] = index.spanOf(file, line) as [number, number];
      yield { line, from, to, at };
      if (to >= low.length) return;
      at = low.indexOf(text, to + 1);
    }
  }

  #findExact(file: number): void {
    const { lowTexts, texts } = this.index;
    const low = lowTexts[file] as string;
    const typed = this.low.trimEnd();
    let isHolding = false;
    for (const { line, from, at } of this.#linesWith(file, this.low)) {
      if (!isHolding) this.#holding.push(file);
      isHolding = true;
      const column = at - from;
      this.#keep(this.uses, file, line, {
        column,
        isWhole: isWhole(low, at, typed.length),
        isDefining:
          column < NEAR &&
          beginsWord(texts[file] as string, at) &&
          DEFINES.test(low.slice(from, at) + typed),
      });
      if (this.hasMore) return;
    }
  }

  /** The lines of a file that hold all the words somewhere. */
  #findScattered(file: number, words: readonly string[]): void {
    const low = this.index.lowTexts[file] as string;
    if (!words.every((w) => low.includes(w))) return;
    const [longest = ""] = words;
    for (const { line, from, to, at } of this.#linesWith(file, longest)) {
      const lowLine = low.slice(from, to);
      if (to - from >= LONG) {
        const together = this.#closeTogether(file, [from, to], at, words);
        if (together === undefined) continue;
        this.#keep(this.scattered, file, line, {
          column: together - from,
          isWhole: false,
          isDefining: false,
        });
        continue;
      }
      const text = (this.index.texts[file] as string).slice(from, to);
      if (!words.every((w) => holds(text, lowLine, w))) continue;
      this.#keep(this.scattered, file, line, {
        column: at - from,
        isWhole: words.every((w) =>
          isWhole(lowLine, lowLine.indexOf(w), w.length),
        ),
        isDefining: false,
      });
    }
  }

  /** Where on an endless line all the words stand close together. Somewhere on it one finds every word there is. */
  #closeTogether(
    file: number,
    [from, to]: readonly [number, number],
    first: number,
    words: readonly string[],
  ): number | undefined {
    const [longest = ""] = words;
    const lowText = this.index.lowTexts[file] as string;
    let at = first;
    while (at >= 0 && at < to) {
      const begin = Math.max(from, at - NEAR);
      const end = Math.min(to, at + NEAR);
      const low = lowText.slice(begin, end);
      const text = (this.index.texts[file] as string).slice(begin, end);
      if (words.every((w) => holds(text, low, w))) {
        return begin + Math.min(...words.map((w) => low.indexOf(w)));
      }
      at = lowText.indexOf(longest, at + longest.length);
    }
    return undefined;
  }

  // Loose letters

  /** Lines that define something first, then paths, then every other word of the code. */
  *#findLoose(): Generator<void, readonly LooseWord[]> {
    const { defining, paths, words } = this.index;
    const letters = this.words.join("");
    const isOneWord = this.words.length === 1;
    const { definingLetters, pathLetters } = this.index;
    for (const i of this.#holdingAll(letters, definingLetters)) {
      if (i === undefined) yield;
      else {
        this.#guessDefining(defining.all[i] as Defining, letters, isOneWord);
      }
    }
    if (!isOneWord) return [];
    for (const file of this.#holdingAll(letters, pathLetters)) {
      if (file === undefined) yield;
      else this.#guessPath(file, paths[file] as string, letters);
    }
    const found: LooseWord[] = [];
    for (const i of this.#holdingAll(letters, words.letters)) {
      if (i === undefined) yield;
      else found.push(...looseWord(words.all[i] as string, letters));
    }
    return found.toSorted(byScore).slice(0, MOST_LOOSE.words);
  }

  /** The numbers of those that hold all these letters. Now and then it gives none, for whoever has to stop. */
  *#holdingAll(
    letters: string,
    masks: Uint32Array,
  ): Generator<number | undefined> {
    const mask = lettersIn(letters);
    for (const [i, own] of masks.entries()) {
      if (i % 64 === 63) yield undefined;
      if ((own & mask) === mask) yield i;
    }
  }

  #guessDefining(
    defining: Defining,
    letters: string,
    isOneWord: boolean,
  ): void {
    const { file, line, name, role, weight, from, nameAt, to } = defining;
    if (this.#had.has(lineKey(file, line))) return;
    const offset = nameAt - from;
    const inName = isOneWord ? looseFit(letters, name) : null;
    const push = (at: readonly number[], score: number): void => {
      this.loose.push({ file, line, role, at, score: score + weight });
    };
    if (inName !== null && inName.score >= GOOD) {
      push(
        inName.at.map((x) => x + offset),
        inName.score,
      );
      return;
    }
    const text = this.index.texts[file] as string;
    const inLine = looseFit(
      letters,
      text.slice(from, Math.min(to, from + HEAD)),
    );
    if (inLine === null || inLine.score < GOOD + 2) return;
    const own = inLine.at.filter(
      (x) => x >= offset && x < offset + name.length,
    );
    if (own.length >= letters.length * 0.6) push(inLine.at, inLine.score - 0.5);
  }

  #guessPath(file: number, path: string, letters: string): void {
    if ((this.index.lowPaths[file] as string).includes(letters)) return;
    const nameAt = this.index.nameIn(file);
    const stem = path.slice(nameAt).replace(/\.[^.]+$/, "");
    const inName = looseFit(letters, stem);
    const isInName = inName !== null && inName.score >= GOOD;
    const fit = isInName ? inName : looseFit(letters, path);
    if (fit === null || fit.score < GOOD) return;
    this.loose.push({
      file,
      at: fit.at.map((x) => x + (isInName ? nameAt : 0)),
      score: fit.score + (this.index.weights[file] as number) + 0.5,
    });
  }

  /** The lines on which the words stand that come closest. */
  *#findUsesOf(words: readonly LooseWord[]): Generator<void, void> {
    const { index } = this;
    const had = new Set(this.loose.map((h) => lineKey(h.file, h.line ?? 0)));
    let uses = 0;
    for (const file of index.order) {
      for (const { word, at, score } of words) {
        let inFile = 0;
        for (const found of this.#wholeWords(file, word)) {
          if (inFile >= MOST_LOOSE.inFile || uses >= MOST_LOOSE.uses) break;
          const line = index.lineAt(file, found);
          const key = lineKey(file, line);
          if (this.#had.has(key) || had.has(key)) continue;
          had.add(key);
          inFile++;
          uses++;
          const [from] = index.spanOf(file, line) as [number, number];
          this.loose.push({
            file,
            line,
            at: at.map((x) => x + found - from),
            score: score - 1 + (index.weights[file] as number) * 0.5,
          });
        }
      }
      if (uses >= MOST_LOOSE.uses) return;
      yield;
    }
  }

  *#wholeWords(file: number, word: string): Generator<number> {
    const text = this.index.texts[file] as string;
    let at = text.indexOf(word);
    while (at >= 0) {
      if (isWhole(text, at, word.length)) yield at;
      at = text.indexOf(word, at + word.length);
    }
  }
}
