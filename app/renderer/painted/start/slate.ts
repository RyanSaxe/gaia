// The slate of the start room from close by. Here one writes an address, and here the
// room says its sentences.

import "../board/board.css";
import "./start.css";
import { Field, type FieldPlace } from "../board/field.ts";
import { add, place } from "../board/sheet.ts";
import { INK, write } from "../board/words.ts";
import { widthOf } from "../easel/letterer.ts";
import { SLANT } from "./drawing.ts";
import { markUnder } from "./lettering.ts";
import type { Said } from "./said.ts";
import type { Box } from "./sights.ts";

export interface SlateAsks {
  readonly go: (address: string) => void;
  /** Takes a painting off the wall. */
  readonly takeDown: (root: string) => void;
  /** Back to the wall. */
  readonly back: () => void;
}

/** Shares of the slate's height: the line of the large words, the most and the least height of an x, and where the small words begin below that line. */
const LINE = { alone: 0.5, above: 0.36 } as const;
const SIZE = { most: 0.1, least: 0.022 } as const;
const BELOW = 0.17;
/** From that line down to the one that is drawn below an address. */
const RULE = 0.085;
const FONT = 0.054;
/** Shares of its width: the margin at the left, and what words may take. */
const LEFT = 0.085;
const WIDE = 0.83;
const SEED = 9;

/** Words as large as they fit on a slate, up to the most. */
function sizeFor(words: string, { width, height }: Box): number {
  const one = widthOf(words, 1, SEED);
  const fits = (width * WIDE) / Math.max(1, one + 0.5);
  return Math.min(height * SIZE.most, Math.max(height * SIZE.least, fits));
}

export class SlateSheet {
  readonly element = document.createElement("section");
  readonly #asks: SlateAsks;
  #field: Field | undefined;
  #box: Box = { x: 0, y: 0, width: 1, height: 1 };
  #said: Said | undefined;
  #address = "";

  constructor(asks: SlateAsks) {
    this.#asks = asks;
    this.element.className = "board-layer by-day start-slate";
    this.element.addEventListener("keydown", (event) => this.#key(event));
  }

  /** Lays it over the slate, which has moved or has another size. */
  lie(box: Box): void {
    this.#box = box;
    const { x, y, width, height } = box;
    place(this.element, { left: x, top: y, width, height });
    this.element.style.transform = `rotate(${-SLANT}rad)`;
    this.element.style.setProperty("--font", `${height * FONT}px`);
    if (this.#said !== undefined) this.say(this.#said);
  }

  say(said: Said): void {
    this.#field?.end();
    this.#field = undefined;
    this.#said = said;
    this.element.replaceChildren();
    const board = add(this.element, "div", "board-page");
    place(board, { left: 0, top: 0, ...this.#box });
    if (said.is === "address") this.#write(board, said);
    else this.#tell(board, said);
  }
  /** Puts the hand where one writes, or on the first answer. */
  focus(): void {
    if (this.#field) this.#field.focus();
    else this.element.querySelector("button")?.focus();
  }

  #write(board: HTMLElement, { address, why }: Said & { is: "address" }): void {
    this.#address ||= address;
    const isAlone = why === undefined;
    const field = new Field(board, {
      label: "The address of a repository on GitHub",
      word: this.#address,
      at: this.#lineFor(this.#address, isAlone),
      onWord: (word): void => {
        this.#address = word;
        field.move(this.#lineFor(word, isAlone));
      },
    });
    this.#field = field;
    const { width, height } = this.#box;
    const line = markUnder(width * WIDE, INK);
    line.classList.add("rule");
    const y = height * (isAlone ? LINE.alone : LINE.above);
    place(line, { left: width * LEFT, top: y + height * RULE });
    board.append(line);
    this.#small(board, why);
    this.#answers(board);
  }
  #lineFor(words: string, isAlone: boolean): FieldPlace {
    const { width, height } = this.#box;
    const y = height * (isAlone ? LINE.alone : LINE.above);
    return {
      title: { size: sizeFor(words, this.#box), x: width * LEFT, y },
      width: width - 16,
      height: height * 0.6,
      right: 0,
    };
  }

  #tell(
    board: HTMLElement,
    { about, why, root }: Said & { is: "sentence" },
  ): void {
    const { width, height } = this.#box;
    const size = sizeFor(about, this.#box);
    const at = { x: width * LEFT, y: height * LINE.above };
    const { element } = write(board, about, {
      ...at,
      size,
      color: INK,
      seed: SEED,
    });
    element.setAttribute("role", "img");
    element.setAttribute("aria-label", about);
    this.#small(board, why);
    this.#answers(board, root);
  }

  /** The small words below the large ones. */
  #small(board: HTMLElement, why: string | undefined): void {
    const { width, height } = this.#box;
    const own = add(board, "p", "why");
    own.setAttribute("role", "status");
    own.textContent = why ?? "";
    place(own, {
      left: width * LEFT,
      top: height * (LINE.above + BELOW),
      width: width * WIDE,
    });
  }
  #answers(board: HTMLElement, root?: string): void {
    const { width, height } = this.#box;
    const row = add(board, "div", "answers");
    place(row, { left: width * LEFT, top: height * 0.83 });
    if (root !== undefined) {
      const own = add(row, "button", "do");
      own.textContent = "Remove";
      own.addEventListener("click", () => this.#asks.takeDown(root));
    }
    const back = add(row, "button");
    back.textContent = root === undefined ? "Back to the wall" : "Cancel";
    back.addEventListener("click", this.#asks.back);
  }

  #key(event: KeyboardEvent): void {
    const { key, target } = event;
    if (key === "Escape") this.#asks.back();
    if (key === "Enter" && target instanceof HTMLInputElement) {
      const address = this.#address.trim();
      if (address !== "") this.#asks.go(address);
    }
    event.stopPropagation();
  }
}
