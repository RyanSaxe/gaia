// What the board has to know of a language to color its code: how a comment, a
// text and a key word look in it. Languages come in families, since a board needs
// no more than that.

export interface Grammar {
  /** What a comment begins with that goes to the end of its line. */
  readonly line: readonly string[];
  /** The two ends of a comment that may be longer. */
  readonly block?: readonly [begin: string, end: string];
  readonly quotes: string;
  /** What a backtick begins: a text with code in it, or one that is taken as it stands. */
  readonly tick?: "template" | "raw";
  /** Whether three quotes begin a text of many lines. */
  readonly triple?: boolean;
  /** Whether a single quote only holds one sign, as in C, and may stand alone, as in Rust. */
  readonly short?: boolean;
  readonly regex?: boolean;
  readonly keys: ReadonlySet<string>;
  /** Whether key words may be written in capitals. */
  readonly fold?: boolean;
}

/** Text that is written for people. `bare` text has no marks of its own. */
export interface Prose {
  readonly prose: true;
  readonly bare?: true;
}

const setOf = (words: string): ReadonlySet<string> => new Set(words.split(" "));

const CURLY: Grammar = {
  line: ["//"],
  block: ["/*", "*/"],
  quotes: "\"'",
  keys: setOf(
    "abstract any as async await bool boolean break case catch char class const constexpr continue debugger declare default defer delete do double else enum export extends extern false final finally float fn for from func function get go goto if impl implements import in inline instanceof int interface is keyof let long loop match mod module move mut namespace native new nil null nullptr number of operator override package private protected pub public range readonly ref return satisfies sealed select set short signed sizeof static string struct super switch template this throw throws trait true try type typedef typeof undefined union unknown unsafe unsigned use using var virtual void volatile where while with yield",
  ),
};
const SCRIPT: Grammar = {
  line: ["#"],
  quotes: "\"'",
  keys: setOf(
    "alias and as assert async await begin break case class continue def del do done elif else elsif end ensure esac except export False fi finally for from function global if import in is lambda local match module next nil None nonlocal not or pass raise redo require rescue retry return self then True try undef unless until when while with yield",
  ),
};
const TEXT: Prose = { prose: true, bare: true };

/** Every family with the ends of the names of its files. */
const FAMILIES: readonly (readonly [ends: string, Grammar | Prose])[] = [
  [
    "js mjs cjs jsx ts mts cts tsx vue svelte astro",
    { ...CURLY, tick: "template", regex: true },
  ],
  [
    "c h cc cpp cxx hpp hh cs java kt kts swift rs scala dart m mm php glsl frag vert wgsl proto zig groovy gradle",
    { ...CURLY, short: true },
  ],
  ["go", { ...CURLY, tick: "raw", short: true }],
  ["css", { ...CURLY, line: [], keys: setOf("important") }],
  ["scss less", { ...CURLY, keys: setOf("important") }],
  ["py pyi rb pl r jl ex exs", { ...SCRIPT, triple: true }],
  ["sh bash zsh fish mk dockerfile ps1", SCRIPT],
  [
    "yml yaml toml ini cfg conf env properties tf nix",
    { ...SCRIPT, keys: setOf("true false null yes no on off") },
  ],
  [
    "json jsonc webmanifest",
    { line: [], quotes: '"', keys: setOf("true false null") },
  ],
  [
    "sql lua hs elm",
    {
      line: ["--"],
      block: ["/*", "*/"],
      quotes: "'\"",
      keys: setOf(
        "select from where insert into update delete create table index view join left right inner outer on as and or not null primary key references group by order having limit values set default unique alter add drop",
      ),
      fold: true,
    },
  ],
  [
    "html htm xml svg",
    { line: [], block: ["<!--", "-->"], quotes: '"', keys: new Set() },
  ],
  ["md mdx markdown rst", { prose: true }],
];

const BY_END = new Map(
  FAMILIES.flatMap(([ends, grammar]) =>
    ends.split(" ").map((end) => [end, grammar] as const),
  ),
);
const SCRIPT_NAMES = /^(makefile|dockerfile|gemfile|rakefile|justfile)/;

export function grammarOf(path: string): Grammar | Prose {
  const name = path.slice(path.lastIndexOf("/") + 1).toLowerCase();
  const known = BY_END.get(name.slice(name.lastIndexOf(".") + 1));
  return known ?? (SCRIPT_NAMES.test(name) ? SCRIPT : TEXT);
}
