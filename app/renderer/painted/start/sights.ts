// How the wall of the start room lies in the window, and how the eye goes up to
// something on it.

import { lerp } from "@gaia/numbers";
import type { Framed, Sight } from "./walls.ts";

interface Size {
  readonly width: number;
  readonly height: number;
}
/** A box in pixels of the page. */
export interface Box extends Size {
  readonly x: number;
  readonly y: number;
}
/** The place of the wall that lies in the middle of the window, in meters, and how many pixels a meter has. */
export interface View {
  readonly x: number;
  readonly y: number;
  readonly scale: number;
}

/** What of the wall shows where the window is higher than it has to be: a little more below, and most of it above. */
const ABOVE = 0.2;
/** The edge of a picture that lies behind the gilt of its frame, in meters. */
const BEHIND = 0.0085;

/** Shows all of a sight, as large as it fits. */
export function fitted(sight: Sight, window: Size): View {
  const { width, height } = window;
  const scale = Math.min(width / sight.width, height / sight.height);
  const more = height / scale - sight.height;
  return { x: sight.x, y: sight.y + more * ABOVE, scale };
}

export const pixelsAt = (
  view: View,
  { width, height }: Size,
  [x, y]: readonly [x: number, y: number],
): readonly [x: number, y: number] => [
  width / 2 + (x - view.x) * view.scale,
  height / 2 - (y - view.y) * view.scale,
];

/** The part of a wall between two heights and two sides, in pixels of the page. */
export function boxAt(
  view: View,
  window: Size,
  part: { readonly x: number; readonly y: number } & Size,
): Box {
  const { scale } = view;
  const [x, y] = pixelsAt(view, window, [part.x, part.y + part.height]);
  return { x, y, width: part.width * scale, height: part.height * scale };
}

/** What one sees of a picture within its frame, from its lower left. */
export const openingOf = ({ x, y, width, height, frame }: Framed): Box => ({
  x: x - width / 2 + BEHIND,
  y: y + frame + BEHIND,
  width: width - 2 * BEHIND,
  height: height - 2 * BEHIND,
});

/** Stands before a painting so that its picture lies just where a canvas hangs in the window, or as high as that one if it has another form. */
export function before(own: Framed, canvas: Box, window: Size): View {
  const { x, y, width, height } = openingOf(own);
  const scale = Math.min(canvas.height / height, canvas.width / width);
  const middle = { x: x + width / 2, y: y + height / 2 };
  return {
    x: middle.x + (window.width / 2 - canvas.x - canvas.width / 2) / scale,
    y: middle.y + (canvas.y + canvas.height / 2 - window.height / 2) / scale,
    scale,
  };
}

/** On the way from one view to another, with `share` of it behind. What one goes up to moves straight to its place, and it grows evenly. */
export function between(from: View, to: View, share: number): View {
  const scale = from.scale * (to.scale / from.scale) ** share;
  const near = 1 / to.scale - 1 / from.scale;
  const along =
    Math.abs(near) < 1e-9 ? share : (1 / scale - 1 / from.scale) / near;
  return { x: lerp(from.x, to.x, along), y: lerp(from.y, to.y, along), scale };
}
