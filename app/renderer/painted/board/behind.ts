// What stands behind the board on the way one came: the nearest one with its name
// and the line one left, and of the others only an edge.

import type { Entry } from "../easel/piece.ts";
import type { Place } from "./layer.ts";
import { add, place } from "./sheet.ts";
import { write } from "./words.ts";

const CHALK = "#cfcdb8";
/** Edges of boards that are seen behind the nearest one. */
const MOST_EDGES = 2;
/** Milliseconds after which a press means the whole way and not one step. */
const LONG = 420;
/** The least height that a finger meets. */
const LEAST = 40;

export interface BehindOrder {
  readonly trail: readonly Entry[];
  /** What a file or a folder is called. */
  readonly nameOf: (path: string) => string;
  readonly back: (steps: number) => void;
  /** Shows the whole way one came. */
  readonly list?: () => void;
}

/** Calls `short` after a press, and `long` as soon as one lasts. */
function onPress(
  element: HTMLElement,
  short: () => void,
  long: (() => void) | undefined,
): void {
  let pressed: ReturnType<typeof setTimeout> | undefined;
  const end = (): boolean => {
    const was = pressed !== undefined;
    clearTimeout(pressed);
    pressed = undefined;
    return was;
  };
  element.addEventListener("pointerdown", (event) => {
    if ((event.target as Element | null)?.closest(".trail-trigger") !== null) {
      return;
    }
    pressed = setTimeout(() => {
      pressed = undefined;
      long?.();
    }, LONG);
  });
  element.addEventListener("pointerup", () => {
    if (end()) short();
  });
  element.addEventListener("pointerleave", end);
}

export function addBehind(
  { sheet, box, frame, isNarrow }: Place,
  { trail, nameOf, back, list }: BehindOrder,
): void {
  const nearest = trail.findLastIndex((entry) => entry.is !== "map");
  const entry = trail[nearest];
  if (entry === undefined) return;
  const boards = trail.filter(({ is }) => is !== "map").length;
  const edges = Math.min(boards - 1, MOST_EDGES);
  const thin = isNarrow ? 6 : 7;
  const usual = isNarrow
    ? 38
    : Math.round(44 * Math.max(0.8, innerHeight / 900));
  const room = Math.floor(box.top - frame - 3 - edges * thin);
  const high = Math.min(usual, room);
  const foot = box.top - frame;
  // However little of it is seen, a finger has room on it.
  const top = Math.max(0, foot - Math.max(high, LEAST));
  const stripAt = foot - high - top;

  const behind = add(sheet, "div", "board-behind");
  place(behind, {
    left: box.left - frame,
    top,
    width: box.width + 2 * frame,
    height: box.top - top,
  });
  for (let i = edges; i > 0; i--) {
    place(add(behind, "div", "edge"), {
      top: stripAt - i * thin,
      left: 3 + i * 4,
      right: 8 - i * 3,
      height: thin + 4,
    });
  }
  const strip = add(behind, "div", "strip");
  strip.style.bottom = "auto";
  strip.style.setProperty("--frame", `${frame}px`);
  place(strip, { top: stripAt, height: high });
  writeOn(strip, entry, {
    high,
    frame,
    isNarrow,
    nameOf,
    boards,
    ...(list !== undefined && { list }),
  });
  onPress(behind, () => back(trail.length - nearest), list);
}

interface StripOrder {
  readonly high: number;
  readonly frame: number;
  readonly isNarrow: boolean;
  readonly nameOf: (path: string) => string;
  readonly boards: number;
  readonly list?: () => void;
}

function writeOn(
  strip: HTMLElement,
  entry: Entry,
  { high, frame, isNarrow, nameOf, boards, list }: StripOrder,
): void {
  const text = titleOf(entry, nameOf);
  const x = frame + (isNarrow ? 12 : 34);
  const y = high - (isNarrow ? 9 : 12);
  const size = isNarrow ? 8.5 : 10.5;
  const width =
    text === ""
      ? 0
      : write(strip, text, { size, x, y, color: CHALK, seed: 6 }).width;
  const line = entry.is === "code" ? (entry.view.line ?? 1) : 1;
  const bottom = high - y - 1;
  const right = addLineAside(strip, line, x + width, bottom, isNarrow);
  if (boards >= 2 && list !== undefined) {
    addTrailTrigger(strip, boards, right, bottom, isNarrow, list);
  }
}

function addLineAside(
  strip: HTMLElement,
  line: number,
  right: number,
  bottom: number,
  isNarrow: boolean,
): number {
  // Line 0 stands for the whole file.
  if (line <= 1) return right;
  const number = add(strip, "span", "aside");
  const label = `${line}`;
  number.append(label);
  number.style.fontSize = `${isNarrow ? 9.5 : 12}px`;
  place(number, { left: right + 12, bottom });
  return right + 12 + label.length * (isNarrow ? 6 : 7.5);
}

function addTrailTrigger(
  strip: HTMLElement,
  boards: number,
  right: number,
  bottom: number,
  isNarrow: boolean,
  list: () => void,
): void {
  const trigger = add(strip, "span", "aside trail-trigger");
  trigger.append(`·  ${boards} back`);
  trigger.style.fontSize = `${isNarrow ? 9.5 : 11.5}px`;
  place(trigger, { left: right + 14, bottom });
  trigger.addEventListener("click", (event) => {
    event.stopPropagation();
    list();
  });
}

/** What is written on a board that one left. */
export function titleOf(
  entry: Entry,
  nameOf: (path: string) => string,
): string {
  if (entry.is === "code") return nameOf(entry.view.path);
  return entry.is === "search" ? (entry.view.word ?? "") : "";
}
