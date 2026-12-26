// Which words of a page lead somewhere. The graph knows them line by line, and
// often only the first one in a function.

import type { Piece } from "./lex.ts";

/** A line of a file, from 1. */
export interface Goal {
  readonly path: string;
  readonly line: number;
}
/** A word on a line that leads to a goal. Without a name the whole file is meant. */
export interface Lead {
  readonly line: number;
  readonly name: string | null;
  readonly goal: Goal;
}

const isSame = (a: Goal, b: Goal): boolean =>
  a.path === b.path && a.line === b.line;

/** Whether a name belongs to what stands before it, as in `a.name`, or is only the key of a value, as in `{ name: 1 }`. Then it is not the file's own name of that spelling. */
export const isOwned = (line: string, [from, to]: Piece): boolean =>
  line[from - 1] === "." ||
  (line[to] === ":" && /[{,]\s*$/.test(line.slice(0, from)));

/** Names with the one goal each has, or null where it could mean two things. */
class Names {
  readonly #goals = new Map<string, Goal | null>();

  learn(name: string, goal: Goal): void {
    const known = this.#goals.get(name);
    const isSure =
      known === undefined || (known !== null && isSame(known, goal));
    this.#goals.set(name, isSure ? goal : null);
  }
  get(name: string): Goal | undefined {
    return this.#goals.get(name) ?? undefined;
  }
  leadingTo(goal: Goal): string[] {
    return [...this.#goals].flatMap(([name, known]) =>
      known !== null && isSame(known, goal) ? [name] : [],
    );
  }
}

export class Leads {
  /** What a name leads to on one line, by the line and the name. */
  readonly #onLine = new Map<string, { readonly name: string; goal: Goal }>();
  readonly #files = new Map<number, Goal>();
  readonly #anywhere = new Names();
  readonly #imported = new Names();

  /** `links` come from the graph, and `imported` from the statements that bring names into this file. */
  constructor(links: readonly Lead[], imported: readonly Lead[]) {
    for (const { line, name, goal } of links) {
      if (name === null) {
        this.#files.set(line, goal);
        continue;
      }
      this.#onLine.set(`${line} ${name}`, { name, goal });
      this.#anywhere.learn(name, goal);
    }
    for (const { name, goal } of imported) {
      if (name !== null) this.#imported.learn(name, goal);
    }
  }

  /** Where a name on a line leads. What a file imports is sure, but the graph may have met another thing of the same name. */
  find(line: number, name: string, owned: boolean): Goal | undefined {
    const onLine = this.#onLine.get(`${line} ${name}`)?.goal;
    if (owned) return onLine;
    return this.#imported.get(name) ?? onLine ?? this.#anywhere.get(name);
  }
  /** The file that a line names as a whole. */
  fileOn(line: number): Goal | undefined {
    return this.#files.get(line);
  }
  /** Every name under which a goal is known here. */
  namesOf(goal: Goal): ReadonlySet<string> {
    return new Set([
      ...this.#imported.leadingTo(goal),
      ...this.#anywhere.leadingTo(goal),
      ...[...this.#onLine.values()]
        .filter((known) => isSame(known.goal, goal))
        .map(({ name }) => name),
    ]);
  }
  /** The pieces of a line on which one of these names leads to that goal. */
  usesOn(
    { number, text }: { readonly number: number; readonly text: string },
    pieces: readonly Piece[],
    names: ReadonlySet<string>,
    goal: Goal,
  ): Piece[] {
    return pieces.filter((piece) => {
      const [from, to, kind] = piece;
      const name = text.slice(from, to);
      if (kind !== "name" || !names.has(name)) return false;
      const found = this.find(number, name, isOwned(text, piece));
      return found !== undefined && isSame(found, goal);
    });
  }
}
