// What a pointer or a finger means on a page of code.

import { type Part, isJudged } from "../code/judged.ts";
import type { Goal } from "../code/links.ts";
import type { Rail } from "./rail.ts";
import type { Sizes } from "./sizes.ts";
import type { PageText } from "./text.ts";
import type { Travel } from "./travel.ts";

/** Milliseconds one rests on a line before something is said of it. Crossing many lines writes nothing. */
const REST = 160;
/** Pixels beside a name that a finger may miss it by, and that it may move before it pulls. */
const MISS = 12;
const SLACK = 6;

export interface PointingOrder {
  readonly pane: HTMLElement;
  readonly rail: Rail;
  readonly text: PageText;
  readonly travel: Travel;
  readonly sizes: Sizes;
  /** The part that something is said of. */
  readonly said: () => Part | undefined;
  readonly say: (part: Part) => void;
  readonly hush: () => void;
  readonly jump: (row: number) => void;
  readonly push: (pixels: number) => void;
  readonly follow: (goal: Goal, from: number) => void;
  readonly who: (line: number, name: string) => void;
}

/** What is held down: the line at the edge, or the page itself, by a finger. */
type Hold =
  | { readonly on: "rail" }
  | {
      readonly on: "page";
      readonly from: number;
      y: number;
      time: number;
      /** Pixels in a millisecond. */
      speed: number;
      isPulling: boolean;
    };

export class Pointing {
  readonly #root: HTMLElement;
  readonly #order: PointingOrder;
  /** The judged part that begins in each row. Of two in one row it is the inner one. */
  readonly #parts = new Map<number, Part>();
  readonly #ending = new AbortController();
  /** The first row of the line one points at. */
  #row: number | undefined;
  #soon: ReturnType<typeof setTimeout> | undefined;
  #hold: Hold | undefined;
  /** Whether the last press was a pull and means nothing else. */
  #wasPull = false;
  /** What was said when a finger came down, so that a second touch wipes it away. */
  #saidBefore: Part | undefined;
  #glide = 0;

  constructor(root: HTMLElement, order: PointingOrder) {
    this.#root = root;
    this.#order = order;
    const { text } = order;
    for (const part of text.page.parts.filter(isJudged)) {
      const row = text.rows.first(part.line - 1);
      const known = this.#parts.get(row);
      if (known === undefined || part.end <= known.end) {
        this.#parts.set(row, part);
      }
    }
    const { signal } = this.#ending;
    const on = <
      E extends
        | "click"
        | "pointerdown"
        | "pointermove"
        | "pointerup"
        | "pointercancel"
        | "pointerleave",
    >(
      type: E,
      hear: (event: HTMLElementEventMap[E]) => void,
    ): void => root.addEventListener(type, hear, { signal });
    on("pointermove", (event) => this.#move(event));
    on("pointerdown", (event) => this.#press(event));
    on("pointerup", (event) => this.#release(event));
    on("pointercancel", (event) => this.#release(event));
    on("pointerleave", () => this.#leave());
    on("click", (event) => this.#click(event));
    root.addEventListener("wheel", (event) => this.#turn(event), {
      signal,
      passive: false,
    });
  }

  /** Nothing is said any more of the line one points at. */
  forget(): void {
    clearTimeout(this.#soon);
  }
  end(): void {
    this.forget();
    this.#glide = 0;
    this.#ending.abort();
  }

  #rowAt(clientY: number): number | undefined {
    const { pane, travel, sizes, text } = this.#order;
    const { top, bottom } = pane.getBoundingClientRect();
    if (clientY < top || clientY >= bottom) return undefined;
    const row = Math.floor(travel.at + (clientY - top) / sizes.lead);
    return row < text.rows.count ? row : undefined;
  }
  /** The first row of the line at a height. */
  #lineAt(clientY: number): number | undefined {
    const { rows } = this.#order.text;
    const row = this.#rowAt(clientY);
    return row === undefined ? undefined : rows.first(rows.row(row).line);
  }
  #partAt(clientY: number): Part | undefined {
    const row = this.#lineAt(clientY);
    return row === undefined ? undefined : this.#parts.get(row);
  }

  #leave(): void {
    if (this.#row !== undefined) this.#order.hush();
    this.forget();
    this.#row = undefined;
  }
  #hover(event: PointerEvent): void {
    const isOnRail = event.target === this.#order.rail.element;
    const row = isOnRail ? undefined : this.#lineAt(event.clientY);
    if (row === this.#row) return;
    this.#order.hush();
    this.#row = row;
    const part = row === undefined ? undefined : this.#parts.get(row);
    if (part !== undefined) {
      this.#soon = setTimeout(() => this.#order.say(part), REST);
    }
  }

  #move(event: PointerEvent): void {
    const isMouse = event.pointerType === "mouse";
    if (isMouse && !this.#order.sizes.isNarrow && event.buttons === 0) {
      this.#hover(event);
    }
    const hold = this.#hold;
    if (hold?.on === "rail") this.#goAlong(event.clientY);
    else if (hold !== undefined && !isMouse) this.#pull(hold, event);
  }
  #goAlong(clientY: number): void {
    const { rail, text, jump } = this.#order;
    jump(rail.rowAt(clientY) - text.rows.seen / 2);
  }
  #pull(hold: Extract<Hold, { on: "page" }>, event: PointerEvent): void {
    if (!hold.isPulling) {
      if (Math.abs(event.clientY - hold.from) < SLACK) return;
      hold.isPulling = true;
      this.#wasPull = true;
      this.#root.setPointerCapture(event.pointerId);
    }
    const by = hold.y - event.clientY;
    const time = Math.max(1, event.timeStamp - hold.time);
    hold.speed = hold.speed * 0.6 + (by / time) * 0.4;
    hold.y = event.clientY;
    hold.time = event.timeStamp;
    this.#order.push(by);
  }

  #press(event: PointerEvent): void {
    this.#wasPull = false;
    this.#glide = 0;
    this.#saidBefore = this.#order.said();
    const { rail, text, jump } = this.#order;
    if (event.target !== rail.element) {
      const { clientY: y, timeStamp: time } = event;
      this.#hold = { on: "page", from: y, y, time, speed: 0, isPulling: false };
      return;
    }
    this.#hold = { on: "rail" };
    this.#root.setPointerCapture(event.pointerId);
    const weak = rail.weakAt(event.clientY);
    if (weak === undefined) this.#goAlong(event.clientY);
    else jump(text.rows.first(weak.line - 1) - 3);
  }
  #release(event: PointerEvent): void {
    const hold = this.#hold;
    this.#hold = undefined;
    if (hold?.on !== "page" || !hold.isPulling) return;
    const isFresh = event.timeStamp - hold.time < 60;
    if (!isFresh || Math.abs(hold.speed) < 0.15) return;
    this.#glide = hold.speed * 16;
    this.#slide();
  }
  /** Goes on as a page does that was pushed, and comes to rest. */
  #slide(): void {
    if (Math.abs(this.#glide) < 0.6) return;
    this.#order.push(this.#glide);
    this.#glide *= 0.95;
    requestAnimationFrame(() => this.#slide());
  }
  #turn(event: WheelEvent): void {
    event.preventDefault();
    const { lead } = this.#order.sizes;
    const page = lead * this.#order.text.rows.seen;
    const unit = [1, lead, page][event.deltaMode] ?? 1;
    this.#order.push(event.deltaY * unit);
  }

  #click(event: MouseEvent): void {
    this.forget();
    this.#row = undefined;
    if (this.#wasPull) return;
    const isFinger =
      event instanceof PointerEvent && event.pointerType === "touch";
    const word =
      (event.target as Element).closest(".lead, .own") ??
      (isFinger ? this.#nameNear(event) : undefined);
    const target = word && this.#order.text.targetOf(word);
    if (!target) {
      this.#touchLine(event, isFinger || this.#order.sizes.isNarrow);
      return;
    }
    this.#order.hush();
    if (target.is === "own") this.#order.who(target.line, target.name);
    else this.#order.follow(target.goal, target.line);
  }
  /** A finger can't rest on a line, so a touch says what a pointer is told, and the next one wipes it away. At the numbers it may miss by half a line. */
  #touchLine(event: MouseEvent, isFinger: boolean): void {
    const { rail, sizes, hush, say } = this.#order;
    const isOnRail = event.target === rail.element;
    const { left } = this.#root.getBoundingClientRect();
    const isAtNumber = event.clientX - left < sizes.code;
    const half = sizes.lead / 2;
    const heights = isAtNumber ? [0, half, -half] : [0];
    const part =
      isFinger && !isOnRail
        ? heights
            .map((off) => this.#partAt(event.clientY + off))
            .find((p) => p !== undefined)
        : undefined;
    if (part === undefined || part === this.#saidBefore) hush();
    else say(part);
  }
  /** A finger is wider than a line, so it also means a name right beside it. */
  #nameNear({ clientX: x, clientY: y }: MouseEvent): Element | undefined {
    let nearest: Element | undefined;
    let least = MISS;
    for (const name of this.#order.pane.querySelectorAll(".lead, .own")) {
      for (const box of name.getClientRects()) {
        const away = Math.hypot(
          Math.max(box.left - x, 0, x - box.right),
          Math.max(box.top - y, 0, y - box.bottom),
        );
        if (away >= least) continue;
        least = away;
        nearest = name;
      }
    }
    return nearest;
  }
}
