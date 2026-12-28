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

/** Applies chalk ink color using pixel luminance as alpha so white-on-black lettering works in WebKit/Safari as well as Chromium (CanvasRenderingContext2D.filter = url(#...) is ignored in Safari). */
function colorize(canvas: HTMLCanvasElement, color: string): void {
  const { width, height } = canvas;
  if (width === 0 || height === 0) return;
  const g = contextOf(canvas);
  const img = g.getImageData(0, 0, width, height);
  const { data } = img;
  const [r, gCh, b] = channelsOf(color);
  for (let i = 0; i < data.length; i += 4) {
    const cover = data[i] as number;
    data[i] = r;
    data[i + 1] = gCh;
    data[i + 2] = b;
    data[i + 3] = Math.round(cover * 0.96);
  }
  g.putImageData(img, 0, 0);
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
  g.drawImage(written.canvas, 0, 0);
  colorize(canvas, color);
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
