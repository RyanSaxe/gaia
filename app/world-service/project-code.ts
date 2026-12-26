// The code of a project as the board and the search of the painted world need it:
// every text with what the graph knows of it. The page gets it as bytes and hands
// them to a worker, so a large project costs the page nothing.

import type {
  CodeGraph,
  DefNode,
  EngineClient,
  FileNode,
  GraphNode,
} from "@gaia/schema";

export interface CodeFile {
  readonly path: string;
  /** Lines end with "\n", and the last one has no end. Null for a file that is no text. */
  readonly text: string | null;
  /** How much the project rests on it, for the order in which things are found. */
  readonly weight: number;
  readonly quality: number | null;
  readonly importance: number | null;
}

export interface CodeDefinition {
  /** The number of its file. */
  readonly file: number;
  /** Its name with those of all that it lies in, as in `Queue.push`. */
  readonly name: string;
  /** What its ID in the graph says after its file. Two of one name differ in it. */
  readonly key: string;
  readonly role: string;
  /** Its first and its last line, from 1. */
  readonly line: number;
  readonly end: number;
  readonly weight: number;
  readonly quality: number | null;
  readonly importance: number | null;
  /** The concepts in which it is weak, and rarely so in this project. */
  readonly low: readonly Concept[];
}

/** One side of a quality, such as readability, and its score from 0 to 1. More is always better. */
export interface Concept {
  readonly name: string;
  readonly score: number;
}

/** A place where the code leads to another. */
export interface CodeLink {
  readonly file: number;
  readonly line: number;
  /** The name that leads there, or null where the whole file is meant. */
  readonly name: string | null;
  readonly to: number;
  readonly toLine: number;
}

export interface ProjectCode {
  readonly files: readonly CodeFile[];
  readonly definitions: readonly CodeDefinition[];
  readonly links: readonly CodeLink[];
}

/** Whoever imports a folder gets this file of it. */
const DOORS = ["__init__.py", "__init__.pyi"];

/** A concept is named if it is this low, among this share of the lowest, and at most so many. */
const LOW = { score: 0.5, share: 0.1, most: 3 } as const;

type Concepts = Readonly<Record<string, number | null>>;

const lastPart = (name: string): string =>
  name.slice(name.lastIndexOf(".") + 1);
const rounded = (weight: number): number => Number(weight.toFixed(3));

/** Gives for one definition the concepts that are low by themselves and among the lowest of the project, the rarest first. What nearly all share says nothing about one. */
function standsOut(all: readonly Concepts[]): (one: Concepts) => Concept[] {
  const scores = new Map<string, number[]>();
  for (const [name, score] of all.flatMap((c) => Object.entries(c))) {
    if (score === null) continue;
    const known = scores.get(name);
    if (known === undefined) scores.set(name, [score]);
    else known.push(score);
  }
  const shareUpTo = (name: string, score: number): number => {
    const list = scores.get(name) ?? [];
    return list.filter((s) => s <= score).length / list.length;
  };
  return (one) =>
    Object.entries(one)
      .flatMap(([name, score]) =>
        score === null || score > LOW.score
          ? []
          : [{ name, score, share: shareUpTo(name, score) }],
      )
      .filter(({ share }) => share <= LOW.share)
      .toSorted((a, b) => a.share - b.share)
      .slice(0, LOW.most)
      .map(({ name, score }) => ({ name, score }));
}

/** The text as the board shows it. */
const plainText = (text: string): string =>
  text.replaceAll("\r\n", "\n").replace(/\n$/, "");

/** Where in the files the graph's nodes lie. */
class Whereabouts {
  readonly files: readonly FileNode[];
  readonly #numbers: ReadonlyMap<string, number>;
  readonly #nodes: ReadonlyMap<string, GraphNode>;

  constructor({ nodes }: CodeGraph) {
    this.files = nodes.filter((n) => n.kind === "file");
    this.#numbers = new Map(this.files.map((n, i) => [n.id, i]));
    this.#nodes = new Map(nodes.map((n) => [n.id, n]));
  }

  node(id: string): GraphNode | undefined {
    return this.#nodes.get(id);
  }
  fileOf(node: GraphNode): number | undefined {
    if (node.kind === "def") return this.#numbers.get(node.file);
    if (node.kind === "file") return this.#numbers.get(node.id);
    if (node.kind === "block") return undefined;
    const doors = DOORS.map((door) =>
      this.#numbers.get(
        `file:${node.path === "" ? "" : `${node.path}/`}${door}`,
      ),
    );
    return doors.find((door) => door !== undefined);
  }
}

function linksIn(graph: CodeGraph, where: Whereabouts): CodeLink[] {
  return graph.edges.flatMap(({ from, to, at }): CodeLink[] => {
    const [source, target] = [where.node(from), where.node(to)];
    if (source === undefined || target === undefined || at === undefined) {
      return [];
    }
    // A folder has no line that could lead anywhere, even if it has a door.
    const file = source.kind === "dir" ? undefined : where.fileOf(source);
    const goal = where.fileOf(target);
    if (file === undefined || goal === undefined) return [];
    const isNamed = target.kind === "def";
    return [
      {
        file,
        line: at.start,
        name: isNamed ? lastPart(target.name) : null,
        to: goal,
        toLine: isNamed ? target.span.start : 1,
      },
    ];
  });
}

/** Names a file, or a line of it. */
const placeOf = (file: number, line?: number): string =>
  line === undefined ? `${file}` : `${file}:${line}`;

/** How much others lead to a place says that it matters, also where nothing has been judged. */
function trafficOf(
  links: readonly CodeLink[],
): (file: number, line?: number) => number {
  const count = new Map<string, number>();
  for (const { file, to, toLine } of links) {
    if (file === to) continue;
    for (const place of [placeOf(to), placeOf(to, toLine)]) {
      count.set(place, (count.get(place) ?? 0) + 1);
    }
  }
  return (file, line) =>
    Math.min(0.6, Math.log2(1 + (count.get(placeOf(file, line)) ?? 0)) * 0.08);
}

const conceptsOf = (n: DefNode): Concepts => n.judged?.value?.concepts ?? {};

/** `texts` holds the text of every file by its path, or null where it is none. */
export function projectCode(
  graph: CodeGraph,
  texts: Readonly<Record<string, string | null>>,
): ProjectCode {
  const where = new Whereabouts(graph);
  const links = linksIn(graph, where);
  const traffic = trafficOf(links);
  const definitions = graph.nodes.filter((n): n is DefNode => n.kind === "def");
  const lowOf = standsOut(definitions.map(conceptsOf));
  return {
    files: where.files.map((node, i): CodeFile => {
      const text = texts[node.path];
      if (text === undefined) throw new Error(`${node.path} has no text.`);
      const { importance = null, quality = null } = node.judged?.value ?? {};
      return {
        path: node.path,
        text: text === null ? null : plainText(text),
        weight: rounded((importance ?? 0.3) + traffic(i) * 0.5),
        quality,
        importance,
      };
    }),
    definitions: definitions.flatMap((node): CodeDefinition[] => {
      const file = where.fileOf(node);
      if (file === undefined) return [];
      const { importance = null, quality = null } = node.judged?.value ?? {};
      const { start, end } = node.span;
      return [
        {
          file,
          name: node.name,
          key: node.id.slice(`def:${where.files[file]?.path}#`.length),
          role: node.role,
          line: start,
          end,
          weight: rounded((importance ?? 0.2) + traffic(file, start)),
          quality,
          importance,
          low: lowOf(conceptsOf(node)),
        },
      ];
    }),
    links,
  };
}

/** The text of every file of a graph, as it is in the commit the graph was built from. */
export async function textsOf(
  engine: EngineClient,
  root: string,
  { commit }: CodeGraph,
): Promise<Readonly<Record<string, string | null>>> {
  const { texts } = await engine.call(
    "project.texts",
    commit === undefined ? { root } : { root, commit },
  );
  if (texts === null) throw new Error(`${root} has no files at ${commit}.`);
  return texts;
}

/** The bytes that the page hands to its worker, and what the worker makes of them. */
export const packCode = (code: ProjectCode): Uint8Array =>
  new TextEncoder().encode(JSON.stringify(code));
export const unpackCode = (bytes: Uint8Array): ProjectCode =>
  JSON.parse(new TextDecoder().decode(bytes)) as ProjectCode;
