// The whole file as one thin line of chalk at the edge of the board: a dab for
// every definition or match, a mark for every weak part, and a stronger stroke for
// what one sees.

import { AMBER, stroke } from "../chalk.ts";
import type { Part } from "../code/judged.ts";
import { type Context, contextOf, density, place, sheetOf } from "../sheet.ts";
import { INK } from "../words.ts";
import type { Sizes } from "./sizes.ts";
import type { PageText } from "./text.ts";

const COLORS = { line: "#7fa09c", defined: "#e4d3ad", found: "#f3cf7a" };
/** Dabs closer than this become one. */
const CLOSE = 3.4;
/** The least pixels of a mark that a pointer can meet, and of the stroke for what one sees. */
const LEAST = 14;

type Stretch = readonly [from: number, to: number];

export class Rail {
  readonly element: HTMLCanvasElement;
  readonly #g: Context;
  readonly #text: PageText;
  readonly #isNarrow: boolean;
  readonly #width: number;
  readonly #height: number;
  /** The dabs for what the file defines, and the marks for its weak parts. */
  readonly #defined: readonly Stretch[];
  readonly #weak: HTMLCanvasElement | undefined;

  constructor(text: PageText, sizes: Sizes, boardHeight: number) {
    this.#text = text;
    this.#isNarrow = sizes.isNarrow;
    this.#width = sizes.rail;
    this.#height = boardHeight - sizes.top - 12;
    this.element = document.createElement("canvas");
    this.element.className = "rail";
    const dense = density();
    this.element.width = this.#width * dense;
    this.element.height = this.#height * dense;
    place(this.element, {
      right: sizes.rail * 0.32,
      top: sizes.top - 2,
      width: this.#width,
      height: this.#height,
    });
    this.element.style.display = text.rows.fits ? "none" : "";
    this.#g = contextOf(this.element);
    const { definitions, lines } = text.page;
    const outermost = definitions.filter(
      ({ line }) => line <= lines.length && !/^\s/.test(lines[line - 1] ?? ""),
    );
    this.#defined = this.#dabsAt(
      outermost.map(({ line }) => text.rows.first(line - 1)),
    );
    this.#weak = this.#markWeak();
  }

  /** The row that belongs to a height on the page. */
  rowAt(clientY: number): number {
    return ((this.#from(clientY) - 4) / (this.#height - 8)) * this.#count;
  }
  /** The weak part whose mark is met there. */
  weakAt(clientY: number): Part | undefined {
    const y = this.#from(clientY);
    return this.#text.page.weak.find((part) => {
      const [from, to] = this.#stretchOf(part);
      return y >= from - 4 && y <= to + 4;
    });
  }

  /** `top` is the row at the top of the board, and `found` the rows of the matches, if somebody looks for a word. */
  draw(top: number, found: readonly number[] | undefined): void {
    const { rows } = this.#text;
    if (rows.fits) return;
    const g = this.#g;
    const dense = density();
    g.setTransform(dense, 0, 0, dense, 0, 0);
    g.clearRect(0, 0, this.#width, this.#height);
    this.#drawLine();
    const { defined } = COLORS;
    for (const dab of this.#defined) {
      this.#dab(dab, defined, found === undefined ? 0.4 : 0.22);
    }
    for (const dab of this.#dabsAt(found ?? [])) {
      this.#dab(dab, COLORS.found, 0.95);
    }
    g.globalAlpha = 1;
    if (this.#weak !== undefined) {
      g.drawImage(this.#weak, 0, 0, this.#width, this.#height);
    }
    this.#drawSeen(this.#y(top), this.#y(top + rows.seen));
    g.globalAlpha = 1;
  }

  get #count(): number {
    return this.#text.rows.count;
  }
  #from(clientY: number): number {
    return clientY - this.element.getBoundingClientRect().top;
  }
  /** Where the line runs at a height. No hand draws it quite straight. */
  #x(y: number): number {
    return (
      this.#width * 0.52 + Math.sin(y / 58) * 0.7 + Math.sin(y / 23 + 1) * 0.35
    );
  }
  #y(row: number): number {
    return 4 + ((this.#height - 8) * row) / Math.max(1, this.#count);
  }
  #stretchOf({ line, end }: Part): Stretch {
    const from = this.#y(this.#text.rows.first(line - 1));
    const to = this.#y(this.#text.rows.first(end));
    const more = Math.max(0, LEAST - (to - from)) / 2;
    return [from - more, to + more];
  }
  /** Dabs for some rows, from the top. Those that would touch become one. */
  #dabsAt(rows: readonly number[]): Stretch[] {
    const dabs: [number, number][] = [];
    for (const row of rows) {
      const y = this.#y(row + 0.5);
      const last = dabs.at(-1);
      if (last !== undefined && y - last[1] < CLOSE) last[1] = y;
      else dabs.push([y, y]);
    }
    return dabs;
  }

  #markWeak(): HTMLCanvasElement | undefined {
    const { weak } = this.#text.page;
    if (weak.length === 0) return undefined;
    const { canvas, g } = sheetOf(this.#width, this.#height, density());
    for (const part of weak) {
      const [from, to] = this.#stretchOf(part);
      const n = Math.max(6, Math.round((to - from) / 1.5));
      const isShort = to - from < LEAST;
      const points = Array.from({ length: n + 1 }, (_, i) => {
        const y = from + ((to - from) * i) / n;
        // A short one leans a little, or it would look like a letter.
        const lean = isShort ? 1.1 - (2.2 * i) / n : 0;
        return [this.#x(y) + lean, y] as const;
      });
      for (const layer of [0, 1]) {
        stroke(g, points, {
          wide: this.#isNarrow ? 4.6 : 5.6,
          color: AMBER,
          seed: part.line + layer,
          press: 0.85,
          blunt: 0.16,
        });
      }
    }
    return canvas;
  }

  #drawLine(): void {
    const g = this.#g;
    g.globalAlpha = 0.42;
    g.strokeStyle = COLORS.line;
    g.lineWidth = 1;
    g.beginPath();
    for (let y = 2; y < this.#height - 2; y += 4) g.lineTo(this.#x(y), y);
    g.stroke();
  }
  #dab([from, to]: Stretch, color: string, alpha: number): void {
    const g = this.#g;
    const middle = (from + to) / 2;
    g.globalAlpha = alpha;
    g.fillStyle = color;
    g.beginPath();
    g.ellipse(
      this.#x(middle),
      middle,
      1.5,
      1.35 + (to - from) / 2,
      0.1,
      0,
      2 * Math.PI,
    );
    g.fill();
  }
  #drawSeen(from: number, to: number): void {
    const g = this.#g;
    const long = Math.max(LEAST, to - from);
    const top = Math.min(from, this.#height - 4 - long);
    /** The stroke is thinner where the hand sets down and lifts. */
    const side = (t: number, wide: number): void => {
      const y = top + long * t;
      const thin = Math.min(1, Math.min(t, 1 - t) * 12 + 0.3);
      g.lineTo(this.#x(y) + wide * thin, y);
    };
    g.globalAlpha = 0.8;
    g.fillStyle = INK;
    g.beginPath();
    for (let i = 0; i <= 24; i++) {
      side(i / 24, -(1.3 + 0.25 * Math.sin((i / 24) * 5)));
    }
    for (let i = 24; i >= 0; i--) side(i / 24, 1.3);
    g.fill();
  }
}
