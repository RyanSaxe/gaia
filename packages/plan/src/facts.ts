// What the graph says about one piece of code, in the few words everything else
// asks for.

import type { Trait, Traits } from "./blocks.ts";
import { sumOf } from "./numbers.ts";
import type { Entity } from "./world.ts";

/** A piece of code as whoever chooses its form is told about it. */
export interface Facts {
  readonly name: string;
  readonly path: string;
  readonly of: Entity["of"];
  /** What the language calls it, such as "function", or the file's language. */
  readonly role: string;
  readonly lines: number;
  readonly parts: number;
  readonly usedBy: number;
  readonly uses: number;
  readonly test: boolean;
  /** The names of the first few things in it. A definition holds none. */
  readonly holds: readonly string[];
  readonly traits: Traits;
}

/** What is known of a piece of code before its facts are drawn from it. */
export type Told = Omit<Facts, "traits" | "test" | "holds">;

type Doing = Extract<Trait, "acts" | "shapes" | "tells" | "keeps">;
/** What code can mostly do, in the order in which a tie is settled. */
export const DOING: readonly Doing[] = ["acts", "shapes", "tells", "keeps"];

const DOES: Readonly<Record<Doing, ReadonlySet<string>>> = {
  acts: new Set(["function", "method", "class", "struct", "trait", "module"]),
  shapes: new Set(["interface", "type", "enum"]),
  tells: new Set(["section"]),
  keeps: new Set(["constant", "property", "key", "rule", "element"]),
};
const PROSE = new Set(["markdown", "text", "rst", "asciidoc"]);
const DATA = new Set(["json", "yaml", "toml", "csv", "xml", "ini", "lock"]);
/** What a file is called whose language the graph does not know. */
export const UNKNOWN_LANGUAGE = "other";

/** `tests/`, `x_test.go` and `x.spec.ts`. */
const TEST = /(^|[/._-])(tests?|specs?|e2e|fixtures?)([/._-]|$)/i;
/** `XTest.java`, as some languages have it. */
const TEST_CLASS = /[a-z\d](Tests?|Specs?)\.\w+$/;
export const isTest = (path: string): boolean =>
  TEST.test(path) || TEST_CLASS.test(path);

/** How many names say what a file is about. */
const NAMES = 8;

/** 0 for none, near 1 for thirty and more. */
const many = (n: number): number => Math.min(1, Math.log2(1 + n) / 5);

const commonTraits = (
  told: Told,
  test: boolean,
): Pick<Traits, "checks" | "needed" | "needs" | "long"> => ({
  checks: test ? 1 : 0,
  needed: many(told.usedBy),
  needs: many(told.uses),
  long: Math.round(Math.min(1, Math.log10(1 + told.lines / 10) / 1.7) * 5) / 5,
});

export function definitionFacts(told: Told): Facts {
  const test = isTest(told.path);
  const does = (trait: Doing): number => (DOES[trait].has(told.role) ? 1 : 0);
  return {
    ...told,
    test,
    holds: [],
    traits: {
      acts: does("acts"),
      shapes: does("shapes"),
      tells: does("tells"),
      keeps: does("keeps"),
      ...commonTraits(told, test),
    },
  };
}

/** What a whole mostly does. Its parts count by their lines. */
function doingOf(told: Told, parts: readonly Facts[]): Pick<Traits, Doing> {
  const lines = sumOf(parts, (p) => p.lines + 1);
  if (PROSE.has(told.role)) return { acts: 0, shapes: 0, tells: 1, keeps: 0 };
  // One new line in a part leaves the whole what it was.
  const share = (trait: Doing): number =>
    lines === 0
      ? 0
      : Math.round(
          (sumOf(parts, (p) => p.traits[trait] * (p.lines + 1)) / lines) * 10,
        ) / 10;
  const data = DATA.has(told.role);
  if (lines > 0 && !data) {
    return {
      acts: share("acts"),
      shapes: share("shapes"),
      tells: share("tells"),
      keeps: share("keeps"),
    };
  }
  // A file of code in which nothing is defined still works: a script runs from top to bottom, and an index is the door to what lies behind it.
  const works = !data && told.of === "file" && told.role !== UNKNOWN_LANGUAGE;
  return works
    ? { acts: 1, shapes: 0, tells: 0, keeps: 0 }
    : { acts: 0, shapes: 0, tells: share("tells"), keeps: 1 };
}

/** A file or a directory does what its parts do. */
export function wholeFacts(told: Told, parts: readonly Facts[]): Facts {
  const test =
    told.of === "file"
      ? isTest(told.path)
      : parts.length > 0 && parts.every((p) => p.test);
  return {
    ...told,
    test,
    holds: parts.slice(0, NAMES).map((p) => p.name),
    traits: { ...commonTraits(told, test), ...doingOf(told, parts) },
  };
}
