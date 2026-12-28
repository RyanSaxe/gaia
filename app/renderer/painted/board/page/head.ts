// The head of a page of code: the file's name in chalk, its folder, and what is
// known of it. Whatever has no room beside the name goes under it, in as many lines
// as it takes. Nothing is cut.

import { type Judgment, POOR, of100 } from "../code/judged.ts";
import type { Page } from "../code/project.ts";
import { LETTER, across } from "../code/rows.ts";
import type { TitleLine } from "./sizes.ts";

/** The size of everything but the name, and a line of it, as shares of the board's letters. Matches CSS 0.89em + 0.012em tracking so facts wrap cleanly before the right rail. */
const SMALL = 0.93;
const LINE = 1.35;
const DOT = "  ·  ";

export type Mark = "score" | "low" | "users" | "walk" | "folder-part";
export interface Word {
  readonly text: string;
  readonly mark?: Mark;
  /** Folder path opened when clicking a breadcrumb segment. */
  readonly path?: string;
}
/** Words that belong together in a line. */
export type Fact = readonly Word[];

/** What a file was judged. Only what was judged is told, and only quality has a color, if it is low. */
function judgmentFacts({ quality, importance }: Judgment): Fact[] {
  const facts: Fact[] = [];
  if (quality !== null) {
    const mark = quality < POOR ? "low" : "score";
    facts.push([{ text: "quality " }, { text: `${of100(quality)}`, mark }]);
  }
  if (importance !== null) {
    const text = `${of100(importance)}`;
    facts.push([{ text: "importance " }, { text, mark: "score" }]);
  }
  return facts;
}

const counted = (n: number, one: string): string =>
  `${n} ${one}${n === 1 ? "" : "s"}`;

/** What stands under the name of a file: what it was judged, from how many places it is used, and whether one can walk there. */
export function factsOf({
  judgment,
  users,
  places,
  hasPlace,
}: Pick<Page, "judgment" | "places" | "users"> & {
  readonly hasPlace?: boolean;
}): Fact[] {
  const facts = judgment === undefined ? [] : judgmentFacts(judgment);
  if (users > 0) {
    const text = `used by ${counted(places, "place")} in ${counted(users, "file")}`;
    facts.push([{ text, mark: "users" }]);
  }
  if (hasPlace === true) {
    facts.push([{ text: "Walk there", mark: "walk" }]);
  }
  return facts;
}

/** Turns a folder path into clickable breadcrumb segments; a trailing filename (when a file's display name differs from its basename) stays plain text. */
function folderFacts(folder: string, pagePath?: string): Fact[] {
  if (folder === "") return [];
  if (folder === "/") {
    return [[{ text: "/", mark: "folder-part", path: "/" }]];
  }
  const segments = folder.split("/");
  const isFullFile =
    pagePath !== undefined && !pagePath.endsWith("/") && folder === pagePath;
  const facts: Fact[] = [];
  let prefix = "";
  for (let i = 0; i < segments.length; i++) {
    const text = segments[i] as string;
    const isLast = i === segments.length - 1;
    prefix = prefix === "" ? text : `${prefix}/${text}`;
    const word: Word =
      isLast && isFullFile
        ? { text }
        : { text, mark: "folder-part", path: `${prefix}/` };
    facts.push(isLast ? [word] : [word, { text: "/" }]);
  }
  return facts;
}

const longOf = (words: readonly Word[]): number =>
  across(words.map(({ text }) => text).join(""));

/** Puts pieces into lines of at most `most` letters, with `join` between two of them. A piece longer than a line is broken. */
function lay(pieces: readonly Fact[], most: number, join: string): Word[][] {
  const lines: Word[][] = [];
  let line: Word[] = [];
  let long = 0;
  const end = (): void => {
    if (line.length > 0) lines.push(line);
    line = [];
    long = 0;
  };
  for (const piece of pieces) {
    const own = longOf(piece);
    if (long + join.length + own > most) end();
    if (line.length > 0 && join !== "") {
      line.push({ text: join });
      long += join.length;
    }
    for (const word of own <= most ? piece : piece.flatMap(lettersOf)) {
      const more = across(word.text);
      if (own > most && long + more > most) end();
      line.push(word);
      long += more;
    }
  }
  end();
  return lines;
}
const lettersOf = (word: Word): Word[] =>
  Array.from(word.text, (text) => ({ ...word, text }));

export interface HeadLine {
  readonly is: "folder" | "facts";
  readonly x: number;
  /** From the top of the board to the top of the line. */
  readonly y: number;
  readonly words: readonly Word[];
}
export interface Head {
  /** The height of an x of the name. */
  readonly size: number;
  readonly lines: readonly HeadLine[];
  /** How many pixels the head is higher than usual. */
  readonly more: number;
}

export function headOf({
  name,
  folder,
  pagePath,
  facts,
  title: { x, y, size: usual },
  font,
  width,
  widthOf,
}: {
  readonly name: string;
  readonly folder: string;
  readonly pagePath?: string;
  readonly facts: readonly Fact[];
  readonly title: TitleLine;
  readonly font: number;
  /** The width of the board. */
  readonly width: number;
  /** How wide the letterer's hand writes a name. */
  readonly widthOf: (text: string, size: number) => number;
}): Head {
  const room = width - x - 14;
  const one = font * SMALL * LETTER;
  const wide = widthOf(name, usual);
  const most = Math.max(8, Math.floor(room / one));
  const besideAt = x + Math.min(wide, room) + font;
  const beside = Math.floor((x + room - besideAt) / one);

  const lines: HeadLine[] = [];
  const under: Omit<HeadLine, "x" | "y">[] = [];
  const folders = folderFacts(folder, pagePath);
  if (across(folder) <= beside) {
    lines.push({
      is: "folder",
      x: besideAt,
      y: y - font,
      words: folders.flat(),
    });
  } else {
    for (const words of lay(folders, most, "")) {
      under.push({ is: "folder", words });
    }
  }
  const all = lay(facts, Infinity, DOT).flat();
  if (under.length === 0 && longOf(all) <= beside) {
    lines.push({ is: "facts", x: besideAt, y: y + 0.34 * font, words: all });
  } else {
    for (const words of lay(facts, most, DOT)) {
      under.push({ is: "facts", words });
    }
  }
  under.forEach((line, i) =>
    lines.push({ ...line, x, y: y + 0.95 * font + i * LINE * font }),
  );
  return {
    size: wide > room ? (usual * room) / wide : usual,
    lines: lines.filter(({ words }) => longOf(words) > 0),
    more: Math.round(under.length * LINE * font),
  };
}
