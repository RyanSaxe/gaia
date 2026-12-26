// How a file lies on the board: a long line goes on in the next row, and at rest
// one never sees half a line. Lines and rows count from 0.

/** Signs that are drawn wider than a letter of code, and by how much. */
const WIDE =
  /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6]|\p{Emoji_Presentation}/u;
/** The width of a letter of code in heights of its font. */
export const LETTER = 0.602;
const TAB = 2;

function widthOf(sign: string): number {
  if (sign > "\u02FF" && /\p{M}/u.test(sign)) return 0;
  return sign > "\u10FF" && WIDE.test(sign) ? 1 / LETTER : 1;
}

/** How many letters wide a text is. */
export function across(text: string): number {
  let n = 0;
  for (const sign of text) n += sign === "\t" ? TAB - (n % TAB) : widthOf(sign);
  return n;
}

/** Where no space is near, a line may go on after one of these. */
const AFTER = /[.,;:(){}[\]?&|=>/]/;
/** How much further in a line stands that goes on. */
const GO_ON = 4;
/** How many lines of comment above its goal come along when one goes to a line. */
const MOST_ABOVE = 8;
/** The share of the board above a line that one glances at. */
const ABOVE_GLANCE = 0.3;

/** Some lines that are shown as a picture, which takes `high` rows. */
export interface Block {
  readonly from: number;
  readonly to: number;
  readonly high: number;
}

/** The white space a line begins with, up to half a row. */
function indentOf(line: string, cols: number): number {
  let n = 0;
  while (line[n] === " " || line[n] === "\t") n++;
  return Math.min(n, cols >> 1);
}

/** Where a row that begins at `from` ends so that no word is cut, if that is possible. */
function breakIn(
  line: string,
  from: number,
  room: number,
  indent: number,
): number {
  const end = Math.min(line.length, from + room);
  if (end === line.length) return end;
  const least = from + (from === 0 ? indent : 0) + Math.min(8, room >> 2);
  const space = line.lastIndexOf(" ", end);
  if (space < from + room * 0.6) {
    for (let k = from + room - 1; k > Math.max(least, space); k--) {
      if (AFTER.test(line[k] as string)) return k + 1;
    }
  }
  return space > least ? space : end;
}

/** The rows of one line, each as where it begins and ends. */
function rowsOf(line: string, cols: number): (readonly [number, number])[] {
  if (line.length <= cols) return [[0, line.length]];
  const indent = indentOf(line, cols);
  const rows: [number, number][] = [];
  let at = 0;
  let room = cols;
  while (at < line.length) {
    const end = breakIn(line, at, room, indent);
    rows.push([at, end]);
    at = end;
    while (line[at] === " ") at++;
    room = Math.max(8, cols - indent - GO_ON);
  }
  return rows;
}

/** A row: the line it belongs to, and the part of it. In a picture `from` counts its rows. */
export interface Row {
  readonly line: number;
  readonly from: number;
  readonly to: number;
}

/** Every row of a file on a board where `cols` letters fit in one, of which one sees `seen`. */
export class Rows {
  readonly #lines: readonly string[];
  readonly #cols: number;
  readonly #rows: Row[] = [];
  /** The first row of each line, and the end of all. */
  readonly #first: number[] = [];
  readonly seen: number;

  constructor(
    lines: readonly string[],
    { cols, seen }: { readonly cols: number; readonly seen: number },
    pictures: readonly Block[] = [],
  ) {
    this.#lines = lines;
    this.#cols = cols;
    this.seen = seen;
    const highOf = new Map<number, number>();
    for (const { from, to, high } of pictures) {
      for (let line = from; line <= to; line++) {
        highOf.set(line, line === from ? high : 0);
      }
    }
    lines.forEach((text, line) => {
      this.#first.push(this.#rows.length);
      const high = highOf.get(line);
      if (high === undefined) {
        for (const [from, to] of rowsOf(text, cols)) {
          this.#rows.push({ line, from, to });
        }
      }
      for (let k = 0; k < (high ?? 0); k++) {
        this.#rows.push({ line, from: k, to: k });
      }
    });
    this.#first.push(this.#rows.length);
  }

  get count(): number {
    return this.#rows.length;
  }
  get fits(): boolean {
    return this.count <= this.seen;
  }
  row(r: number): Row {
    const row = this.#rows[r];
    if (row === undefined) throw new RangeError(`There is no row ${r}.`);
    return row;
  }
  /** The first row of a line. That of the line after the last is where the file ends. */
  first(line: number): number {
    return this.#first[Math.min(line, this.#lines.length)] as number;
  }
  /** How far a row is set in because its line began above it. */
  indent(r: number): number {
    const { line, from } = this.row(r);
    if (from === 0) return 0;
    return indentOf(this.#lines[line] as string, this.#cols) + GO_ON;
  }
  /** The row that holds a letter of a line. */
  at(line: number, letter: number): number {
    let low = this.first(line);
    let high = this.first(line + 1) - 1;
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if (this.row(middle).from <= letter) low = middle;
      else high = middle - 1;
    }
    return low;
  }
  /** Whether the line of this row is longer than the board. */
  isEndless(r: number): boolean {
    const { line } = this.row(r);
    return this.first(line + 1) - this.first(line) > this.seen;
  }
  /** The furthest row that may stand at the top. */
  get lastTop(): number {
    const r = Math.max(0, this.count - this.seen);
    if (r === 0 || this.row(r).from === 0 || this.isEndless(r)) return r;
    return this.first(Math.min(this.row(r).line + 1, this.#lastLine));
  }
  get #lastLine(): number {
    return this.row(this.count - 1).line;
  }
  /** Where the board comes to rest near `at`: at the beginning of a line, and anywhere only in a line longer than the board. */
  restAt(at: number): number {
    const last = this.lastTop;
    const r = Math.max(0, Math.min(last, Math.round(at)));
    if (this.count === 0 || this.row(r).from === 0 || this.isEndless(r)) {
      return r;
    }
    const { line } = this.row(r);
    const [begins, next] = [this.first(line), this.first(line + 1)];
    return next <= last && next - at < at - begins ? next : begins;
  }
  /** How many rows from `top` on end with a whole line. A line longer than the board is shown as far as it goes. */
  wholeFrom(top: number): number {
    const n = Math.min(this.seen, this.count - top);
    const end = top + n;
    if (end >= this.count || this.row(end).from === 0) return n;
    const begins = this.first(this.row(end).line);
    return begins > top ? begins - top : n;
  }
  /** The row at the top when one goes to a line. The comment above it comes along, and a file that fits stays where it is. */
  topFor(goal: number, isComment: (line: number) => boolean): number {
    if (this.fits) return 0;
    let line = goal;
    while (line > 0 && goal - line < MOST_ABOVE && isComment(line - 1)) line--;
    const isAfterGap =
      line > 0 && (this.#lines[line - 1] as string).trim() === "";
    const high = this.first(goal + 1) - this.first(line);
    const top = isAfterGap ? line - 1 : line;
    return this.restAt(this.first(high < this.seen - 1 ? top : goal));
  }
  /** The row at the top when one glances at a line: it stands in the upper third, with a little above it and what follows below. */
  topAround(goal: number): number {
    const least = this.first(goal) - this.seen * ABOVE_GLANCE;
    let line = goal;
    while (line > 0 && this.first(line - 1) >= least) line--;
    return this.restAt(this.first(line));
  }
  /** The row at the top so that a letter of a line is in sight: `top` itself, if it is. */
  topToSee(top: number, line: number, letter: number): number {
    const r = this.at(line, letter);
    if (r >= top && r < top + this.seen - 1) return top;
    return this.restAt(r - Math.floor(this.seen * 0.35));
  }
}
