// The search as it hangs on the easel: one field for names and all texts, the
// matches at the left, and the code around the chosen one at the right. The map
// beside the board glows where the matches live.

import type {
  Easel,
  Gesture,
  Hand,
  Pointed,
  SearchPiece,
  SearchView,
} from "../easel/piece.ts";
import { addBehind } from "./behind.ts";
import { type NameOf, idAt } from "./called.ts";
import { waitingLine } from "./chalk.ts";
import type { Library } from "./code/library.ts";
import type { Goal } from "./code/links.ts";
import { Field } from "./field.ts";
import { type Answer, NO_ANSWER } from "./find/answer.ts";
import { type Folder, foldersCalled } from "./folders.ts";
import { isCommand, isFind, letterOf } from "./keys.ts";
import { type Boards, Layer, type Place, emptySearch } from "./layer.ts";
import { List } from "./list.ts";
import { drawBelow } from "./page/capture.ts";
import { type Sizes, sizesOf } from "./page/sizes.ts";
import { type Box, PageView } from "./page/view.ts";
import {
  type ListRow,
  againIn,
  isChoosable,
  keyOf,
  lightsOf,
  rowsOf,
  usersOf,
} from "./search-view.ts";
import { type Context, add, place } from "./sheet.ts";

/** Users of a definition that are enough for a first look. */
const FIRST = 60;
/** Pixels of width that a list and a piece of code need side by side, and of height that one needs over the other. */
const SIDES = 770;
const LEAST = 150;
/** Rows that a page key goes on by. */
const PAGE = 12;

/** Where everything lies. */
interface Layout {
  readonly sizes: Sizes;
  /** In the board's own pixels. */
  readonly list: Box;
  /** In the page's pixels. Absent on a board too low for both. */
  readonly code?: Box;
}
function layOut({ box }: Place): Layout {
  const isNarrow = box.width < SIDES;
  const sizes = sizesOf(box, { isNarrow });
  const top = isNarrow ? 46 : sizes.top + 6;
  const room = box.height - top;
  if (!isNarrow) {
    const width = Math.round(box.width * 0.43);
    const left = box.left + width + 14;
    return {
      sizes,
      list: { left: 0, top, width, height: room - 14 },
      code: { ...box, left, width: box.width - width - 14 },
    };
  }
  const { width } = box;
  if (room < 2 * LEAST) {
    return { sizes, list: { left: 0, top, width, height: room - 8 } };
  }
  const height = Math.round(room * 0.52);
  const codeAt = top + height + 4;
  return {
    sizes,
    list: { left: 0, top, width, height },
    code: { ...box, top: box.top + codeAt, height: box.height - codeAt },
  };
}

/** A search that hangs there. */
interface Opened {
  readonly element: HTMLElement;
  /** The code it was asked of (`Library.edition`). */
  edition: number;
  readonly layout: Layout;
  readonly field: Field;
  readonly list: List;
  /** The definition whose uses the list shows, until somebody types. */
  uses: Goal | undefined;
  answer: Answer;
  rows: readonly ListRow[];
  chosen: number;
  /** The groups of which one sees all lines. */
  readonly wide: Set<string>;
  /** Whether a letter was the last thing that came. Then a slash is one, too. */
  isTyping: boolean;
  /** Whether somebody chose the row. Then it stays chosen when more is found. */
  isChosen: boolean;
  preview: PageView | undefined;
  /** Outgoing previews currently cross-fading out so `#drop()` can clean them up. */
  readonly fading: Set<PageView>;
  /** The row whose code is shown, or on its way. */
  previewed: string | undefined;
  /** The line that is drawn while one waits for the first answer. */
  sign: HTMLElement | undefined;
  /** Quiet chalk hint shown only when the search input is empty. */
  readonly hint: HTMLElement;
}

export class SearchBoard implements SearchPiece {
  readonly #library: Library;
  readonly #nameOf: (path: string) => string;
  readonly #boards: Boards;
  /** All folders of the world that one walks in now. */
  readonly #folders: () => readonly Folder[];
  #layer: Layer | undefined;
  #hand: Hand | undefined;
  #opened: Opened | undefined;
  /** What was typed last is still there when one comes back. */
  #word = "";
  /** The board as it was when a brush took its letters. */
  #taken: HTMLCanvasElement | undefined;
  #empty:
    | { readonly form: number; readonly picture: HTMLCanvasElement }
    | undefined;

  constructor(
    library: Library,
    nameOf: NameOf,
    boards: Boards,
    folders: () => readonly Folder[],
  ) {
    this.#folders = folders;
    this.#library = library;
    this.#nameOf = (path): string => nameOf(idAt(path));
    this.#boards = boards;
  }

  /** Without a place where one left it the old word stands there half wiped, and the first letter takes its place. */
  open({ word = this.#word, uses, left }: SearchView, hand: Hand): void {
    this.#hand = hand;
    this.#taken = undefined;
    this.#word = word;
    this.#drop();
    const opened = this.#hang(hand);
    opened.uses = uses;
    for (const group of left?.opened ?? []) opened.wide.add(group);
    this.#opened = opened;
    opened.field.focus();
    if (word.trim() !== "") {
      const isLeft = (row: ListRow): boolean => keyOf(row) === left?.chosen;
      this.#ask(opened, (rows) => rows.findIndex(isLeft));
    }
    if (left === undefined) this.#startAnew(opened);
    this.#syncHint(opened);
    // Touch taps fire synthetic click on the canvas right after pointerup; re-focus once it settles.
    setTimeout(() => {
      if (this.#opened === opened) opened.field.focus();
    }, 0);
  }
  close(): void {
    this.#drop();
    this.#layer?.remove();
    this.#layer = undefined;
  }

  /** After a commit the same is asked again. What one sees stays until the answer is there. Who uses a definition is asked by its line, which may be another one by now, so that list stays. */
  frame(): void {
    const opened = this.#opened;
    const { edition } = this.#library;
    if (opened === undefined || opened.edition === edition) return;
    opened.edition = edition;
    if (opened.uses !== undefined || this.#word.trim() === "") return;
    opened.previewed = undefined;
    const row = opened.isChosen ? opened.rows[opened.chosen] : undefined;
    this.#ask(opened, (rows) => (row ? againIn(rows, row) : -1));
  }

  get view(): SearchView | undefined {
    const opened = this.#opened;
    if (opened === undefined) return undefined;
    const { uses, wide, rows, chosen } = opened;
    const row = rows[chosen];
    return {
      word: this.#word,
      ...(uses !== undefined && { uses }),
      left: { chosen: row && keyOf(row), opened: [...wide] },
    };
  }
  /** Nothing as long as nothing is searched. */
  shot(): HTMLCanvasElement | undefined {
    const opened = this.#opened;
    if (this.#taken !== undefined || opened === undefined) return this.#taken;
    if (this.#word.trim() === "") return undefined;
    return this.#layer?.shot((g) => drawOn(g, opened));
  }
  back(): boolean {
    return false;
  }
  pointer(_: Gesture, { event }: Pointed): boolean {
    return this.#layer?.holds(event.target) ?? false;
  }
  empty(easel: Easel): HTMLCanvasElement {
    const { small: form } = easel.board;
    if (this.#empty?.form !== form) {
      this.#empty = { form, picture: emptySearch(this.#boards, form) };
    }
    return this.#empty.picture;
  }

  /** Every letter belongs to the field, so nobody else gets any key. */
  key(event: KeyboardEvent): boolean {
    const opened = this.#opened;
    if (opened === undefined) return false;
    if (this.#moveKey(event, opened) || this.#actionKey(event, opened)) {
      event.preventDefault();
    }
    return true;
  }
  #moveKey({ key, ctrlKey, metaKey }: KeyboardEvent, opened: Opened): boolean {
    const isControl = ctrlKey && !metaKey;
    const moves: Readonly<Record<string, number>> = {
      ArrowDown: 1,
      ArrowUp: -1,
      PageDown: PAGE,
      PageUp: -PAGE,
      ...(isControl && { n: 1, p: -1 }),
    };
    const by = moves[key];
    if (by === undefined) return false;
    opened.isChosen = true;
    opened.isTyping = false;
    for (let i = 0; i < Math.abs(by); i++) this.#step(opened, Math.sign(by));
    return true;
  }
  #actionKey(event: KeyboardEvent, opened: Opened): boolean {
    if (event.key === "Enter") {
      if (isCommand(event)) this.#goThere(opened);
      else this.#take(opened, opened.chosen);
      return true;
    }
    // As long as one types, a slash is a letter like any other.
    const isSlash =
      letterOf(event) === "/" && !opened.isTyping && this.#word.trim() !== "";
    if (!isFind(event) && !isSlash) return false;
    this.#startAnew(opened);
    return true;
  }

  #hang(hand: Hand): Opened {
    if (this.#layer?.fits !== true) {
      this.#layer?.remove();
      this.#layer = new Layer(this.#boards, hand.easel);
    }
    const layer = this.#layer;
    const { sheet, box } = layer.place;
    const layout = layOut(layer.place);
    const { sizes, list, code } = layout;
    const element = add(
      sheet,
      "section",
      "board-page board-search board-settle",
    );
    place(element, box);
    if (sizes.isNarrow && code !== undefined) {
      const divider = add(element, "div", "search-divider");
      place(divider, {
        left: 12,
        top: list.top + list.height + 1,
        width: Math.max(0, box.width - 24),
        height: 1,
      });
    }
    const hint = add(element, "div", "search-hint");
    hint.textContent = "Type a file, symbol, or place";
    place(hint, {
      left: sizes.isNarrow ? 20 : sizes.title.x,
      top: list.top + 8,
    });
    const field = new Field(element, {
      label: "Search",
      word: this.#word,
      at: {
        title: sizes.title,
        width: list.width - 90,
        height: list.top - 8,
        right: box.width - list.width + 10,
      },
      onWord: (word): void => this.#type(word),
    });
    addBehind(layer.place, {
      trail: hand.trail,
      nameOf: this.#nameOf,
      back: (steps) => hand.back(steps),
    });
    return {
      element,
      edition: this.#library.edition,
      layout,
      field,
      list: new List(element, {
        box: list,
        sizes,
        nameOf: this.#nameOf,
        onTake: (row) => this.#click(row),
      }),
      uses: undefined,
      answer: NO_ANSWER,
      rows: [],
      chosen: 0,
      wide: new Set(),
      isTyping: false,
      isChosen: false,
      preview: undefined,
      fading: new Set(),
      previewed: undefined,
      sign: undefined,
      hint,
    };
  }
  #drop(): void {
    const opened = this.#opened;
    this.#opened = undefined;
    this.#library.endSearch();
    if (opened !== undefined) {
      for (const view of opened.fading) view.close();
      opened.fading.clear();
    }
    opened?.preview?.close();
    opened?.sign?.remove();
    opened?.element.remove();
    this.#layer?.place.sheet.querySelector(".board-behind")?.remove();
  }

  // Asking

  #startAnew(opened: Opened): void {
    opened.isTyping = false;
    const isWiped = this.#word.trim() !== "" && opened.uses === undefined;
    opened.field.startAnew(isWiped);
  }
  #type(word: string): void {
    const opened = this.#opened;
    if (opened === undefined) return;
    this.#word = word;
    opened.uses = undefined;
    opened.isTyping = true;
    opened.isChosen = false;
    opened.wide.clear();
    this.#syncHint(opened);
    if (word.trim() === "") {
      this.#library.endSearch();
      this.#receive(opened, NO_ANSWER);
    } else this.#ask(opened);
  }
  #syncHint(opened: Opened): void {
    const isEmpty = this.#word.trim() === "" && opened.uses === undefined;
    opened.hint.hidden = !isEmpty;
  }
  /** Asks for the word, or for the users of what one came for. `wanted` finds the row one left, or gives -1. */
  #ask(
    opened: Opened,
    wanted: (rows: readonly ListRow[]) => number = (): number => -1,
  ): void {
    this.#wait(opened);
    let isFound = false;
    const hear = (answer: Answer): void => {
      if (this.#opened !== opened) return;
      this.#receive(opened, answer);
      const row = wanted(opened.rows);
      if (isFound || row < 0) return;
      isFound = true;
      opened.isChosen = true;
      this.#choose(opened, row);
    };
    const { uses } = opened;
    if (uses === undefined) this.#library.search(this.#word, hear);
    else void this.#askForUsers(opened, uses, hear);
  }
  async #askForUsers(
    opened: Opened,
    uses: Goal,
    hear: (answer: Answer) => void,
  ): Promise<void> {
    try {
      const first = await this.#library.uses(uses, FIRST);
      if (opened.uses !== uses) return;
      // Fall back to project-wide symbol search instead of trapping the user on an empty 0-result board.
      if (first.matches === 0 && this.#word.trim() !== "") {
        opened.uses = undefined;
        this.#library.search(this.#word, hear);
        return;
      }
      hear(first);
      if (!first.more) return;
      const all = await this.#library.uses(uses);
      if (opened.uses === uses) hear(all);
    } catch (error) {
      const { message } = error as Error;
      console.error(`gaia: who uses ${uses.path} is not known: ${message}`);
      opened.sign?.remove();
    }
  }
  /** The code may not have been read yet, and then the answer takes as long as that. */
  #wait(opened: Opened): void {
    if (opened.rows.length > 0) return;
    const { list, sizes } = opened.layout;
    const x = sizes.isNarrow ? 20 : sizes.title.x;
    opened.sign ??= waitingLine(
      opened.element,
      [x, list.top + 22],
      list.width * 0.6,
    );
  }

  /** Folders that are called so stand before all else. Who uses something is asked of files alone. */
  #withFolders(answer: Answer, { uses }: Opened): Answer {
    if (uses !== undefined) return answer;
    const folders = foldersCalled(this.#word, this.#folders());
    return {
      ...answer,
      groups: [...folders, ...answer.groups],
      matches: answer.matches + folders.length,
    };
  }
  #receive(opened: Opened, heard: Answer): void {
    const answer = this.#withFolders(heard, opened);
    opened.sign?.remove();
    opened.sign = undefined;
    const before = opened.rows;
    const chosen = before[opened.chosen];
    const rows = rowsOf(answer.groups, opened.wide);
    const again =
      opened.isChosen && chosen !== undefined ? againIn(rows, chosen) : -1;
    const next = again >= 0 ? again : Math.max(0, rows.findIndex(isChoosable));
    // The rest of an answer changes nothing of what one already sees.
    const { drawn } = opened.list;
    const isMore =
      answer.isWhole &&
      next === opened.chosen &&
      rows.length >= drawn &&
      before
        .slice(0, drawn)
        .every((r, i) => keyOf(rows[i] as ListRow) === keyOf(r));
    opened.answer = answer;
    opened.rows = rows;
    opened.chosen = next;
    if (isMore) opened.list.goOn(rows);
    else opened.list.show(rows, next);
    this.#tell(opened);
    this.#preview(opened);
    this.#shine(opened);
  }

  // Choosing

  #choose(opened: Opened, row: number, isKeyboard = false): void {
    if (row === opened.chosen || opened.rows[row] === undefined) return;
    opened.chosen = row;
    opened.list.choose(row, isKeyboard);
    this.#tell(opened);
    this.#preview(opened);
    this.#shine(opened);
  }
  #step(opened: Opened, by: number): void {
    let row = opened.chosen + by;
    while (row in opened.rows && !isChoosable(opened.rows[row] as ListRow)) {
      row += by;
    }
    this.#choose(opened, row, true);
  }
  #click(row: number): void {
    const opened = this.#opened;
    if (opened === undefined) return;
    opened.isChosen = true;
    this.#choose(opened, row);
    this.#take(opened, row);
  }
  /** Opens the code of a row, or shows the other lines of its file. */
  #take(opened: Opened, at: number): void {
    const row = opened.rows[at];
    if (row === undefined) return;
    if (row.is !== "more") {
      this.#open(row);
      return;
    }
    opened.wide.add(row.group);
    opened.isChosen = true;
    opened.rows = rowsOf(opened.answer.groups, opened.wide);
    opened.list.show(opened.rows, at);
    this.#tell(opened);
    this.#preview(opened);
  }
  /** A folder is shown where it lies, as a post where ways part does. */
  #open({ path, line, match }: Pick<ListRow, "path" | "line" | "match">): void {
    if (path.endsWith("/")) {
      const lights = [{ id: idAt(path), strength: 1 }];
      this.#hand?.show("map", { lights });
      return;
    }
    this.#hand?.show("code", {
      path,
      line,
      ...(match !== undefined && { match }),
    });
  }
  /** To the house of the chosen file: the letters go onto the slate, and the brush takes both away. */
  #goThere(opened: Opened): void {
    const row = opened.rows[opened.chosen];
    if (row === undefined) return;
    this.#taken = this.shot();
    this.#layer?.settle((g) => drawOn(g, opened));
    this.#hand?.go({ id: idAt(row.path) });
  }

  /** What has only the letters somewhere is no match, and nothing is only said once everything has been looked through. */
  #tell({ field, answer, rows, chosen }: Opened): void {
    const { matches, more, isWhole, groups } = answer;
    if (matches === 0) {
      field.tell(isWhole && groups.length === 0 ? 0 : undefined);
      return;
    }
    const nth = rows[chosen]?.nth ?? 0;
    field.tell(matches, { now: nth <= matches ? nth : 0, more });
  }
  #shine({ answer, rows, chosen }: Opened): void {
    this.#hand?.light(lightsOf(answer.groups, rows[chosen]?.path));
  }

  /** Shows the code around the chosen row. */
  #preview(opened: Opened): void {
    const row = opened.rows[opened.chosen];
    const box = opened.layout.code;
    const key = row && keyOf(row);
    if (key === opened.previewed) return;
    opened.previewed = key;
    if (row === undefined || box === undefined) {
      opened.preview?.close();
      opened.preview = undefined;
      return;
    }
    this.#library.page(row.path).then(
      (page) => {
        const isWanted = this.#opened === opened && opened.previewed === key;
        if (!isWanted || page === undefined) return;
        const old = opened.preview;
        const next = this.#pageAround(row, page, box, opened.layout.sizes);
        next.element.classList.add("board-preview-settle");
        opened.preview = next;
        if (old !== undefined) this.#fadePreviewOut(opened, old);
      },
      (error: Error) =>
        console.error(`gaia: ${row.path} could not be read: ${error.message}`),
    );
  }
  #fadePreviewOut(opened: Opened, old: PageView): void {
    old.element.style.pointerEvents = "none";
    const isCalm =
      typeof matchMedia === "function" &&
      matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (isCalm || typeof old.element.animate !== "function") {
      old.close();
      return;
    }
    opened.fading.add(old);
    const done = (): void => {
      if (!opened.fading.delete(old)) return;
      old.close();
    };
    const animation = old.element.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: 80,
      easing: "ease-out",
      fill: "forwards",
    });
    animation.addEventListener("finish", done);
    animation.addEventListener("cancel", done);
  }
  #pageAround(
    { line, match, path }: ListRow,
    page: PageView["page"],
    box: Box,
    { isNarrow }: Sizes,
  ): PageView {
    const { sheet } = (this.#layer as Layer).place;
    return new PageView(sheet, {
      page,
      name: this.#nameOf(path),
      box,
      isNarrow,
      hasTitle: !isNarrow,
      line,
      match,
      isGlance: true,
      follow: (goal) => this.#open(goal),
      who: (at, name) =>
        this.#hand?.show("search", usersOf({ path, line: at }, name)),
    });
  }
}

/** Draws the list and the code beside it, in the page's own coordinates. */
function drawOn(g: Context, { element, preview }: Opened): void {
  preview?.drawOn(g);
  drawBelow(g, element, {
    pane: ".list",
    rows: ".item",
    grounds: ".mark",
    round: 0,
  });
}
