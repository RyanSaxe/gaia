// What one reads on a page: its rows with the pieces of their lines, and where a
// click on a name leads.

import { grammarOf } from "../code/grammar.ts";
import { ENDLESS, type Piece, lexLine } from "../code/lex.ts";
import { type Goal, Leads, isOwned } from "../code/links.ts";
import type { Page } from "../code/project.ts";
import { type Block, LETTER, Rows, across } from "../code/rows.ts";
import { add, place } from "../sheet.ts";
import type { Sizes } from "./sizes.ts";

/** Letters of a line that are marked. */
export interface Found {
  /** From 0. */
  readonly line: number;
  readonly from: number;
  readonly to: number;
}
/** What to mark in the text. */
export interface Marks {
  /** The line one came for, from 1, or 0 if there is none. */
  readonly here: number;
  /** The letters of that line, on a line longer than the board. */
  readonly match: readonly [from: number, to: number] | undefined;
  /** The matches of a word somebody looks for in this file, and the one that is looked at. */
  readonly found?: readonly Found[];
  readonly now?: Found | undefined;
}
/** What a word in a row does: it leads somewhere, or it is defined there. */
export type Target =
  | { readonly is: "lead"; readonly goal: Goal; readonly line: number }
  | { readonly is: "own"; readonly line: number; readonly name: string };

/** A drawing in the file, as large as it is shown. */
interface Shown extends Block {
  readonly svg: string;
  readonly width: number;
  readonly height: number;
}

const COLORED: Readonly<Partial<Record<Piece[2], string>>> = {
  comment: "comment",
  text: "text",
  number: "literal",
  key: "key",
};
const isWithin = (line: number, { from, to }: Block): boolean =>
  line >= from && line <= to;
const stemOf = (path: string): string =>
  path.slice(path.lastIndexOf("/") + 1).split(".", 1)[0] ?? "";

export class PageText {
  readonly page: Page;
  readonly rows: Rows;
  readonly #sizes: Sizes;
  readonly #leads: Leads;
  readonly #own: ReadonlySet<string>;
  readonly #drawings: readonly Shown[];
  readonly #targets = new WeakMap<Element, Target>();

  /** `width` is that of the board. */
  constructor(page: Page, sizes: Sizes, width: number) {
    this.page = page;
    this.#sizes = sizes;
    this.#leads = new Leads(page.links, page.imported);
    this.#own = new Set(
      page.definitions.map(({ line, name }) => `${line} ${name}`),
    );
    const { lead, seen, cols } = sizes;
    const widest = width - sizes.code - sizes.rail - 14;
    const highest = (seen - 2) * lead;
    this.#drawings = page.pictures.flatMap(({ from, to, drawing }): Shown[] => {
      if (drawing === undefined) return [];
      const fit = Math.min(1, widest / drawing.width, highest / drawing.height);
      const height = drawing.height * fit;
      const high = Math.ceil(height / lead) + 1;
      const shown = { svg: drawing.svg, width: drawing.width * fit, height };
      return [{ from, to, high, ...shown }];
    });
    const leftOut = page.pictures
      .filter((p) => p.drawing === undefined)
      .map(({ from, to }): Block => ({ from, to, high: 0 }));
    this.rows = new Rows(page.lines, { cols, seen }, [
      ...this.#drawings,
      ...leftOut,
    ]);
  }

  /** What a click on an element does. */
  targetOf(element: Element): Target | undefined {
    return this.#targets.get(element);
  }
  isDrawing(row: number): boolean {
    return this.#drawingAt(row) !== undefined;
  }
  isComment(line: number): boolean {
    const text = this.page.lines[line] ?? "";
    const first = this.#piecesOf(line).find(
      ([from, to]) => text.slice(from, to).trim() !== "",
    );
    return first?.[2] === "comment";
  }
  /** How far the letters of a row reach, in pixels from the left edge of the board. */
  reach(row: number): number {
    const { code, font } = this.#sizes;
    if (row >= this.rows.count) return code;
    const { line, from, to } = this.rows.row(row);
    const text = (this.page.lines[line] ?? "").slice(from, to);
    const long = text.replaceAll("\t", "  ").trimEnd().length;
    return code + (this.rows.indent(row) + long) * font * LETTER;
  }

  /** One row, with the pieces of its line that lie in it. */
  element(row: number, marks: Marks): HTMLElement {
    const element = document.createElement("div");
    element.className = "row";
    element.style.top = `${row * this.#sizes.lead}px`;
    const drawing = this.#drawingAt(row);
    if (drawing !== undefined) {
      if (this.rows.row(row).from === 0) addDrawing(element, drawing);
      return element;
    }
    const { line, from } = this.rows.row(row);
    const found = this.#foundIn(row, marks);
    if (this.#isHere(row, marks)) element.classList.add("here");
    for (const hit of found) this.#addHit(element, row, hit, marks.now);
    if (from === 0) {
      const number = this.page.isFolder ? "" : `${line + 1}`;
      add(element, "span", "number").append(number);
    }
    const code = add(element, "span", "code");
    code.append(" ".repeat(this.rows.indent(row)));
    this.#addPieces(code, row, found);
    // Letters of one text stand where the font puts them, and those of several are moved to the next quarter of a pixel.
    code.normalize();
    return element;
  }

  #drawingAt(row: number): Shown | undefined {
    const { line } = this.rows.row(row);
    return this.#drawings.find((d) => isWithin(line, d));
  }
  #piecesOf(line: number): readonly Piece[] {
    const { lines, openings, path } = this.page;
    const text = lines[line] ?? "";
    if (text.length > ENDLESS) return [[0, text.length, "plain"]];
    const open = openings.cases[openings.at[line] ?? 0] ?? "";
    return lexLine(text, open, grammarOf(path))[0];
  }

  /** Of a line longer than the board only the row with the match is marked. */
  #isHere(row: number, { here, match }: Marks): boolean {
    const { line } = this.rows.row(row);
    if (line + 1 !== here) return false;
    if (!this.rows.isEndless(row)) return here > 1;
    return match !== undefined && row === this.rows.at(line, match[0]);
  }
  #foundIn(row: number, { here, match, found }: Marks): readonly Found[] {
    const { line, from, to } = this.rows.row(row);
    const isGoal = line + 1 === here && this.rows.isEndless(row);
    const goal =
      isGoal && match !== undefined
        ? [{ line, from: match[0], to: match[1] }]
        : [];
    return (found ?? goal).filter(
      (f) => f.line === line && f.from < to && f.to > from,
    );
  }

  #addHit(
    element: HTMLElement,
    row: number,
    hit: Found,
    now: Found | undefined,
  ): void {
    const { line, from, to } = this.rows.row(row);
    const indent = " ".repeat(this.rows.indent(row));
    const text = this.page.lines[line] ?? "";
    /** Letters from the beginning of the code to one of the line. */
    const column = (letter: number): number =>
      across(indent + text.slice(from, letter));
    const left = column(Math.max(from, hit.from));
    const mark = add(element, "span", hit === now ? "hit now" : "hit");
    mark.style.left = `calc(var(--num) + ${left}ch)`;
    mark.style.width = `${column(Math.min(to, hit.to)) - left}ch`;
  }

  #addPieces(code: HTMLElement, row: number, found: readonly Found[]): void {
    const { line, from, to } = this.rows.row(row);
    const text = this.page.lines[line] ?? "";
    if (this.page.isFolder) {
      const goal = this.#leads.find(line + 1, text, false);
      const name = add(code, "span", "lead");
      name.append(text);
      if (goal !== undefined) {
        this.#targets.set(name, { is: "lead", goal, line: line + 1 });
      }
      return;
    }
    for (const piece of this.#piecesOf(line)) {
      const [begin, end] = [Math.max(from, piece[0]), Math.min(to, piece[1])];
      if (begin >= end) continue;
      const part = text.slice(begin, end);
      const target = this.#target(line, piece);
      const color = COLORED[piece[2]] ?? "";
      if (target === undefined && color === "") {
        code.append(part);
        continue;
      }
      const element = add(code, "span", color);
      element.append(part);
      if (target === undefined) continue;
      element.classList.add(target.is);
      const isFound = found.some((f) => f.from < end && f.to > begin);
      element.classList.toggle("over-hit", isFound);
      this.#targets.set(element, target);
    }
  }

  #target(line: number, piece: Piece): Target | undefined {
    const text = this.page.lines[line] ?? "";
    const word = text.slice(piece[0], piece[1]);
    if (piece[2] === "text") return this.#fileTarget(line, piece, word);
    if (piece[2] !== "name") return undefined;
    if (this.#own.has(`${line + 1} ${word}`)) {
      return { is: "own", line: line + 1, name: word };
    }
    const goal = this.#leads.find(line + 1, word, isOwned(text, piece));
    return goal && { is: "lead", goal, line: line + 1 };
  }
  /** A text that names the file to which its line leads, or the only one after `from`. */
  #fileTarget(
    line: number,
    [from, to]: Piece,
    word: string,
  ): Target | undefined {
    const goal = this.#leads.fileOn(line + 1);
    if (goal === undefined || to - from <= 2) return undefined;
    const text = this.page.lines[line] ?? "";
    const last = word.split(/[/"'`]/).findLast((part) => part !== "");
    const isNamed = last?.split(".", 1)[0] === stemOf(goal.path);
    const isOnly =
      /\bfrom\s*$/.test(text.slice(0, from)) && !/["'`]/.test(text.slice(to));
    if (!isNamed && !isOnly) return undefined;
    return { is: "lead", goal, line: line + 1 };
  }
}

function addDrawing(row: HTMLElement, { svg, width, height }: Shown): void {
  const image = add(row, "img");
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  image.draggable = false;
  place(image, { width, height });
}
