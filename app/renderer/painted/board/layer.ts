// The board as it hangs on the easel: a dark slate that the easel shows, and over it
// a sheet of the page with the letters. The page of code and the search share it.

import "./board.css";
import type { Easel } from "../easel/piece.ts";
import { drawGlass } from "./glass.ts";
import { type Box, bringHairs } from "./page/view.ts";
import { type Context, add, contextOf } from "./sheet.ts";
import { type PaintSlate, bringSlate } from "./slate.ts";

/** A board narrower than this holds one thing below the other. */
const NARROW = 600;
/** Pixels across the small board that leans in the grass, more than it ever has on a screen. */
const SMALL = 800;
/** The letters of the board, and the letterer's own for comments. */
const FACES = ["Gaia Chalk", "Gaia Chalk Hand"];

/** Brings the letters. Nobody should see others first. */
async function bringLetters(): Promise<void> {
  const faces = await Promise.all(
    FACES.map((name) => document.fonts.load(`16px "${name}"`)),
  );
  if (faces.some((found) => found.length === 0)) {
    throw new Error("The letters of the board are missing.");
  }
}

/** What every board is made of. */
export interface Boards {
  readonly slate: PaintSlate;
}
/** Brings what a board needs, before the first one opens. */
export async function bringBoards(): Promise<Boards> {
  const [slate] = await Promise.all([bringSlate(), bringLetters()]);
  bringHairs();
  return { slate };
}

/** The free space on a board. */
export interface Place {
  readonly sheet: HTMLElement;
  readonly box: Box;
  readonly isNarrow: boolean;
  /** How wide the frame of the easel is. */
  readonly frame: number;
}

/** The letters take chalk light and hung wood/linen takes the real hour light of the easel. */
function addLight(sheet: HTMLElement): void {
  sheet.insertAdjacentHTML(
    "afterbegin",
    `<svg class="board-light"><filter id="board-light" x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB"><feFlood class="chalk"/><feComposite in="SourceGraphic" operator="arithmetic" k1="1"/></filter><filter id="board-hour" x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB"><feFlood class="hour"/><feComposite in="SourceGraphic" operator="arithmetic" k1="1"/></filter></svg>`,
  );
}

function boxOf(easel: Easel): Box {
  const { left, right, top, bottom } = easel.opening();
  const x = Math.round(left * innerWidth);
  const y = Math.round(top * innerHeight);
  return {
    left: x,
    top: y,
    width: Math.round(right * innerWidth) - x,
    height: Math.round(bottom * innerHeight) - y,
  };
}

/** Draws what is on the sheet, in the page's own coordinates. */
type DrawOn = (g: Context) => void;

export class Layer {
  readonly #boards: Boards;
  readonly #easel: Easel;
  readonly place: Place;
  /** The size of the slate that hangs, or null once it was taken away. */
  #hangs: string | null;

  /** Hangs an empty board and lays a sheet over it. */
  constructor(boards: Boards, easel: Easel) {
    this.#boards = boards;
    this.#easel = easel;
    const { form, frame } = easel.board;
    const { width, height } = easel.size(form);
    easel.hang(boards.slate(width, height));
    this.#hangs = `${width} ${height}`;
    const sheet = add(document.body, "div", "board-layer");
    addLight(sheet);
    const { left, right } = easel.opening();
    this.place = {
      sheet,
      box: boxOf(easel),
      isNarrow: (right - left) * innerWidth < NARROW,
      frame: Math.round(frame),
    };
  }

  /** Whether it still hangs and has the size of the window. */
  get fits(): boolean {
    const { width, height } = this.#easel.size(this.#easel.board.form);
    return this.#hangs === `${width} ${height}`;
  }
  holds(target: EventTarget | null): boolean {
    return target instanceof Node && this.place.sheet.contains(target);
  }
  /** The board as it leans in the grass while the map hangs on the easel. */
  shot(draw: DrawOn): HTMLCanvasElement {
    const { small } = this.#easel.board;
    return this.#painted(SMALL, Math.round(SMALL / small), draw);
  }
  /** Paints the letters onto the slate, so that a brush can take both away together. */
  settle(draw: DrawOn): void {
    const { width, height } = this.#easel.size(this.#easel.board.form);
    this.#easel.hang(this.#painted(width, height, draw));
    this.#hangs = null;
    this.place.sheet.style.display = "none";
  }
  remove(): void {
    this.place.sheet.remove();
  }

  #painted(width: number, height: number, draw: DrawOn): HTMLCanvasElement {
    const { sheet } = this.place;
    const { left, right, top } = this.#easel.opening();
    const canvas = this.#boards.slate(width, height);
    const g = contextOf(canvas);
    const scale = width / ((right - left) * innerWidth);
    g.scale(scale, scale);
    g.translate(-left * innerWidth, -top * innerHeight);
    // A picture that hangs on the easel gets its light there.
    sheet.classList.add("by-day");
    draw(g);
    sheet.classList.remove("by-day");
    return canvas;
  }
}

/** A board of a form, for a search nobody has begun: a line to write on, a brush mark where the first letter goes, and a looking glass. */
export function emptySearch(
  { slate }: Boards,
  form: number,
): HTMLCanvasElement {
  const canvas = slate(SMALL, Math.round(SMALL / form));
  const { width, height } = canvas;
  const isTall = form < 1.2;
  const unit = (Math.min(width, height * 1.5) * (isTall ? 0.86 : 1)) / 100;
  drawGlass(contextOf(canvas), unit, [width / 2 - 3.8 * unit, height * 0.47]);
  return canvas;
}
