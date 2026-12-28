// What the search shows, as data: the rows of its list, and how a line is cut to
// fit into one.

import type { Light, SearchView } from "../easel/piece.ts";
import { idAt } from "./called.ts";
import type { Goal } from "./code/links.ts";
import type { Group, Hit } from "./find/answer.ts";

/** Lines of one file, until one asks for the rest. */
export const MOST_IN_FILE = 5;
/** How strongly a house glows while one looks at a match in another. */
const ALSO = 0.55;
/** Letters of a match that have to be in sight. */
const IN_SIGHT = 14;

type Mark = readonly [from: number, to: number];

/** What to open to show who uses what is defined at a place. */
export const usersOf = (uses: Goal, name: string): SearchView => ({
  word: name,
  uses,
});

interface RowBase {
  readonly path: string;
  /** The line of the file that it leads to, from 1. */
  readonly line: number;
  readonly match?: Mark | undefined;
  /** The how manieth match it is, from 1. */
  readonly nth: number;
}
/** A file, a line of it, or how many more lines it has. */
export type ListRow =
  | (RowBase & {
      readonly is: "file";
      readonly kind: Group["kind"];
      readonly marks: readonly Mark[];
      /** Whether one can choose it: its name answers, and not only what is in it. */
      readonly isMatch: boolean;
    })
  | (RowBase & { readonly is: "line"; readonly hit: Hit })
  | (RowBase & {
      readonly is: "more";
      readonly count: number;
      /** What `opened` holds once somebody asks for the rest. */
      readonly group: string;
    });

export const isChoosable = (row: ListRow): boolean =>
  row.is !== "file" || row.isMatch;
/** Names a row, so that it is found again in another answer. */
export const keyOf = ({ is, path, line }: ListRow): string =>
  `${is} ${path} ${line}`;

const textOf = (row: ListRow): string =>
  row.is === "line" ? row.hit.text : "";

/** Where a row stands in another answer, or -1. After a commit its line may be another one, so it is the nearest one of its file that says the same. */
export function againIn(rows: readonly ListRow[], row: ListRow): number {
  const off = (at: number): number =>
    Math.abs((rows[at] as ListRow).line - row.line);
  const [nearest = -1] = [...rows.keys()]
    .filter((at) => {
      const { is, path } = rows[at] as ListRow;
      const isAlike = is === row.is && path === row.path;
      return isAlike && textOf(rows[at] as ListRow) === textOf(row);
    })
    .toSorted((a, b) => off(a) - off(b));
  return nearest;
}

/** The rows of a list. `opened` holds the groups of which one sees all lines. */
export function rowsOf(
  groups: readonly Group[],
  opened: ReadonlySet<string>,
): ListRow[] {
  const rows: ListRow[] = [];
  let before = 0;
  for (const { kind, path, hits } of groups) {
    const group = `${kind}:${path}`;
    const file = hits.find((h) => h.line === 0);
    const lines = hits.filter((h) => h.line > 0);
    rows.push({
      is: "file",
      kind,
      path,
      line: 1,
      nth: before + 1,
      marks: file?.marks ?? [],
      isMatch: file !== undefined || lines.length === 0,
    });
    if (file !== undefined) before++;
    // One line more is shown and not counted: it takes no more room than its number.
    const isAll = opened.has(group) || lines.length <= MOST_IN_FILE + 1;
    const shown = isAll ? lines : lines.slice(0, MOST_IN_FILE);
    shown.forEach((hit, i) => {
      const { line, at: match } = hit;
      rows.push({ is: "line", path, line, match, nth: before + i + 1, hit });
    });
    const next = lines[shown.length];
    if (next !== undefined) {
      rows.push({
        is: "more",
        path,
        line: next.line,
        match: next.at,
        nth: before + shown.length + 1,
        count: lines.length - shown.length,
        group,
      });
    }
    before += lines.length;
  }
  return rows;
}

/** The part of a line that fits into so many letters, with its first match in sight. It begins at a word where there is one before the match. */
export function clipped(
  { text, marks }: Pick<Hit, "text" | "marks">,
  room: number,
): Pick<Hit, "text" | "marks"> {
  const indent = text.length - text.trimStart().length;
  const [from, to] = marks[0] ?? [0, 0];
  const isBeyond = from + Math.min(to - from, IN_SIGHT) - indent > room;
  const near = isBeyond ? from - Math.floor(room / 3) : indent;
  const space = text.slice(0, from).indexOf(" ", near - 1);
  const begin = isBeyond && space >= 0 ? space + 1 : near;
  const isTruncated = begin + room < text.length && room > 1;
  const limit = isTruncated ? room - 1 : room;
  const slice = text.slice(begin, begin + limit);
  const shown = isTruncated ? `${slice.trimEnd()}…` : slice;
  return {
    text: shown,
    marks: marks
      .map(([a, b]): Mark => [
        Math.max(0, a - begin),
        Math.min(limit, b - begin),
      ])
      .filter(([a, b]) => b > a),
  };
}

/** The houses that glow on the map: that of the chosen line fully, those of all other matches softly. */
export function lightsOf(
  groups: readonly Group[],
  chosen: string | undefined,
): Light[] {
  return [...new Set(groups.map(({ path }) => path))].map((path) => ({
    id: idAt(path),
    strength: path === chosen ? 1 : ALSO,
  }));
}
