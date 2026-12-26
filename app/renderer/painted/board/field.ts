// The place on a board where one writes what one looks for, and how many times it is
// there. The word comes letter by letter from the brush.

import { add, place } from "./sheet.ts";
import type { TitleLine } from "./page/sizes.ts";
import { INK, write } from "./words.ts";

/** How far letters stand from each other, in heights of an x: usually, before a dot, a dash or a slash, and at a space. */
const GAP = { usual: 0.25, tight: 0.21, space: 0.45 } as const;

/** Where a field lies on its board. */
export interface FieldPlace {
  /** The line one writes on. */
  readonly title: TitleLine;
  /** How far a pointer finds it, from the upper left corner. */
  readonly width: number;
  readonly height: number;
  /** Where the count ends, from the right edge. */
  readonly right: number;
}

interface Written {
  readonly sign: string;
  readonly width: number;
  /** Absent for a space. */
  readonly element?: HTMLElement;
}

/** Letters that stand one after the other. One that stands there already is left alone: painting the whole word again for every key would hold up the answer. */
class Word {
  readonly #parent: HTMLElement;
  #letters: Written[] = [];
  #at: TitleLine | undefined;

  constructor(parent: HTMLElement) {
    this.#parent = parent;
  }

  /** Writes a word and gives where the next letter would begin. */
  write(text: string, at: TitleLine): number {
    const signs = Array.from(text);
    const isMoved =
      this.#at?.size !== at.size || this.#at.x !== at.x || this.#at.y !== at.y;
    const changed = this.#letters.findIndex(({ sign }, i) => sign !== signs[i]);
    const same = changed < 0 ? this.#letters.length : changed;
    for (const { element } of this.#letters.splice(isMoved ? 0 : same)) {
      element?.remove();
    }
    this.#at = at;
    for (let i = this.#letters.length; i < signs.length; i++) {
      this.#letters.push(this.#letter(signs[i] as string, i, at));
    }
    let x = 0;
    this.#letters.forEach(({ sign, width, element }, i) => {
      if (element !== undefined) {
        element.style.transform = `translateX(${x}px)`;
      }
      const next = signs[i + 1];
      const isTight = next !== undefined && "./-".includes(next);
      const gap = isTight ? GAP.tight : GAP.usual;
      x += sign === " " ? GAP.space * at.size : width + gap * at.size;
    });
    return at.x + x;
  }

  #letter(sign: string, i: number, { size, x, y }: TitleLine): Written {
    if (sign === " ") return { sign, width: 0 };
    const writing = { size, x, y, color: INK, seed: 9 + i };
    return { sign, ...write(this.#parent, sign, writing) };
  }
}

export class Field {
  /** The real field lies unseen over the letters, so the page writes, selects and reads aloud as everywhere. */
  readonly #input: HTMLInputElement;
  readonly #count: HTMLElement;
  readonly #written: HTMLElement;
  readonly #word: Word;
  readonly #caret: HTMLElement;
  #place: FieldPlace;
  #frame: number | undefined;

  /** `onWord` is called with every key. */
  constructor(
    board: HTMLElement,
    {
      label,
      word,
      at,
      onWord,
    }: {
      readonly label: string;
      readonly word: string;
      readonly at: FieldPlace;
      readonly onWord: (word: string) => void;
    },
  ) {
    this.#input = add(board, "input");
    this.#input.autocomplete = "off";
    this.#input.spellcheck = false;
    this.#input.value = word;
    this.#input.setAttribute("aria-label", label);
    this.#count = add(board, "div", "count");
    this.#written = add(board, "div", "typed");
    this.#caret = add(this.#written, "div", "caret");
    this.#word = new Word(this.#written);
    this.#place = at;
    const { title, width, height, right } = at;
    place(this.#input, { left: 8, top: 4, width, height });
    place(this.#count, { right, top: title.y - 13 });
    this.#write();
    this.#input.addEventListener("input", () => {
      this.#written.classList.remove("old");
      onWord(this.#input.value);
      // In the same picture as the letter, but behind the answer, which is often there first.
      this.#frame ??= requestAnimationFrame(() => this.#write());
    });
  }

  /** Says which match one looks at, from 1, and how many there are. Without a number of them it says nothing. */
  tell(
    of?: number,
    { now = 0, more = false }: { now?: number; more?: boolean } = {},
  ): void {
    const which = now > 0 && of !== 0 ? `${now} / ` : "";
    this.#count.textContent =
      of === undefined ? "" : `${which}${of}${more ? "+" : ""}`;
  }
  /** Writes on another line, or larger or smaller. The next picture shows it. */
  move(at: FieldPlace): void {
    this.#place = at;
    this.#frame ??= requestAnimationFrame(() => this.#write());
  }
  focus(): void {
    this.#input.focus({ preventScroll: true });
  }
  /** The next letter takes the place of the word. Until then it may stand there half wiped. */
  startAnew(isWiped: boolean): void {
    this.focus();
    this.#input.select();
    this.#written.classList.toggle("old", isWiped);
  }
  end(): void {
    if (this.#frame !== undefined) cancelAnimationFrame(this.#frame);
    for (const it of [this.#input, this.#count, this.#written]) it.remove();
  }

  #write(): void {
    this.#frame = undefined;
    const { title } = this.#place;
    const { value } = this.#input;
    const end = this.#word.write(value.trimStart(), title);
    place(this.#caret, {
      left: end + (value.trim() === "" ? 0 : 2),
      top: title.y - title.size * 1.55,
      height: title.size * 1.8,
    });
  }
}
