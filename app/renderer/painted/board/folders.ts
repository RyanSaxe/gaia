// The folders that a search finds by what they are called on their signs and on the map.

import type { NameOf } from "./called.ts";
import type { Group } from "./find/answer.ts";
import { beginsWord, lowered } from "./find/words.ts";

/** A folder that stands in the world. Its path ends with a slash, and a slash alone is the project. */
export interface Folder {
  readonly path: string;
  readonly name: string;
  /** Whether a village lies round it, whose name the map shows. */
  readonly isVillage: boolean;
}

export function foldersIn(
  placed: readonly {
    readonly kind: string;
    readonly seat?: string;
    readonly entity: { readonly id: string };
  }[],
  nameOf: NameOf,
): Folder[] {
  return placed.flatMap(({ kind, seat, entity: { id } }) => {
    if (!id.startsWith("dir:")) return [];
    const isVillage = seat === "heart" || kind === "landmark";
    return [{ path: `${id.slice(4)}/`, name: nameOf(id), isVillage }];
  });
}

/** Where a word of a name begins with what was typed, or -1. */
function placeIn(name: string, typed: string): number {
  const low = lowered(name);
  let at = low.indexOf(typed);
  while (at >= 0 && !beginsWord(name, at)) at = low.indexOf(typed, at + 1);
  return at;
}

/** The folders that are called as somebody typed, those with the very name first, and of these the village. With a slash one means the path. */
export function foldersCalled(
  word: string,
  folders: readonly Folder[],
): Group[] {
  const typed = lowered(word.trim());
  if (typed === "") return [];
  return folders
    .map((folder) => ({ ...folder, at: placeIn(folder.name, typed) }))
    .filter(
      ({ path, at }) =>
        at >= 0 ||
        (typed.includes("/") && `/${lowered(path)}`.includes(`/${typed}`)),
    )
    .toSorted(
      (a, b) =>
        a.name.length - b.name.length ||
        Number(b.isVillage) - Number(a.isVillage) ||
        (a.path < b.path ? -1 : 1),
    )
    .map(({ path, name, at }) => ({
      kind: "name",
      path,
      hits: [
        {
          line: 0,
          text: name,
          marks: at < 0 ? [] : [[at, at + typed.length] as const],
        },
      ],
    }));
}
