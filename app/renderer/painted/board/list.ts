// The list of a search: the files that answer, and their lines.

import { besideCut, besideName } from "./called.ts";
import { LETTER, across } from "./code/rows.ts";
import type { Sizes } from "./page/sizes.ts";
import type { Box } from "./page/view.ts";
import { type ListRow, clipped, isChoosable } from "./search-view.ts";
import { add, place } from "./sheet.ts";

/** Pixels of its letters on a usual board. */
const USUAL = 13;
/** Rows that are drawn beyond the chosen one. The others are added when one gets near them. */
const AHEAD = 30;

/** A text with what was found marked behind it. The text itself stays whole, or its letters would take other shapes with every key. */
function addMarked(
  parent: HTMLElement,
  text: string,
  marks: readonly (readonly [number, number])[],
): void {
  for (const [a, b] of marks) {
    const [from, to] = [Math.max(0, a), Math.min(text.length, b)];
    if (to <= from) continue;
    const left = across(text.slice(0, from));
    const mark = add(parent, "span", "mark");
    mark.style.left = `calc(var(--at) + ${left}ch)`;
    mark.style.width = `${across(text.slice(0, to)) - left}ch`;
  }
  parent.append(text);
}

export class List {
  readonly #element: HTMLElement;
  readonly #nameOf: (path: string) => string;
  /** Letters that fit into a line. */
  readonly #room: number;
  #rows: readonly ListRow[] = [];
  #chosen = 0;

  constructor(
    board: HTMLElement,
    {
      box,
      sizes,
      nameOf,
      onTake,
    }: {
      readonly box: Box;
      readonly sizes: Sizes;
      readonly nameOf: (path: string) => string;
      /** A row was clicked. */
      readonly onTake: (row: number) => void;
    },
  ) {
    this.#nameOf = nameOf;
    this.#element = add(board, "div", "list");
    place(this.#element, box);
    const font = sizes.isNarrow
      ? 11
      : USUAL * Math.min(1.2, Math.sqrt(sizes.scale));
    this.#element.style.fontSize = `${font}px`;
    const beside = sizes.isNarrow ? 50 : 88;
    this.#room = Math.floor((box.width - beside) / (font * LETTER));
    // Or a click would take the keyboard away from the field.
    this.#element.addEventListener("mousedown", (e) => e.preventDefault());
    this.#element.addEventListener("click", (event) => {
      const item = (event.target as Element).closest(".item");
      if (item === null) return;
      onTake([...this.#element.children].indexOf(item));
    });
    this.#element.addEventListener("scroll", () => this.#fillAhead(), {
      passive: true,
    });
  }

  /** Shows other rows. */
  show(rows: readonly ListRow[], chosen: number): void {
    this.#rows = rows;
    this.#chosen = chosen;
    this.#element.replaceChildren();
    this.#fill(chosen + AHEAD);
    this.#keepInSight(false);
  }
  /** Goes on with rows that begin with those that one sees already. */
  goOn(rows: readonly ListRow[]): void {
    this.#rows = rows;
    this.#fill(this.#chosen + AHEAD);
  }
  /** How many rows are drawn. */
  get drawn(): number {
    return this.#element.childElementCount;
  }
  choose(row: number, isKeyboard = false): void {
    this.#element.children[this.#chosen]?.classList.remove("on");
    this.#chosen = row;
    this.#fill(row + AHEAD);
    this.#element.children[row]?.classList.add("on");
    this.#keepInSight(isKeyboard);
  }

  #fill(to: number): void {
    const more = this.#rows.slice(this.drawn, to);
    const from = this.drawn;
    more.forEach((row, i) => this.#add(row, from + i === this.#chosen));
  }
  #fillAhead(): void {
    const { scrollTop, clientHeight, scrollHeight } = this.#element;
    const isNearEnd = scrollTop + 2 * clientHeight > scrollHeight;
    if (isNearEnd) this.#fill(this.drawn + 2 * AHEAD);
  }
  #keepInSight(isKeyboard: boolean): void {
    const item = this.#element.children[this.#chosen];
    if (!(item instanceof HTMLElement)) return;
    const target = this.#scrollGoal(item);
    if (target === undefined) return;
    const pane = this.#element;
    const isCalm =
      typeof matchMedia === "function" &&
      matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (typeof pane.scrollTo === "function") {
      pane.scrollTo({
        top: target,
        behavior: isKeyboard && !isCalm ? "smooth" : "auto",
      });
    } else {
      pane.scrollTop = target;
    }
  }
  #scrollGoal(item: HTMLElement): number | undefined {
    const { offsetTop: top, offsetHeight: height } = item;
    const pane = this.#element;
    if (this.#chosen <= 1) return 0;
    if (top < pane.scrollTop + height) return top - height;
    const end = top + 2 * height;
    if (end > pane.scrollTop + pane.clientHeight) {
      return end - pane.clientHeight;
    }
    return undefined;
  }

  #add(row: ListRow, isChosen: boolean): void {
    const item = add(this.#element, "div", `item ${row.is}`);
    item.classList.toggle("pickable", isChoosable(row));
    item.classList.toggle("on", isChosen);
    if (row.is === "file") {
      item.classList.add(row.kind);
      this.#addFile(item, row);
      return;
    }
    const number = add(item, "span", "number");
    if (row.is === "more") {
      item.append(`${row.count} more`);
      return;
    }
    number.append(`${row.line}`);
    const { text, marks } = clipped(row.hit, this.#room);
    addMarked(item, text, marks);
  }
  /** The name of the file, and beside it its folder. A folder has a slash behind its name. */
  #addFile(
    item: HTMLElement,
    { path, marks }: Extract<ListRow, { is: "file" }>,
  ): void {
    const called = this.#nameOf(path);
    if (path.endsWith("/")) {
      addMarked(item, `${called}/`, marks);
      add(item, "span", "folder").append(besideName(path, called));
      return;
    }
    const [folder, name] = besideCut(path, called);
    const nameAt = path.length - name.length;
    const shifted = marks.map(([a, b]) => [a - nameAt, b - nameAt] as const);
    addMarked(item, name, shifted);
    addMarked(add(item, "span", "folder"), folder, marks);
  }
}
