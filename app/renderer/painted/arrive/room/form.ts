// The three rooms there are, and which of them a window shows.

import type { Frame } from "../last/view.ts";

/** `wide` for most windows, `even` for one about as wide as high, `tall` for a slim one. */
export type Form = "wide" | "even" | "tall";

/** A part of a picture, from 0 to 1 from the upper left. */
export interface Part {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}
/** How bright each part of a room is, and which part of it the canvas takes. */
export interface Glow {
  readonly picture: ImageBitmap;
  readonly part: Part;
}
export interface RoomForm {
  /** Its width as a share of its height. */
  readonly aspect: number;
  /** Where the canvas hangs in it. */
  readonly canvas: Part;
  /** Symmetrical share of the room's width kept visible so tubes, lantern, and brush jar stay framed. */
  readonly span: number;
}

export const ROOMS: Readonly<Record<Form, RoomForm>> = {
  wide: {
    aspect: 16 / 9,
    canvas: { left: 0.1581, top: 0.1611, right: 0.8419, bottom: 0.8389 },
    span: 1,
  },
  even: {
    aspect: 1.1423,
    canvas: { left: 0.2461, top: 0.1611, right: 0.7539, bottom: 0.8389 },
    span: 0.98,
  },
  tall: {
    aspect: 0.8,
    canvas: { left: 0.2699, top: 0.1596, right: 0.7301, bottom: 0.8404 },
    span: 0.88,
  },
};
const WIDEST_FIRST = ["wide", "even", "tall"] as const;
/** What the frame takes beside the canvas, as a share of the room's height. */
const FRAME = 0.07;
/** Minimum window aspect ratio (width / height) for each room form. Portrait phones stay in `tall` across browser toolbars. */
const MIN_ASPECT: Readonly<Record<Form, number>> = {
  wide:
    (ROOMS.wide.canvas.right - ROOMS.wide.canvas.left) * ROOMS.wide.aspect +
    FRAME,
  even: 0.72,
  tall: 0,
};

/** The room with the widest canvas that hangs in a window with its whole frame. */
export function formFor(window: { width: number; height: number }): Form {
  const shape = window.width / window.height;
  return WIDEST_FIRST.find((form) => shape >= MIN_ASPECT[form]) ?? "tall";
}

/** What of a view with such an upright angle the canvas shows. It hangs in the middle of the window. */
export function frameIn(
  window: { width: number; height: number },
  upright: number,
): Frame {
  const { canvas } = hangingIn(window, formFor(window), 1);
  const share = canvas.height / window.height;
  return {
    upright: 2 * Math.atan(Math.tan(upright / 2) * share),
    form: canvas.width / canvas.height,
  };
}

interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}
/** Where a room and the canvas in it lie in a window, in pixels of the page. The room is as high as the window, or lower if its frame would not fit. The canvas begins and ends at whole real pixels. */
export function hangingIn(
  window: { width: number; height: number },
  form: Form,
  density: number,
): { room: Box; canvas: Box } {
  const { aspect, canvas, span } = ROOMS[form];
  const needs = span * aspect;
  const height = Math.min(window.height, window.width / needs);
  const width = height * aspect;
  const x = (window.width - width) / 2;
  const y = (window.height - height) / 2;
  const snap = (v: number): number => Math.round(v * density) / density;
  const left = snap(x + canvas.left * width);
  const top = snap(y + canvas.top * height);
  return {
    room: { x, y, width, height },
    canvas: {
      x: left,
      y: top,
      width: snap((canvas.right - canvas.left) * width),
      height: snap((canvas.bottom - canvas.top) * height),
    },
  };
}
