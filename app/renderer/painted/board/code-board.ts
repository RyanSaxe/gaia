// The page of code as it hangs on the easel: what is open, the way back on the page
// itself, and looking for a word in it.

import type {
  CodeView,
  Entry,
  Gesture,
  Hand,
  Jump,
  Left,
  Piece,
  Pointed,
  Top,
} from "../easel/piece.ts";
import { addBehind, titleOf } from "./behind.ts";
import { type NameOf, besideName, idAt } from "./called.ts";
import { waitingLine } from "./chalk.ts";
import type { Library } from "./code/library.ts";
import type { Goal } from "./code/links.ts";
import { movedTo } from "./code/moved.ts";
import { type Defined, type Page, emptyPage } from "./code/project.ts";
import { Field } from "./field.ts";
import { isFind, letterOf } from "./keys.ts";
import { type Boards, Layer } from "./layer.ts";
import { sizesOf } from "./page/sizes.ts";
import { type Box, type Count, PageView } from "./page/view.ts";
import { HungPortrait, portraitLayout } from "./portrait/hung.ts";
import type { Portraits } from "./portrait/studio.ts";
import { usersOf } from "./search-view.ts";
import { add, place } from "./sheet.ts";
import { INK, write } from "./words.ts";

const LEFT_BEHIND = "#cfcdb8";
/** Pixels from one step to the next in the list of the way one came. */
const STEP = 40;
/** Minimum board width (CSS px) to mount the left chalk index rail beside code. */
const MIN_RAIL_WIDTH = 620;
/** Minimum vertical room (CSS px) needed below the hung portrait to mount the rail index. */
const MIN_RAIL_HEIGHT = 72;

/** What to open for a thing of the world. Its file is asked of the thing itself, since a path may have a # in it, and so may a name. */
export function viewOf({
  id,
  file,
}: {
  readonly id: string;
  readonly file?: string;
}): CodeView {
  if (id.startsWith("def:") && file !== undefined) {
    return { path: file, thing: id };
  }
  const path = id.slice(id.indexOf(":") + 1);
  return { path: id.startsWith("dir:") ? `${path}/` : path };
}

/** The same view of a text that has changed: the lines go where their text has gone. */
function afterCommit(
  view: CodeView,
  before: readonly string[],
  after: readonly string[],
): CodeView {
  const moved = (line: number): number => movedTo(before, after, line);
  const topAt = (top: Top): Top => ({ ...top, line: moved(top.line) });
  const { line = 1, match, left } = view;
  const now = moved(line - 1) + 1;
  const isSame = before[line - 1] === after[now - 1];
  return {
    path: view.path,
    line: now,
    ...(isSame && match !== undefined && { match }),
    ...(left !== undefined && {
      left: {
        top: topAt(left.top),
        jumps: left.jumps.map((jump) => ({
          top: topAt(jump.top),
          line: moved(jump.line - 1) + 1,
        })),
      },
    }),
  };
}

interface MountedPortrait {
  readonly id: string;
  readonly hung: HungPortrait;
  readonly cancel: () => void;
}

/** An open page. */
interface Opened {
  readonly view: PageView;
  /** The specific world thing opened, if a definition rather than the whole file. */
  readonly thing: string | undefined;
  /** The live hung linen painting beside the code, if this item stands in the world. */
  readonly portrait: MountedPortrait | undefined;
  /** Quiet scrollable chalk index beneath the portrait on desktop widths. */
  readonly rail: HTMLElement | undefined;
  /** The code it was read from (`Library.edition`). */
  edition: number;
  line: number;
  match: readonly [from: number, to: number] | undefined;
  readonly jumps: Jump[];
  /** What is laid over the page: the field one looks for a word with, or the list of the way one came. */
  over:
    | { readonly is: "find"; readonly field: Field }
    | { readonly is: "trail"; readonly element: HTMLElement }
    | undefined;
}

interface Awaited {
  readonly sign: HTMLElement | undefined;
  readonly title: HTMLElement | undefined;
  portrait: MountedPortrait | undefined;
}

type PreparablePortraits = Portraits & {
  readonly prepare?: (id: string) => void;
};

export class CodeBoard implements Piece<"code"> {
  readonly #library: Library;
  readonly #nameOf: (path: string) => string;
  readonly #boards: Boards;
  readonly #portraits: Portraits | undefined;
  #layer: Layer | undefined;
  #opened: Opened | undefined;
  #hand: Hand | undefined;
  /** The page that is still awaited. A later one takes its place. */
  #awaited: Awaited | undefined;
  /** The board as it was when a brush took its letters. */
  #taken: HTMLCanvasElement | undefined;

  constructor(
    library: Library,
    nameOf: NameOf,
    boards: Boards,
    portraits?: Portraits,
  ) {
    this.#library = library;
    this.#nameOf = (path): string => nameOf(idAt(path));
    this.#boards = boards;
    this.#portraits = portraits;
  }

  /** Pre-fetches the page, symbol goal, and portrait item data before the easel reveals. */
  async prepare(wanted: CodeView): Promise<void> {
    const subjectId = this.#portraitId(wanted.path, wanted.thing);
    const portraits: PreparablePortraits | undefined = this.#portraits;
    if (subjectId !== undefined) portraits?.prepare?.(subjectId);
    const needPlace = wanted.thing !== undefined && wanted.line === undefined;
    await Promise.all([
      this.#library.page(wanted.path).catch(() => undefined),
      needPlace
        ? this.#library.placeOf(wanted.thing).catch(() => undefined)
        : undefined,
    ]);
  }

  open(wanted: CodeView, hand: Hand): void {
    this.#hand = hand;
    this.#taken = undefined;
    this.#endWaiting();
    const layer = this.#layOut(hand);
    const ready = this.#readyAtHand(wanted);
    if (ready !== undefined) {
      this.#show(ready.page, wanted, {
        line: ready.line,
        edition: this.#library.edition,
      });
      return;
    }
    const awaited = this.#startColdWait(wanted, layer);
    this.#awaited = awaited;
    const { edition } = this.#library;
    void this.#bring(wanted).then(({ page: brought, line }) => {
      if (this.#awaited !== awaited) return;
      const portrait = awaited.portrait;
      awaited.portrait = undefined;
      this.#endWaiting();
      this.#show(brought, wanted, { line, edition, portrait });
    });
  }

  #readyAtHand(wanted: CodeView): { page: Page; line: number } | undefined {
    const page = this.#library.pageAtHand(wanted.path);
    if (page === undefined) return undefined;
    if (wanted.line !== undefined) return { page, line: wanted.line };
    if (wanted.thing === undefined) return { page, line: 1 };
    const goal = this.#library.placeAtHand(wanted.thing);
    return goal === undefined ? undefined : { page, line: goal.line };
  }

  /** On a genuinely cold load (> 180 ms), immediately chalk the title, primed portrait card, and waiting line with 0 ms delay. */
  #startColdWait(wanted: CodeView, layer: Layer): Awaited {
    if (this.#opened !== undefined) {
      return { sign: undefined, title: undefined, portrait: undefined };
    }
    const { sheet, box, isNarrow } = layer.place;
    const subjectId = this.#portraitId(wanted.path, wanted.thing);
    const { codeBox, mountBox } = portraitLayout(box, subjectId !== undefined);
    const portrait =
      subjectId !== undefined && mountBox !== undefined
        ? this.#hangPortrait(sheet, subjectId, mountBox)
        : undefined;
    const { title: at } = sizesOf(codeBox, { isNarrow });
    const title = write(sheet, this.#nameOf(wanted.path), {
      size: at.size,
      x: codeBox.left + at.x,
      y: codeBox.top + at.y,
      color: INK,
      seed: 4,
    }).element;
    const [right, down] = isNarrow ? [20, 62] : [at.x, at.y + 34];
    const from = [codeBox.left + right, codeBox.top + down] as const;
    const sign = waitingLine(sheet, from, codeBox.width * 0.56, 0);
    return { sign, title, portrait };
  }

  close(): void {
    this.#endWaiting();
    this.#drop();
    this.#layer?.remove();
    this.#layer = undefined;
  }

  get view(): CodeView | undefined {
    const opened = this.#opened;
    if (opened === undefined) return undefined;
    const { view, thing, line, match } = opened;
    return {
      path: view.page.path,
      ...(thing !== undefined && { thing }),
      line,
      ...(match !== undefined && { match }),
      left: this.#left(opened),
    };
  }

  /** After a commit the page is written anew, where one is in it. Whoever looks for a word or for the way they came is left alone until they are done. */
  frame(): void {
    const opened = this.#opened;
    const { edition } = this.#library;
    if (opened === undefined || opened.edition === edition) return;
    if (opened.over !== undefined || this.#awaited !== undefined) return;
    opened.edition = edition;
    void this.#renew(opened);
  }
  async #renew(opened: Opened): Promise<void> {
    const { page } = opened.view;
    const { edition } = this.#library;
    const next = await this.#library.page(page.path).catch(() => undefined);
    // What is gone from the project stays on the board until somebody leaves it.
    if (this.#opened !== opened || next === undefined) return;
    if (opened.over !== undefined) {
      opened.edition = edition - 1;
      return;
    }
    const view = afterCommit(this.view as CodeView, page.lines, next.lines);
    this.#show(next, view, { line: view.line ?? 1, edition });
  }

  shot(): HTMLCanvasElement | undefined {
    const opened = this.#opened;
    if (this.#taken !== undefined || opened === undefined) return this.#taken;
    return this.#layer?.shot((g) => {
      opened.view.drawOn(g);
      opened.portrait?.hung.drawOn(g);
    });
  }

  back(): boolean {
    const opened = this.#opened;
    if (opened === undefined) return false;
    if (opened.over !== undefined) {
      this.#endOver();
      return true;
    }
    const jump = opened.jumps.pop();
    if (jump === undefined) return false;
    opened.line = jump.line;
    opened.view.goBack(jump);
    this.#highlightRail(opened);
    return true;
  }

  pointer(_: Gesture, { event }: Pointed): boolean {
    return this.#layer?.holds(event.target) ?? false;
  }

  key(event: KeyboardEvent): boolean {
    const opened = this.#opened;
    if (opened === undefined) return false;
    if (isFind(event)) {
      event.preventDefault();
      this.#look(opened);
      return true;
    }
    if (opened.over?.is === "find") {
      const isUsed = this.#lookOn(event, opened, opened.over.field);
      if (isUsed) event.preventDefault();
      // All other letters belong to the field.
      return true;
    }
    const isUsed =
      this.#letterKey(letterOf(event), opened) || opened.view.key(event);
    if (isUsed) event.preventDefault();
    return isUsed;
  }

  #left({ view, jumps }: Opened): Left {
    return { top: view.top, jumps: [...jumps] };
  }

  #layOut(hand: Hand): Layer {
    if (this.#layer?.fits !== true) {
      this.#drop();
      this.#layer?.remove();
      this.#layer = new Layer(this.#boards, hand.easel);
    }
    return this.#layer;
  }
  #endWaiting(): void {
    this.#awaited?.sign?.remove();
    this.#awaited?.title?.remove();
    this.#awaited?.portrait?.cancel();
    this.#awaited?.portrait?.hung.remove();
    this.#awaited = undefined;
  }

  /** What can't be read still has its name on the board. */
  async #bring({
    path,
    thing,
    line,
  }: CodeView): Promise<{ page: Page; line: number }> {
    try {
      const [page, goal] = await Promise.all([
        this.#library.page(path),
        thing === undefined || line !== undefined
          ? undefined
          : this.#library.placeOf(thing),
      ]);
      return {
        page: page ?? emptyPage(path),
        line: line ?? goal?.line ?? 1,
      };
    } catch (error) {
      const { message } = error as Error;
      console.error(`gaia: ${path} could not be opened: ${message}`);
      return { page: emptyPage(path), line: 1 };
    }
  }

  #portraitId(path: string, thing: string | undefined): string | undefined {
    const portraits = this.#portraits;
    if (portraits === undefined) return undefined;
    if (thing !== undefined && portraits.has(thing)) return thing;
    const fileId = idAt(path);
    return portraits.has(fileId) ? fileId : undefined;
  }

  #show(
    page: Page,
    wanted: CodeView,
    {
      line,
      edition,
      portrait: carried,
    }: {
      readonly line: number;
      readonly edition: number;
      readonly portrait?: MountedPortrait | undefined;
    },
  ): void {
    const [layer, hand] = [this.#layer, this.#hand];
    if (layer === undefined || hand === undefined) return;
    const { sheet, box, isNarrow } = layer.place;
    const subjectId = this.#portraitId(page.path, wanted.thing);
    const hasRail = canMountRail(box.width, page);
    const { codeBox, mountBox } = portraitLayout(
      box,
      subjectId !== undefined || hasRail,
    );
    const view = this.#createPageView(sheet, {
      page,
      wanted,
      codeBox,
      isNarrow,
      line,
      hasPlace: subjectId !== undefined,
      shouldSettle: this.#opened !== undefined || carried !== undefined,
    });
    this.#drop();
    const portrait = this.#resolvePortrait(sheet, subjectId, mountBox, carried);
    const rail = hasRail
      ? this.#mountRail(sheet, page, {
          box,
          codeBox,
          mountBox: portrait ? mountBox : undefined,
          line,
        })
      : undefined;
    this.#opened = {
      view,
      thing: wanted.thing,
      portrait,
      rail,
      edition,
      line,
      match: wanted.match,
      jumps: [...(wanted.left?.jumps ?? [])],
      over: undefined,
    };
    hand.light([{ id: subjectId ?? idAt(page.path), strength: 1 }]);
    addBehind(layer.place, {
      trail: hand.trail,
      nameOf: this.#nameOf,
      back: (steps) => hand.back(steps),
      list: () => this.#listTrail(),
    });
  }

  #createPageView(
    sheet: HTMLElement,
    {
      page,
      wanted: { match, left },
      codeBox,
      isNarrow,
      line,
      hasPlace,
      shouldSettle,
    }: {
      readonly page: Page;
      readonly wanted: CodeView;
      readonly codeBox: Box;
      readonly isNarrow: boolean;
      readonly line: number;
      readonly hasPlace: boolean;
      readonly shouldSettle: boolean;
    },
  ): PageView {
    const view = new PageView(sheet, {
      page,
      name: this.#nameOf(page.path),
      box: codeBox,
      isNarrow,
      hasTitle: true,
      line,
      match,
      ...(left !== undefined && { top: left.top }),
      follow: (goal, from): void => this.#follow(goal, from),
      who: (at, name): void => this.#askWho(at, name),
      ...(hasPlace && {
        go: (): void => {
          if (this.#opened !== undefined) this.#goThere(this.#opened);
        },
      }),
    });
    if (shouldSettle) view.element.classList.add("board-settle");
    return view;
  }

  #resolvePortrait(
    sheet: HTMLElement,
    subjectId: string | undefined,
    mountBox: Box | undefined,
    carried: MountedPortrait | undefined,
  ): MountedPortrait | undefined {
    if (subjectId === undefined || mountBox === undefined) {
      carried?.cancel();
      carried?.hung.remove();
      return undefined;
    }
    if (carried?.id === subjectId) return carried;
    carried?.cancel();
    carried?.hung.remove();
    return this.#hangPortrait(sheet, subjectId, mountBox);
  }

  #hangPortrait(sheet: HTMLElement, id: string, box: Box): MountedPortrait {
    const hung = new HungPortrait(sheet, {
      id,
      box,
      onGo: (): void => {
        if (this.#opened !== undefined) this.#goThere(this.#opened);
      },
    });
    const cancel =
      this.#portraits?.paint(id, (bitmap, isDone) => {
        hung.show(bitmap, isDone);
      }) ?? ((): void => {});
    return { id, hung, cancel };
  }

  /** Quiet scrollable chalk index mounted beneath the hung portrait on desktop widths. */
  #mountRail(
    sheet: HTMLElement,
    page: Page,
    {
      box,
      codeBox,
      mountBox,
      line,
    }: {
      readonly box: Box;
      readonly codeBox: Box;
      readonly mountBox: Box | undefined;
      readonly line: number;
    },
  ): HTMLElement | undefined {
    const railWidth = codeBox.left - box.left;
    const top =
      mountBox === undefined
        ? box.top + 18
        : mountBox.top + mountBox.height + 6;
    const height = box.top + box.height - top - 10;
    if (railWidth < 120 || height < MIN_RAIL_HEIGHT) return undefined;
    const rail = add(
      sheet,
      "nav",
      mountBox === undefined
        ? "board-rail-index"
        : "board-rail-index under-portrait",
    );
    rail.setAttribute("aria-label", "File navigation");
    place(rail, { left: box.left + 10, top, width: railWidth - 18, height });
    this.#fillRailDefinitions(rail, page, line);
    this.#fillRailSiblings(rail, page);
    return rail;
  }

  #fillRailDefinitions(rail: HTMLElement, page: Page, line: number): void {
    if (page.definitions.length === 0) return;
    add(rail, "div", "rail-heading").append("In this file");
    const active = activeDefinition(page.definitions, line);
    for (const def of page.definitions) {
      const item = add(rail, "div", "rail-item rail-def");
      item.dataset["line"] = `${def.line}`;
      item.textContent = def.name;
      item.classList.toggle("active", active === def);
      item.addEventListener("click", (event) => {
        event.stopPropagation();
        const from = this.#opened?.line ?? 1;
        this.#follow({ path: page.path, line: def.line }, from);
      });
    }
  }

  #fillRailSiblings(rail: HTMLElement, page: Page): void {
    if (page.siblings.length === 0) return;
    add(rail, "div", "rail-heading").append("Nearby");
    for (const sibling of page.siblings) {
      const item = add(rail, "div", "rail-item rail-sibling");
      item.textContent = sibling.name;
      const isCurrent = sibling.path === page.path;
      item.classList.toggle("current", isCurrent);
      if (isCurrent) continue;
      item.addEventListener("click", (event) => {
        event.stopPropagation();
        this.#hand?.show("code", { path: sibling.path, line: 1 });
      });
    }
  }

  #highlightRail(opened: Opened): void {
    if (opened.rail === undefined) return;
    const active = activeDefinition(opened.view.page.definitions, opened.line);
    for (const item of opened.rail.querySelectorAll<HTMLElement>(".rail-def")) {
      item.classList.toggle(
        "active",
        Number(item.dataset["line"]) === active?.line,
      );
    }
  }

  /** Takes the page away that is open. */
  #drop(): void {
    this.#endOver();
    this.#opened?.portrait?.cancel();
    this.#opened?.portrait?.hung.remove();
    this.#opened?.rail?.remove();
    this.#opened?.view.close();
    this.#opened = undefined;
    this.#layer?.place.sheet.querySelector(".board-behind")?.remove();
  }

  /** A name inside this file is a jump on the same page, which one step back undoes. Any other opens its own page. */
  #follow({ path, line }: Goal, from: number): void {
    const opened = this.#opened;
    if (opened === undefined) return;
    if (path !== opened.view.page.path) {
      opened.line = from;
      this.#hand?.show("code", { path, line });
      return;
    }
    opened.jumps.push({ top: opened.view.top, line: from });
    opened.line = line;
    opened.match = undefined;
    opened.view.goTo(line);
    this.#highlightRail(opened);
  }
  /** Who uses what is defined here is shown by the search. One step back leads here again. */
  #askWho(line: number, name: string): void {
    const opened = this.#opened;
    if (opened === undefined) return;
    opened.line = line;
    const { path } = opened.view.page;
    this.#hand?.show("search", usersOf({ path, line }, name));
  }

  #letterKey(key: string, opened: Opened): boolean {
    if (key === "g") {
      this.#goThere(opened);
      return true;
    }
    if (key !== "j" && key !== "k") return false;
    const line = opened.view.goToWeak(key === "j" ? 1 : -1);
    if (line !== undefined) {
      opened.line = line;
      opened.match = undefined;
    }
    return true;
  }
  /** To the house or tree of this code: the letters and hung study go onto the slate, and the brush takes both away. */
  #goThere(opened: Opened): void {
    const { view, thing, portrait } = opened;
    this.#taken = this.shot();
    this.#layer?.settle((g) => {
      view.drawOn(g);
      portrait?.hung.drawOn(g);
    });
    this.#hand?.go({ id: thing ?? idAt(view.page.path) });
  }

  /** Looks for a word in this file. It stands where the title was. */
  #look(opened: Opened): void {
    if (opened.over?.is === "find") {
      opened.over.field.startAnew(false);
      return;
    }
    this.#endOver();
    const { view } = opened;
    const { title, top, rail } = view.sizes;
    view.showTitle(false);
    const width = view.element.clientWidth * 0.6;
    const field = new Field(view.element, {
      label: "Find in this file",
      word: "",
      at: { title, width, height: top - 12, right: rail + 12 },
      onWord: (word): void => {
        const { of, now } = view.find(word);
        field.tell(word === "" ? undefined : of, { now });
      },
    });
    field.focus();
    opened.over = { is: "find", field };
  }
  #lookOn(event: KeyboardEvent, { view }: Opened, field: Field): boolean {
    const { key, shiftKey } = event;
    if (key === "Enter") {
      const { of, now }: Count = view.findNext(shiftKey ? -1 : 1);
      field.tell(of, { now });
      return true;
    }
    return (key === "ArrowDown" || key === "ArrowUp") && view.key(event);
  }

  /** The way one came, the last step first. The letters go for as long, and the board they stood on stays. */
  #listTrail(): void {
    const [opened, layer, hand] = [this.#opened, this.#layer, this.#hand];
    if (opened === undefined || layer === undefined || hand === undefined) {
      return;
    }
    this.#endOver();
    const { sheet, box, isNarrow } = layer.place;
    opened.view.element.style.visibility = "hidden";
    if (opened.portrait !== undefined) {
      opened.portrait.hung.element.style.visibility = "hidden";
    }
    if (opened.rail !== undefined) opened.rail.style.visibility = "hidden";
    const element = add(sheet, "section", "board-page board-trail");
    place(element, box);
    const all = add(element, "div", "all");
    const { path } = opened.view.page;
    const here: Entry = { is: "code", view: { path, line: opened.line } };
    [...hand.trail, here].toReversed().forEach((entry, i) => {
      const step = this.#writeStep(all, entry, i, isNarrow);
      step.addEventListener("click", () => {
        if (i === 0) this.#endOver();
        else hand.back(i);
      });
    });
    opened.over = { is: "trail", element };
  }
  #writeStep(
    all: HTMLElement,
    entry: Entry,
    i: number,
    isNarrow: boolean,
  ): HTMLElement {
    const step = add(all, "div", "step");
    place(step, { top: 18 + i * STEP, height: STEP });
    const written = titleOf(entry, this.#nameOf);
    const name = written === "" ? unnamed(entry) : written;
    const x = isNarrow ? 12 : 34;
    const { width } = write(step, name, {
      size: isNarrow ? 11 : 13,
      x,
      y: STEP * 0.66,
      color: i === 0 ? INK : LEFT_BEHIND,
      seed: 5 + i,
    });
    if (entry.is !== "code") return step;
    const { path, line = 1 } = entry.view;
    const beside = add(step, "span", "aside");
    const at = line > 1 ? `  ${line}` : "";
    beside.append(`${besideName(path, name)}${at}`);
    beside.style.fontSize = isNarrow ? "10px" : "12px";
    place(beside, { left: x + width + 14, bottom: STEP * 0.34 - 2 });
    return step;
  }

  /** Takes away what is laid over the page. */
  #endOver(): void {
    const opened = this.#opened;
    if (opened?.over === undefined) return;
    if (opened.over.is === "trail") {
      opened.over.element.remove();
      opened.view.element.style.visibility = "";
      if (opened.portrait !== undefined) {
        opened.portrait.hung.element.style.visibility = "";
      }
      if (opened.rail !== undefined) opened.rail.style.visibility = "";
    } else {
      opened.over.field.end();
      opened.view.endFind();
      opened.view.showTitle(true);
    }
    opened.over = undefined;
  }
}

/** Whether the left chalk index rail fits and has entries to show. */
function canMountRail(width: number, page: Page): boolean {
  return (
    width >= MIN_RAIL_WIDTH &&
    (page.definitions.length > 0 || page.siblings.length > 0)
  );
}

/** The innermost definition enclosing `line`, if any. */
function activeDefinition(
  definitions: readonly Defined[],
  line: number,
): Defined | undefined {
  return definitions
    .filter((d) => d.line <= line && d.end >= line)
    .toSorted((a, b) => a.end - a.line - (b.end - b.line))[0];
}

/** What stands in the list for a search without a word, and for the map. */
const unnamed = ({ is }: Entry): string => (is === "search" ? "/" : is);
