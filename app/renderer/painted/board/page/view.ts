// A page of code on the board. Only the rows that one sees are there, with some
// beyond them. They move under a title and beside a line at the edge, which stay.

import type { Jump, Top } from "../../easel/piece.ts";
import { widthOf } from "../../easel/letterer.ts";
import { besideName } from "../called.ts";
import { AMBER, gem, lineTile, wiped } from "../chalk.ts";
import type { Part } from "../code/judged.ts";
import type { Goal } from "../code/links.ts";
import type { Page } from "../code/project.ts";
import { type Context, add, density, place } from "../sheet.ts";
import { INK, write } from "../words.ts";
import { drawBelow } from "./capture.ts";
import { type Head, type HeadLine, factsOf, headOf } from "./head.ts";
import { Pointing } from "./pointing.ts";
import { Rail } from "./rail.ts";
import { Remark } from "./remark.ts";
import { type Sizes, sizesOf } from "./sizes.ts";
import { type Found, type Marks, PageText } from "./text.ts";
import { Travel } from "./travel.ts";

/** One title is always written the same way. */
const TITLE_SEED = 4;
/** Matches in one file that are found, and from where on nobody counts them. */
const MOST_FOUND = 5000;

/** A rectangle in pixels of the page. */
export interface Box {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}
export interface PageOrder {
  readonly page: Page;
  /** What it is called. */
  readonly name: string;
  readonly box: Box;
  readonly isNarrow: boolean;
  /** Without a title the page only shows its rows, from its upper edge on if the board is narrow. */
  readonly hasTitle: boolean;
  /** The line one came for, from 1, and where the match lies in it. */
  readonly line: number;
  readonly match?: readonly [from: number, to: number] | undefined;
  /** What stands at the top. Without it the line does, with the comment above it. */
  readonly top?: Top;
  /** One only glances at the line, so there is something above it, too. */
  readonly isGlance?: boolean;
  /** A name was followed, from a line of this page. */
  readonly follow: (goal: Goal, from: number) => void;
  /** Somebody asks who uses what is defined on a line, or the whole file if it is 0. */
  readonly who: (line: number, name: string) => void;
  /** Walks directly to where this file or entity stands in the world. */
  readonly go?: () => void;
}

/** How many matches there are of a word somebody looks for, and the how manieth one looks at, from 1. */
export interface Count {
  readonly of: number;
  readonly now: number;
}

/** The line along the part of a file that one is in, and along a weak one. */
const HAIRS = { plain: "#7fa09c", weak: AMBER } as const;
/** Draws those lines before the first page needs them, since that takes as long as a whole beat. */
export function bringHairs(): void {
  for (const color of Object.values(HAIRS)) lineTile(color, density());
}

function folderFor(path: string, name: string, isFolder: boolean): string {
  if (!isFolder) return besideName(path, name);
  if (path === "/") return "";
  const trimmed = path.replace(/\/$/, "");
  const slash = trimmed.lastIndexOf("/");
  return slash < 0 ? "/" : trimmed.slice(0, slash);
}

function headFor({ page, name, box, go }: PageOrder, sizes: Sizes): Head {
  return headOf({
    name,
    folder: folderFor(page.path, name, page.isFolder),
    pagePath: page.path,
    facts: factsOf({ ...page, hasPlace: go !== undefined }),
    title: sizes.title,
    font: sizes.font,
    width: box.width,
    widthOf: (text, size) => widthOf(text, size, TITLE_SEED),
  });
}

export class PageView {
  readonly element: HTMLElement;
  readonly page: Page;
  readonly sizes: Sizes;
  readonly #order: PageOrder;
  readonly #text: PageText;
  readonly #travel: Travel;
  readonly #rail: Rail;
  readonly #pointing: Pointing;
  readonly #pane: HTMLElement;
  readonly #roll: HTMLElement;
  readonly #rows = new Map<number, HTMLElement>();
  #title: readonly HTMLElement[] = [];
  #marks: Marks;
  #hair: HTMLElement | undefined;
  #remark: Remark | undefined;
  /** The weak part one was led to last, for as long as nothing has moved since. */
  #led: { readonly part: Part; readonly at: number } | undefined;

  constructor(parent: Element, order: PageOrder) {
    const { page, box, isNarrow, hasTitle } = order;
    this.#order = order;
    this.page = page;
    const form = {
      isNarrow,
      isBare: isNarrow && !hasTitle,
      lines: page.lines.length,
    };
    const plain = sizesOf(box, form);
    const head = hasTitle ? headFor(order, plain) : undefined;
    this.sizes = sizesOf(box, { ...form, more: head?.more ?? 0 });
    const { font, lead, code, top, seen } = this.sizes;

    this.element = add(parent, "section", "board-page");
    place(this.element, box);
    this.element.style.fontSize = `${font}px`;
    this.element.style.setProperty("--lead", `${lead}px`);
    this.element.style.setProperty("--num", `${code}px`);
    this.#pane = add(this.element, "div", "rows");
    place(this.#pane, { top, height: seen * lead });
    this.#roll = add(this.#pane, "div", "roll");

    this.#text = new PageText(page, this.sizes, box.width);
    this.#rail = new Rail(this.#text, this.sizes, box.height);
    this.element.append(this.#rail.element);
    this.#travel = new Travel(this.#text.rows, () => this.#show());
    if (head !== undefined) this.#title = this.#writeHead(head);
    const { line, match } = order;
    this.#marks = { here: page.isFolder ? 0 : line, match };
    this.#markWeak();
    this.#markPart();
    this.#pointing = new Pointing(this.element, {
      pane: this.#pane,
      rail: this.#rail,
      text: this.#text,
      travel: this.#travel,
      sizes: this.sizes,
      said: (): Part | undefined => this.#remark?.part,
      say: (part): void => this.#say(part),
      hush: (): void => this.#hush(),
      jump: (row): void => this.#jump(row),
      push: (pixels): void => this.#push(pixels),
      follow: order.follow,
      who: order.who,
    });
    this.#travel.jump(this.#firstTop());
  }

  /** What stands at the top now, to open the page there again. */
  get top(): Top {
    const row = Math.round(this.#travel.at);
    if (row >= this.#text.rows.count) return { line: 0, letter: 0 };
    const { line, from } = this.#text.rows.row(row);
    return { line, letter: from };
  }

  /** Whether the key moved the page. */
  key({ key, shiftKey, metaKey, ctrlKey, altKey }: KeyboardEvent): boolean {
    if (metaKey || ctrlKey || altKey) return false;
    const { at } = this.#travel;
    const page = this.sizes.seen - 2;
    const steps: Readonly<Record<string, 1 | -1>> = {
      ArrowDown: 1,
      ArrowUp: -1,
    };
    const goals: Readonly<Record<string, number>> = {
      PageDown: at + page,
      PageUp: at - page,
      Home: 0,
      End: Infinity,
      " ": shiftKey ? at - page : at + page,
    };
    const [step, goal] = [steps[key], goals[key]];
    if (step === undefined && goal === undefined) return false;
    this.#hush();
    if (step !== undefined) this.#travel.step(step);
    if (goal !== undefined) this.#travel.jump(goal);
    return true;
  }

  /** Goes to a line of this page and marks it. */
  goTo(line: number): void {
    this.#mark(line);
    this.#jump(this.#topFor(line));
    this.#redraw();
  }
  /** Goes back to where one was on this page. */
  goBack({ line, top }: Jump): void {
    this.#mark(line);
    this.#jump(this.#text.rows.at(top.line, top.letter));
    this.#redraw();
  }
  /** Goes to the next weak part, or to the one before, and round. Gives its line. */
  goToWeak(by: 1 | -1): number | undefined {
    const { weak } = this.page;
    if (weak.length === 0) return undefined;
    const { at } = this.#travel;
    const rowOf = ({ line }: Part): number => this.#text.rows.first(line - 1);
    const next =
      this.#led?.at === at
        ? weak.indexOf(this.#led.part) + by
        : this.#weakFrom(at, by);
    const part = weak[(next + weak.length) % weak.length] as Part;
    this.#mark(part.line);
    this.#jump(rowOf(part) - 3);
    this.#redraw();
    this.#say(part);
    this.#led = { part, at: this.#travel.at };
    return part.line;
  }

  /** The next weak part from a row on, or the last one before it. */
  #weakFrom(row: number, by: 1 | -1): number {
    const { weak } = this.page;
    const { rows } = this.#text;
    if (by < 0) return weak.findLastIndex((p) => rows.first(p.line - 1) < row);
    return Math.max(
      0,
      weak.findIndex((p) => rows.first(p.line - 1) >= row),
    );
  }

  /** Marks every place of a word and goes to the first from where one is. */
  find(word: string): Count {
    const small = word.toLowerCase();
    const found: Found[] = [];
    for (const [line, text] of this.page.lines.entries()) {
      if (small === "" || found.length >= MOST_FOUND) break;
      const low = text.toLowerCase();
      let from = low.indexOf(small);
      while (from >= 0) {
        found.push({ line, from, to: from + small.length });
        from = low.indexOf(small, from + small.length);
      }
    }
    const keep = this.#marks.now?.line ?? this.top.line;
    const now = found.find(({ line }) => line >= keep) ?? found[0];
    this.#marks = { ...this.#marks, found, now };
    this.#reveal();
    return this.#count();
  }
  findNext(by: 1 | -1): Count {
    const { found = [], now } = this.#marks;
    if (now !== undefined) {
      const next = found.indexOf(now) + by;
      const { length } = found;
      this.#marks = { ...this.#marks, now: found[(next + length) % length] };
      this.#reveal();
    }
    return this.#count();
  }
  endFind(): void {
    const { here, match } = this.#marks;
    this.#marks = { here, match };
    this.#redraw();
  }
  /** Something else may stand where the title is. */
  showTitle(isShown: boolean): void {
    for (const element of this.#title) {
      element.style.display = isShown ? "" : "none";
    }
  }

  /** Draws everything one sees, in the page's own coordinates. */
  drawOn(g: Context): void {
    drawBelow(g, this.element, {
      pane: ".rows",
      rows: ".row",
      grounds: ".lead, .own, .hit",
      round: 1.5,
    });
  }
  close(): void {
    this.#pointing.end();
    this.#travel.end();
    this.element.remove();
  }

  // What stands there

  #writeHead({ size, lines }: Head): HTMLElement[] {
    const { x, y } = this.sizes.title;
    const { element } = write(this.element, this.#order.name, {
      size,
      x,
      y,
      color: INK,
      seed: TITLE_SEED,
    });
    return [element, ...lines.map((line) => this.#writeLine(line))];
  }
  #writeLine({ is, x, y, words }: HeadLine): HTMLElement {
    const line = add(this.element, "div", is);
    place(line, { left: x, top: y });
    for (const { text, mark, path } of words) {
      if (mark === undefined) {
        line.append(text);
        continue;
      }
      const word = add(line, "span", mark);
      word.append(text);
      this.#wireHeadWord(word, mark, path);
    }
    return line;
  }
  #wireHeadWord(
    word: HTMLElement,
    mark: NonNullable<HeadLine["words"][number]["mark"]>,
    path: string | undefined,
  ): void {
    if (mark === "users") {
      word.addEventListener("click", (event) => {
        event.stopPropagation();
        this.#order.who(0, this.#order.name);
      });
    } else if (mark === "walk") {
      word.addEventListener("click", (event) => {
        event.stopPropagation();
        this.#order.go?.();
      });
    } else if (mark === "folder-part" && path !== undefined) {
      word.addEventListener("click", (event) => {
        event.stopPropagation();
        this.#order.follow({ path, line: 1 }, 1);
      });
    }
  }

  /** The place for marks, left of the numbers. */
  get #margin(): number {
    return this.sizes.isNarrow ? 5 : 13;
  }
  #markWeak(): void {
    const { lead, isNarrow } = this.sizes;
    if (this.page.lines.length === 0) this.#wipeEmpty();
    for (const { line } of this.page.weak) {
      const mark = gem(isNarrow ? 8 : 10.5, line, density());
      this.#roll.append(mark.element);
      place(mark.element, {
        left: this.#margin - mark.half,
        top: (this.#text.rows.first(line - 1) + 0.5) * lead - mark.half,
      });
    }
  }
  /** Where there is nothing to read the palm has been over the board. */
  #wipeEmpty(): void {
    const { lead, code, top } = this.sizes;
    const width = Math.min(this.#order.box.width * 0.42, 420);
    const wiping = wiped(width, lead * 4, 17, density());
    this.element.append(wiping.element);
    place(wiping.element, {
      left: code - wiping.x,
      top: top + lead * 2 - wiping.y,
    });
  }
  /** Draws a line along the part of the file that one is in. */
  #markPart(): void {
    this.#hair?.remove();
    this.#hair = undefined;
    const { here } = this.#marks;
    const [own] = this.page.definitions
      .filter((d) => d.line <= here && d.end >= here && d.end > d.line)
      .toSorted((a, b) => a.end - a.line - (b.end - b.line));
    if (own === undefined) return;
    const { lead } = this.sizes;
    const top = (this.#text.rows.first(own.line - 1) + 1) * lead + 1;
    this.#hair = add(this.#roll, "div", "hair");
    place(this.#hair, {
      left: this.#margin - 2,
      top,
      height: this.#text.rows.first(own.end) * lead - top - 4,
    });
    const isWeak = this.page.weak.some((p) => p.line === own.line);
    const color = isWeak ? HAIRS.weak : HAIRS.plain;
    this.#hair.style.color = color;
    this.#hair.style.background = lineTile(color, density());
  }

  /** Brings the rows that one sees now, and some beyond them. */
  #show(): void {
    const { at, isResting } = this.#travel;
    const { rows } = this.#text;
    const { seen, lead } = this.sizes;
    const first = Math.max(0, Math.floor(at) - seen);
    const end = Math.min(rows.count, Math.ceil(at) + 2 * seen);
    for (const [row, element] of this.#rows) {
      if (row >= first && row < end) continue;
      element.remove();
      this.#rows.delete(row);
    }
    this.#roll.append(...this.#missing(first, end));
    this.#hideHalf();
    this.#roll.style.transform = `translate3d(0,${-at * lead}px,0)`;
    this.#pane.classList.toggle("moving", !isResting);
    const found = this.#marks.found?.map((f) => rows.at(f.line, f.from));
    this.#rail.draw(at, found);
  }
  #missing(first: number, end: number): HTMLElement[] {
    const fresh: HTMLElement[] = [];
    for (let row = first; row < end; row++) {
      if (this.#rows.has(row)) continue;
      const element = this.#text.element(row, this.#marks);
      this.#rows.set(row, element);
      fresh.push(element);
    }
    return fresh;
  }
  /** At rest one never sees half a line. */
  #hideHalf(): void {
    const { at, isResting } = this.#travel;
    const whole = isResting ? at + this.#text.rows.wholeFrom(at) : Infinity;
    for (const [row, element] of this.#rows) {
      const isHalf =
        row >= whole &&
        row < at + this.sizes.seen &&
        !this.#text.isDrawing(row);
      element.style.visibility = isHalf ? "hidden" : "";
    }
  }
  #redraw(): void {
    for (const element of this.#rows.values()) element.remove();
    this.#rows.clear();
    this.#show();
  }

  // Where one is

  #firstTop(): number {
    const { rows } = this.#text;
    const { line, match, top, isGlance } = this.#order;
    const { length } = this.page.lines;
    if (length === 0) return 0;
    if (top !== undefined) {
      return rows.at(Math.min(top.line, length - 1), top.letter);
    }
    const own = Math.max(0, Math.min(line, length) - 1);
    const beside = isGlance ? rows.topAround(own) : this.#topFor(line);
    const goal = own > 0 ? beside : 0;
    if (match === undefined) return goal;
    return rows.topToSee(goal, own, match[0]);
  }
  #topFor(line: number): number {
    const last = this.page.lines.length;
    if (last === 0) return 0;
    return this.#text.rows.topFor(Math.min(line, last) - 1, (l) =>
      this.#text.isComment(l),
    );
  }
  #mark(line: number): void {
    this.#marks = { here: line, match: undefined };
    this.#markPart();
  }
  #jump(row: number): void {
    this.#hush();
    this.#travel.jump(row);
  }
  #push(pixels: number): void {
    this.#hush();
    this.#travel.push(pixels / this.sizes.lead);
  }

  #count(): Count {
    const { found = [], now } = this.#marks;
    return {
      of: found.length,
      now: now === undefined ? 0 : found.indexOf(now) + 1,
    };
  }
  /** Brings the match one looks at into sight. */
  #reveal(): void {
    const { now } = this.#marks;
    if (now !== undefined) {
      const row = this.#text.rows.at(now.line, now.from);
      const { at } = this.#travel;
      const { seen } = this.sizes;
      const isSeen = row >= at && row < at + seen - 1;
      if (!isSeen) this.#jump(row - Math.floor(seen / 2));
    }
    this.#redraw();
  }

  // What is said of a part

  #say(part: Part): void {
    this.#hush();
    const { rows } = this.#text;
    const { rail } = this.sizes;
    this.#remark = new Remark(part, {
      roll: this.#roll,
      sizes: this.sizes,
      text: this.#text,
      travel: this.#travel,
      room: this.#order.box.width - (rows.fits ? 14 : rail + 10),
    });
    for (let r = rows.first(part.line - 1); r < rows.first(part.line); r++) {
      this.#rows.get(r)?.classList.add("asked");
    }
  }
  #hush(): void {
    this.#pointing.forget();
    this.#remark?.end();
    this.#remark = undefined;
    for (const row of this.#rows.values()) row.classList.remove("asked");
  }
}
