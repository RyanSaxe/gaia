// Words in the letterer's hand, as pictures in the page that are sharp on any
// screen.

import { letter } from "../easel/letterer.ts";
import { channelsOf, contextOf, density, place } from "./sheet.ts";

export const INK = "#efe7d4";

export interface Writing {
  /** The height of an x. */
  readonly size: number;
  /** Where its line begins. */
  readonly x: number;
  readonly y: number;
  readonly color: string;
  /** Names one of the ways in which the hand can write it. */
  readonly seed: number;
}

/** The brush gives white where there is paint, on black. This filter makes of white how thick a color lies. Reading the picture back from the graphics chip would hold up every key. */
function inkFilter(color: string): string {
  const id = `board-ink-${color.slice(1)}`;
  if (document.getElementById(id) === null) {
    const [r, g, b] = channelsOf(color).map((v) => v / 255);
    const box = document.createElement("div");
    box.innerHTML = `<svg class="board-light"><filter id="${id}" x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB"><feColorMatrix values="0 0 0 0 ${r} 0 0 0 0 ${g} 0 0 0 0 ${b} .96 0 0 0 0"/></filter></svg>`;
    document.body.append(...box.children);
  }
  return `url(#${id})`;
}

/** A word on nothing, in pixels of the picture. Its line begins at `x`, `y`. */
export interface Inked {
  readonly canvas: HTMLCanvasElement;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  /** The height of an x. */
  readonly size: number;
}
/** `size` is the height of an x in real pixels. */
export function inked(
  text: string,
  { size, color, seed }: Pick<Writing, "size" | "color" | "seed">,
): Inked {
  const written = letter(text, size, seed);
  const canvas = document.createElement("canvas");
  canvas.width = written.canvas.width;
  canvas.height = written.canvas.height;
  const g = contextOf(canvas);
  g.filter = inkFilter(color);
  g.drawImage(written.canvas, 0, 0);
  return { ...written, canvas, size };
}

export function write(
  parent: Element,
  text: string,
  { size, x, y, color, seed }: Writing,
): { readonly element: HTMLCanvasElement; readonly width: number } {
  const dense = density();
  const written = inked(text, { size: size * dense, color, seed });
  const element = written.canvas;
  parent.append(element);
  place(element, {
    left: x - written.x / dense,
    top: y - written.y / dense,
    width: element.width / dense,
    height: element.height / dense,
  });
  return { element, width: written.width / dense };
}
