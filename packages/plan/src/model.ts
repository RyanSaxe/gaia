// Reads the engine's code graph into the few facts the composer uses. What has not
// been judged gets a stand-in from structure.

import { clamp } from "@gaia/numbers";
import type { CodeGraph, GraphEdge, GraphNode } from "@gaia/schema";
import {
  type Facts,
  type Told,
  UNKNOWN_LANGUAGE,
  definitionFacts,
  isTest,
  wholeFacts,
} from "./facts.ts";
import { evidenceOf } from "./ideas.ts";
import { byText, heldIn, known, sumOf } from "./numbers.ts";
import { type Seeds, chanceOf, seedOf, seedsOf } from "./seeds.ts";
import type { Entity } from "./world.ts";

export interface Coded {
  readonly entity: Entity;
  readonly facts: Facts;
}
/** How often a file was changed at all, and in the last two weeks. */
export interface History {
  readonly commits: number;
  readonly recent: number;
}
export interface CodeFile extends Coded {
  readonly path: string;
  readonly defs: readonly Coded[];
  /** Absent in a folder without version history. */
  readonly history?: History;
}
export interface CodeDir extends Coded {
  readonly path: string;
  readonly files: readonly CodeFile[];
  readonly dirs: readonly CodeDir[];
}
export type Member = CodeDir | CodeFile;
export const isFile = (m: Member): m is CodeFile => "defs" in m;

/** Imports, calls and references between two files, counted together. */
export interface Link {
  readonly from: string;
  readonly to: string;
  readonly weight: number;
}
export interface CodeModel {
  readonly name: string;

  readonly seeds: Seeds;
  readonly root: CodeDir;
  readonly links: readonly Link[];
}

/** A call or reference says less about how two files belong together than an import does. */
const LINK_WEIGHT: Readonly<Record<GraphEdge["kind"], number>> = {
  imports: 1,
  implements: 1,
  calls: 0.35,
  references: 0.25,
};

/** How much a definition of each role matters against its file, where nobody has judged it. */
const ROLE_WEIGHT: Readonly<Record<string, number>> = {
  class: 0.95,
  struct: 0.95,
  trait: 0.9,
  interface: 0.75,
  type: 0.7,
  enum: 0.7,
  function: 0.8,
  method: 0.65,
  module: 0.8,
  element: 0.7,
  section: 0.6,
  constant: 0.45,
  property: 0.35,
  rule: 0.35,
  key: 0.3,
};

/** The quality of code that nobody has judged. A name or a length says nothing of how code is kept, so all of it stands sound and alike. */
const UNJUDGED = 0.78;
/** The importance of a folder that holds nothing but one other folder, as `src/main/java` does: there is nothing in it to call on. */
const PASSAGE = 0.05;

export const parentOf = (path: string): string =>
  path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
const baseName = (path: string): string =>
  path.slice(path.lastIndexOf("/") + 1);

type Of<K extends GraphNode["kind"]> = Extract<GraphNode, { readonly kind: K }>;
const nodesOf = <K extends GraphNode["kind"]>(
  graph: CodeGraph,
  kind: K,
): Of<K>[] => graph.nodes.filter((n): n is Of<K> => n.kind === kind);

const count = (map: Map<string, number>, key: string, by = 1): void => {
  map.set(key, (map.get(key) ?? 0) + by);
};

/** What the graph's edges say: links between files, and how often each file and definition is used and uses others. */
interface Links {
  readonly links: readonly Link[];
  readonly usedBy: ReadonlyMap<string, number>;
  readonly uses: ReadonlyMap<string, number>;
  readonly dependents: ReadonlyMap<string, number>;
  readonly dependencies: ReadonlyMap<string, number>;
}

function linksOf(graph: CodeGraph): Links {
  const fileOf = new Map<string, string>();
  for (const f of nodesOf(graph, "file")) fileOf.set(f.id, f.path);
  for (const d of nodesOf(graph, "def")) {
    fileOf.set(d.id, known(fileOf, d.file));
  }
  const between = new Map<
    string,
    { from: string; to: string; weight: number }
  >();
  const usedBy = new Map<string, number>();
  const uses = new Map<string, number>();
  for (const e of graph.edges) {
    count(uses, e.from);
    count(usedBy, e.to);
    const from = fileOf.get(e.from);
    const to = fileOf.get(e.to);
    if (from === undefined || to === undefined || from === to) continue;
    const link = heldIn(between, `${from}\n${to}`, () => ({
      from,
      to,
      weight: 0,
    }));
    link.weight += LINK_WEIGHT[e.kind];
  }
  const links = [...between.values()].toSorted(
    (a, b) => byText(a.from, b.from) || byText(a.to, b.to),
  );
  const dependents = new Map<string, number>();
  const dependencies = new Map<string, number>();
  for (const l of links) {
    count(dependents, l.to);
    count(dependencies, l.from);
  }
  return { links, usedBy, uses, dependents, dependencies };
}

type FileNode = Of<"file">;
type DefNode = Of<"def">;

/** Importance for a file nobody has judged: what depends on it, how much it holds and what its name says. `born` is the path it had first. */
function guessedImportance(
  f: FileNode,
  defs: number,
  dependents: number,
  most: number,
  born: string,
): number {
  const minor =
    isTest(f.path) ||
    /(^|[/._-])(tmp|data|license|changelog)/i.test(f.path) ||
    defs === 0;
  return clamp(
    0.2 +
      0.5 * Math.sqrt(dependents / most) +
      0.12 * Math.log10(1 + f.measures.lines / 40) +
      0.08 * (evidenceOf([f.path]).core ?? 0) +
      0.12 * (chanceOf(seedOf(born)) - 0.5) -
      (minor ? 0.22 : 0),
    0.03,
  );
}

/** An entity whose rank is still to be found, since that takes all of them. */
type Draft = { -readonly [K in keyof Entity]: Entity[K] };
type Unranked = Omit<Entity, "rank">;

type Marks = Pick<Entity, "importance" | "quality">;

/** What Jev judged of a node, and a guess for whatever he did not. */
function judgedOr(
  node: GraphNode | undefined,
  guess: Marks,
): Marks & Pick<Entity, "judged"> {
  const { importance = null, quality = null } = node?.judged?.value ?? {};
  return {
    importance: importance ?? guess.importance,
    quality: quality ?? guess.quality,
    judged: { importance, quality },
  };
}

class Reader {
  readonly drafts: Draft[] = [];
  readonly #links: Links;
  readonly #dirs: ReadonlyMap<string, Of<"dir">>;
  readonly #defsOf = new Map<string, DefNode[]>();
  readonly #mostDependents: number;
  readonly #born: ReadonlyMap<string, string>;

  constructor(
    graph: CodeGraph,
    links: Links,
    born: ReadonlyMap<string, string>,
  ) {
    this.#born = born;
    this.#links = links;
    this.#dirs = new Map(nodesOf(graph, "dir").map((d) => [d.path, d]));
    for (const d of nodesOf(graph, "def")) {
      heldIn(this.#defsOf, d.file, () => []).push(d);
    }
    this.#mostDependents = Math.max(1, ...links.dependents.values());
  }

  dirNode(path: string): Of<"dir"> | undefined {
    return this.#dirs.get(path);
  }

  add(entity: Unranked): Draft {
    const { id, ...others } = entity;
    const born = this.#born.get(id);
    const draft = {
      id,
      ...(born === undefined ? {} : { born }),
      ...others,
      rank: 0,
    };
    this.drafts.push(draft);
    return draft;
  }

  /** The quality of the nearest judged folder over a path. */
  #qualityAbove(path: string): number {
    for (let folder = path; ; folder = parentOf(folder)) {
      const quality = this.#dirs.get(folder)?.judged?.value?.quality;
      if (quality !== undefined && quality !== null) return quality;
      if (folder === "") return UNJUDGED;
    }
  }

  file(f: FileNode): CodeFile {
    const links = this.#links;
    const { path } = f;
    const directory = parentOf(path);
    const defs = this.#defsOf.get(f.id) ?? [];
    const usedBy = links.dependents.get(path) ?? 0;
    const entity = this.add({
      id: `file:${path}`,
      name: baseName(path),
      of: "file",
      file: path,
      directory,
      ...judgedOr(f, {
        importance: guessedImportance(
          f,
          defs.length,
          usedBy,
          this.#mostDependents,
          this.#born.get(f.id)?.slice("file:".length) ?? path,
        ),
        quality: this.#qualityAbove(directory),
      }),
      lines: f.measures.lines,
      role: f.language ?? UNKNOWN_LANGUAGE,
    });
    const coded = defs
      .toSorted((a, b) => byText(a.id, b.id))
      .map((d) => this.#definition(d, entity));
    const { history } = f.measures;
    return {
      entity,
      path,
      defs: coded,
      ...(history === undefined ? {} : { history }),
      facts: wholeFacts(
        {
          name: entity.name,
          path,
          of: "file",
          role: entity.role,
          lines: entity.lines,
          parts: coded.length,
          usedBy,
          uses: links.dependencies.get(path) ?? 0,
        },
        coded.map((d) => d.facts),
      ),
    };
  }

  #definition(d: DefNode, file: Draft): Coded {
    const { lines } = d.measures;
    const path = file.file as string;
    return {
      entity: this.add({
        id: d.id,
        name: d.name,
        of: "definition",
        role: d.role,
        line: d.span.start,
        file: path,
        directory: file.directory,
        lines,
        ...judgedOr(d, {
          importance: clamp(
            file.importance *
              (ROLE_WEIGHT[d.role] ?? 0.5) *
              (0.75 + 0.2 * Math.log10(1 + lines)),
            0.02,
          ),
          quality: file.quality,
        }),
      }),
      facts: definitionFacts({
        name: d.name,
        path,
        of: "definition",
        role: d.role,
        lines,
        parts: 0,
        usedBy: this.#links.usedBy.get(d.id) ?? 0,
        uses: this.#links.uses.get(d.id) ?? 0,
      }),
    };
  }
}

/** The directories and files that lie in each directory. */
interface Tree {
  readonly filesIn: ReadonlyMap<string, readonly CodeFile[]>;
  readonly dirsIn: ReadonlyMap<string, ReadonlySet<string>>;
}

function treeOf(files: readonly CodeFile[]): Tree {
  const filesIn = new Map<string, CodeFile[]>();
  const dirsIn = new Map<string, Set<string>>();
  for (const f of files) {
    const dir = parentOf(f.path);
    heldIn(filesIn, dir, () => []).push(f);
    for (let p = dir; p !== ""; p = parentOf(p)) {
      heldIn(dirsIn, parentOf(p), () => new Set()).add(p);
    }
  }
  return { filesIn, dirsIn };
}

/** A directory, and how much the weightiest thing in it matters, also where the directory itself is only passed through. */
interface Read {
  readonly dir: CodeDir;
  readonly within: number;
}

/** What the size of its members, by lines, makes of a folder that was not judged. */
export function guessedQuality(members: readonly Member[]): number {
  const weightOf = (m: Member): number => Math.max(1, m.entity.lines);
  return (
    sumOf(members, (m) => m.entity.quality * weightOf(m)) /
    Math.max(1, sumOf(members, weightOf))
  );
}

/** What a folder is called and what it is. */
function titleOf(
  path: string,
  projectName: string,
  node: Of<"dir"> | undefined,
): Pick<Told, "name"> & { readonly of: "directory" | "package" } {
  if (node?.entity !== undefined) {
    return { name: node.entity.name, of: "package" };
  }
  return { name: path === "" ? projectName : baseName(path), of: "directory" };
}

/** Whether a folder holds nothing but one more folder. */
const isPassage = (path: string, [only, ...more]: readonly Member[]): boolean =>
  path !== "" && only !== undefined && !isFile(only) && more.length === 0;

function readDir(
  path: string,
  projectName: string,
  reader: Reader,
  tree: Tree,
): Read {
  const files = tree.filesIn.get(path) ?? [];
  const below = [...(tree.dirsIn.get(path) ?? [])]
    .toSorted(byText)
    .map((dir) => readDir(dir, projectName, reader, tree));
  const dirs = below.map((r) => r.dir);
  const members: Member[] = [...files, ...dirs];
  const node = reader.dirNode(path);
  const lines = sumOf(members, (m) => m.entity.lines);
  const weightiest = Math.max(
    0,
    ...files.map((f) => f.entity.importance),
    ...below.map((r) => r.within),
  );
  const most = path === "" ? 1 : clamp(weightiest * 0.9 + 0.05);
  const { name, of } = titleOf(path, projectName, node);
  const told: Told = {
    name,
    path,
    of,
    role: of,
    lines,
    parts: members.length,
    usedBy: sumOf(members, (m) => m.facts.usedBy),
    uses: sumOf(members, (m) => m.facts.uses),
  };
  const entity = reader.add({
    id: `dir:${path}`,
    name,
    of,
    role: of,
    directory: path,
    lines,
    ...judgedOr(node, {
      importance: isPassage(path, members) ? PASSAGE : most,
      quality: guessedQuality(members),
    }),
  });
  const facts = wholeFacts(
    told,
    members.map((m) => m.facts),
  );
  return {
    dir: { path, files, dirs, facts, entity },
    within: node?.judged?.value?.importance ?? most,
  };
}

/** `born` holds the first id of whatever has been renamed since it was put in the world. */
export function modelOf(
  graph: CodeGraph,
  born: ReadonlyMap<string, string> = new Map(),
): CodeModel {
  const links = linksOf(graph);
  const reader = new Reader(graph, links, born);
  const files = nodesOf(graph, "file")
    .toSorted((a, b) => byText(a.path, b.path))
    .map((f) => reader.file(f));
  const { dir: root } = readDir("", graph.name, reader, treeOf(files));
  const { drafts } = reader;
  const ranked = drafts.toSorted(
    (a, b) =>
      a.importance - b.importance || a.lines - b.lines || byText(a.id, b.id),
  );
  for (const [i, draft] of ranked.entries()) {
    draft.rank = i / Math.max(1, ranked.length - 1);
  }
  // The engine names a repository after its first commit, so its world keeps its seeds through every later commit, rename and clone.
  return {
    name: graph.name,
    seeds: seedsOf(graph.projectId),
    root,
    links: links.links,
  };
}

/** Every directory of a model, each before those in it. */
export const dirsOf = (dir: CodeDir): CodeDir[] => [
  dir,
  ...dir.dirs.flatMap(dirsOf),
];
