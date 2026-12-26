// Draws what one sees of a page onto a picture of the board: for the small board in
// the grass, and for a brush that takes the letters away together with the slate.

import type { Context } from "../sheet.ts";

/** How far below the top of its line a letter stands. */
const BASELINE = 0.78;
/** The class names of what is only there for a moment. */
const PASSING = ".said";

type Box = Pick<DOMRect, "left" | "top" | "width" | "height" | "bottom">;

const isShown = (element: Element): boolean =>
  element.checkVisibility({ visibilityProperty: true });

function drawPicture(
  g: Context,
  picture: HTMLCanvasElement | HTMLImageElement,
): void {
  const { left, top, width, height } = picture.getBoundingClientRect();
  if (width > 0) g.drawImage(picture, left, top, width, height);
}

function drawGround(g: Context, element: Element, more: number): void {
  const { backgroundColor } = getComputedStyle(element);
  const { left, top, width, height } = element.getBoundingClientRect();
  g.fillStyle = backgroundColor;
  g.beginPath();
  g.roundRect(left - more, top, width + 2 * more, height, more * 4);
  g.fill();
}

interface Run {
  readonly font: string;
  text: string;
  end: number;
  readonly pieces: { readonly box: Box; readonly style: CSSStyleDeclaration }[];
}

/** The texts below an element. Those that stand side by side in one font are drawn as one, or their letters would take other shapes. */
function runsIn(root: Element): Run[] {
  const runs: Run[] = [];
  const texts = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  while (texts.nextNode() !== null) {
    const node = texts.currentNode as Text;
    const parent = node.parentElement;
    if (parent === null || !isShown(parent)) continue;
    range.selectNodeContents(node);
    const box = range.getBoundingClientRect();
    const style = getComputedStyle(parent);
    const font = `${style.fontSize} ${style.fontFamily}`;
    const last = runs.at(-1);
    const piece = { box, style };
    const isBeside = last !== undefined && Math.abs(last.end - box.left) < 0.5;
    if (isBeside && last.font === font) {
      last.text += node.data;
      last.end = box.right;
      last.pieces.push(piece);
      continue;
    }
    runs.push({ font, text: node.data, end: box.right, pieces: [piece] });
  }
  return runs;
}

function drawTexts(g: Context, root: Element): void {
  for (const { font, text, pieces } of runsIn(root)) {
    const begin = pieces[0]?.box.left ?? 0;
    for (const { box, style } of pieces) {
      g.save();
      g.beginPath();
      g.rect(box.left, box.top - 4, box.width, box.height + 8);
      g.clip();
      g.font = font;
      g.fillStyle = style.color;
      g.globalAlpha = Number(style.opacity);
      g.fillText(text, begin, box.top + box.height * BASELINE);
      g.restore();
    }
  }
}

/** Whether an element lies within a pane, up to `least` pixels more. */
function liesIn(element: Element, pane: Element, least: number): boolean {
  const own = element.getBoundingClientRect();
  const { top, bottom } = pane.getBoundingClientRect();
  return own.top >= top - least && own.bottom <= bottom + least;
}

/** What scrolls below an element, and how it looks. */
export interface Scrolling {
  readonly pane: string;
  readonly rows: string;
  /** What has a color behind its letters, and by how many pixels that goes beyond them. */
  readonly grounds: string;
  readonly round: number;
}

function drawRow(
  g: Context,
  row: Element,
  { grounds, round }: Scrolling,
): void {
  for (const image of row.querySelectorAll("img")) {
    if (image.complete) drawPicture(g, image);
  }
  for (const ground of row.querySelectorAll(grounds)) {
    drawGround(g, ground, round);
  }
  drawTexts(g, row);
}

/** The line along a part of the file, as far as one sees it. */
function drawHair(g: Context, hair: HTMLElement, pane: Element): void {
  const own = hair.getBoundingClientRect();
  const seen = pane.getBoundingClientRect();
  const top = Math.max(own.top, seen.top);
  const height = Math.min(own.bottom, seen.bottom) - top;
  if (height <= 0) return;
  g.save();
  g.globalAlpha = 0.6;
  g.fillStyle = hair.style.color;
  g.fillRect(own.left + 1.5, top, 1, height);
  g.restore();
}

/** Draws a canvas, unless it is hidden or only there for a moment. */
function drawLasting(g: Context, canvas: HTMLCanvasElement): void {
  if (canvas.closest(PASSING) === null && isShown(canvas)) {
    drawPicture(g, canvas);
  }
}

/** Draws the rows in a pane that one sees whole. */
function drawScrolling(g: Context, pane: Element, how: Scrolling): void {
  for (const hair of pane.querySelectorAll<HTMLElement>(".hair")) {
    drawHair(g, hair, pane);
  }
  for (const row of pane.querySelectorAll(how.rows)) {
    if (isShown(row) && liesIn(row, pane, 1)) drawRow(g, row, how);
  }
}

/** Draws everything below `root` in the page's own coordinates. Of what scrolls only that which one sees whole is drawn. */
export function drawBelow(g: Context, root: Element, how: Scrolling): void {
  const pane = root.querySelector(how.pane);
  if (pane === null) throw new Error(`Nothing scrolls in ${how.pane}.`);
  g.save();
  g.textBaseline = "alphabetic";
  for (const canvas of root.querySelectorAll("canvas")) {
    if (!pane.contains(canvas) || liesIn(canvas, pane, 3)) {
      drawLasting(g, canvas);
    }
  }
  drawScrolling(g, pane, how);
  for (const element of root.children) {
    if (element !== pane) drawTexts(g, element);
  }
  g.restore();
}
