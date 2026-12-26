// How large everything on a board is.

import { LETTER } from "../code/rows.ts";

export interface Size {
  readonly width: number;
  readonly height: number;
}
export interface Form {
  /** A board so narrow that it has room for one thing only, as in a small window. */
  readonly isNarrow: boolean;
  /** A board without a title. */
  readonly isBare?: boolean;
  /** Pixels by which the head is higher than usual. */
  readonly more?: number;
  /** How many lines the file has: its numbers stand clear of the marks and the line beside them. */
  readonly lines?: number;
}

/** The line one writes a title on: where it begins, and the height of an x. */
export interface TitleLine {
  readonly x: number;
  readonly y: number;
  readonly size: number;
}
export interface Sizes {
  readonly isNarrow: boolean;
  /** How large the board is beside a usual one. */
  readonly scale: number;
  /** Pixels of the letters of code, and from one line to the next. */
  readonly font: number;
  readonly lead: number;
  /** Where the code begins, right of the numbers. */
  readonly code: number;
  /** Where the first row begins. */
  readonly top: number;
  readonly title: TitleLine;
  /** How wide the line at the edge is. */
  readonly rail: number;
  /** Rows that one sees, and letters that fit into one. */
  readonly seen: number;
  readonly cols: number;
}

const USUAL_HEIGHT = 622;

/** The parts of the sizes that a board in a small window has of its own. Some 46 letters fit into a row there. */
function narrow(width: number): Pick<Sizes, "font" | "rail" | "title"> & {
  readonly head: number;
  readonly bare: number;
  readonly beside: number;
} {
  const font = Math.max(10.5, Math.min(14, width / 33));
  return {
    font,
    rail: 16,
    title: { x: 16, y: 35, size: 13 },
    head: Math.max(50, Math.ceil(35 + 1.5 * font)),
    bare: 4,
    beside: 16,
  };
}
function wide(scale: number): ReturnType<typeof narrow> {
  const grown = Math.sqrt(scale);
  return {
    font: Math.round(14 * Math.min(1.25, Math.max(0.93, grown))),
    rail: 26,
    title: { x: 34 * grown, y: 46 * grown, size: 21 * grown },
    head: Math.round(74 * grown),
    bare: 4,
    beside: 30,
  };
}

export function sizesOf(
  { width, height }: Size,
  { isNarrow, isBare = false, more = 0, lines = 0 }: Form,
): Sizes {
  const scale = isNarrow ? 1 : Math.max(0.75, height / USUAL_HEIGHT);
  const own = isNarrow ? narrow(width) : wide(scale);
  const { font, rail, title } = own;
  const lead = Math.round(font * 1.46 * 2) / 2;
  const one = font * LETTER;
  const code = Math.max(
    one * (isNarrow ? 4.7 : 7.4),
    (isNarrow ? 11 : 17) + one * (String(lines).length * 0.78 + 1.25),
  );
  const top = (isBare ? own.bare : own.head) + more;
  return {
    isNarrow,
    scale,
    font,
    lead,
    code,
    top,
    title,
    rail,
    seen: Math.max(1, Math.floor((height - top - lead * 0.55) / lead)),
    cols: Math.max(16, Math.floor((width - code - own.beside) / one)),
  };
}
