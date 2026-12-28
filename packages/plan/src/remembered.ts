// Reads a memory in the names that the code has now, so what was renamed or moved is
// still known.

import type { CodeGraph } from "@gaia/schema";
import type { Seat } from "./blocks.ts";
import type { ChosenBefore } from "./choices.ts";
import {
  MEMORY_VERSION,
  type Memory,
  type More,
  type StandKept,
  freshLineage,
} from "./memory.ts";
import { parentOf } from "./model.ts";
import { byText, heldIn, mostOf } from "./numbers.ts";
import { OUTSKIRTS_ABOUT } from "./outskirts.ts";
import { DISTRICT_KIT, VISION_ABOUT } from "./vision.ts";

/** Where something stood, and as what. */
export interface Stood extends Omit<More, "guessed"> {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  readonly turn: number;
  readonly is: string;
  readonly seat: Seat;
}

/** A memory without its short forms. */
export interface Remembered extends Omit<
  Memory,
  "version" | "project" | "looks" | "places"
> {
  /** In the order in which things were set down. */
  readonly places: readonly Stood[];
  readonly at: ReadonlyMap<string, Stood>;
  readonly chosen: ReadonlyMap<string, ChosenBefore>;
}

const DIR = "dir:";
const FILE = "file:";

/** The folders over a file that its new place no longer shares with the old one, each with the one that took its place. */
function foldersMoved(was: string, is: string): [string, string][] {
  const moved: [string, string][] = [];
  let from = parentOf(was);
  let to = parentOf(is);
  while (from !== "" && to !== "" && from !== to) {
    moved.push([DIR + from, DIR + to]);
    from = parentOf(from);
    to = parentOf(to);
  }
  return moved;
}

/** Where folders went that are gone and that the engine has not matched, such as one that holds only other folders: to wherever most of their files did. */
function foldersNow(
  files: ReadonlyMap<string, string>,
  here: ReadonlySet<string>,
  had: ReadonlySet<string>,
): ReadonlyMap<string, string> {
  const went = new Map<string, Map<string, number>>();
  const moves = [...files]
    .filter(([was]) => was.startsWith(FILE))
    .flatMap(([was, is]) =>
      foldersMoved(was.slice(FILE.length), is.slice(FILE.length)),
    )
    .filter(([from, to]) => !here.has(from) && !had.has(to));
  for (const [from, to] of moves) {
    const counts = heldIn(went, from, () => new Map<string, number>());
    counts.set(to, (counts.get(to) ?? 0) + 1);
  }
  const now = new Map<string, string>();
  const taken = new Set<string>();
  for (const [from, counts] of [...went].toSorted(([a], [b]) => byText(a, b))) {
    const [to] = mostOf([...counts], ([, moved]) => moved);
    if (taken.has(to)) continue;
    taken.add(to);
    now.set(from, to);
  }
  return now;
}

/** What each remembered id is called now, where that is something else. `places` are the ids there were, with their lineage. */
function namesNow(
  graph: CodeGraph,
  places: readonly { readonly id: string; readonly lineage: string }[],
): ReadonlyMap<string, string> {
  const here = new Set(graph.nodes.map((n) => n.id));
  const had = new Set(places.map((p) => p.id));
  const before = new Map(places.map((p) => [p.lineage, p.id]));
  const now = new Map<string, string>();
  for (const { id, lineage } of graph.nodes) {
    const was = before.get(lineage);
    if (was !== undefined && was !== id) now.set(was, id);
  }
  for (const [from, to] of foldersNow(now, here, had)) {
    if (!now.has(from)) now.set(from, to);
  }
  return now;
}
/** The parts of an entity's id: the file that holds a definition, and its name there. */
const defId = (file: string, name: string): string =>
  `def:${file.slice(FILE.length)}#${name}`;

function stoodIn(memory: Memory): Stood[] {
  const { looks, places } = memory;
  const standing = (
    id: string,
    [x, z, turn, look, more]: StandKept,
    keeper?: string,
  ): Stood => {
    const { is, seat } = looks[look] as (typeof looks)[number];
    const home = more?.keeper ?? (seat === "garden" ? keeper : undefined);
    return {
      ...more,
      id,
      x,
      z,
      turn,
      is,
      seat,
      ...(home === undefined ? {} : { keeper: home }),
    };
  };
  return places.flatMap(({ id, at, holds }) => [
    standing(id, at),
    ...holds.map(([name, ...stand]) => standing(defId(id, name), stand, id)),
  ]);
}

const regionChoiceKey = (name: string): string =>
  name in DISTRICT_KIT ? `district.${name}` : `region.${name}`;

/** Every choice in a memory, by whom it is about. */
function chosenIn(memory: Memory): Map<string, ChosenBefore> {
  const { looks, places, regions } = memory;
  const byLook = looks.map(({ is, seat, chosen, guessed }) => ({
    options: {
      [`stands.${seat}`]: is,
      ...Object.fromEntries(
        Object.entries(chosen).map(([name, option]) => [
          `${is}.${name}`,
          option,
        ]),
      ),
    },
    guessed: new Set(
      guessed.map((name) =>
        name === "stands" ? `stands.${seat}` : `${is}.${name}`,
      ),
    ),
  }));
  const all = new Map<string, ChosenBefore>();
  for (const { id, at, gathering, holds } of places) {
    const look = byLook[at[3]] as (typeof byLook)[number];
    const { plot, guessed = [] } = at[4] ?? {};
    all.set(id, {
      options: {
        ...look.options,
        ...(gathering === undefined ? {} : { [GATHERS]: gathering }),
        ...(plot === undefined ? {} : { [ON_PLOT]: plot }),
      },
      guessed: new Set([...look.guessed, ...guessed]),
    });
    for (const [name, , , , of] of holds) {
      all.set(defId(id, name), byLook[of] as (typeof byLook)[number]);
    }
  }
  for (const { key, palette, chosen, guessed } of regions) {
    all.set(`region:${key}`, {
      options: Object.fromEntries(
        Object.entries({ ...chosen, palette }).map(([name, option]) => [
          regionChoiceKey(name),
          option,
        ]),
      ),
      guessed: new Set(guessed.map(regionChoiceKey)),
    });
  }
  if (memory.outskirts !== undefined) {
    const { chosen, guessed } = memory.outskirts;
    all.set(OUTSKIRTS_ABOUT, {
      options: Object.fromEntries(
        Object.entries(chosen).map(([name, option]) => [
          `outskirts.${name}`,
          option,
        ]),
      ),
      guessed: new Set(guessed.map((name) => `outskirts.${name}`)),
    });
  }
  if (memory.vision !== undefined) {
    const { chosen, guessed } = memory.vision;
    all.set(VISION_ABOUT, {
      options: Object.fromEntries(
        Object.entries(chosen).map(([name, option]) => [
          `vision.${name}`,
          option,
        ]),
      ),
      guessed: new Set(guessed.map((name) => `vision.${name}`)),
    });
  }
  return all;
}

/** The name of the question how a place gathers. */
export const GATHERS = "place.gathering";
/** The name of the question what stands on ground of its own. */
export const ON_PLOT = "stands.plot";

/** What a graph's code finds of itself in a memory. */
export function rememberedBy(graph: CodeGraph, memory: Memory): Remembered {
  const stood = stoodIn(memory).map((p) => ({
    ...p,
    lineage: p.lineage ?? freshLineage(p.id),
  }));
  const now = namesNow(graph, stood);
  // A name may go to other code. What had it and is no longer there must not be taken for that.
  const given = new Set(now.values());
  const id = (was: string): string =>
    now.get(was) ?? (given.has(was) ? `gone:${was}` : was);
  const plotId = (was: string): string =>
    was.startsWith("lot:")
      ? id(was.replace(/^lot:/, DIR)).replace(/^dir:/, "lot:")
      : id(was);
  const places = stood.map((p): Stood => {
    const is = id(p.id);
    const isRenamed = is !== p.id;
    return {
      ...p,
      id: is,
      ...(isRenamed ? { born: p.born ?? p.id } : {}),
      ...(p.keeper === undefined ? {} : { keeper: id(p.keeper) }),
    };
  });
  const { size, drawn, step, n, outskirts, hamlets, waters, streams } = memory;
  return {
    size,
    drawn,
    step,
    n,
    ...(outskirts === undefined ? {} : { outskirts }),
    hamlets,
    waters,
    streams,
    regions: memory.regions.map((r) => ({
      ...r,
      directory: id(DIR + r.directory).slice(DIR.length),
      lead: id(r.lead),
    })),
    plots: memory.plots.map((p) => ({ ...p, id: plotId(p.id) })),
    ways: memory.ways.map((w) => ({ ...w, from: id(w.from), to: id(w.to) })),
    joined: memory.joined.map(([a, b]) => [id(a), id(b)]),
    places,
    at: new Map(places.map((p) => [p.id, p])),
    chosen: new Map(
      [...chosenIn(memory)].map(([about, chosen]) => [id(about), chosen]),
    ),
  };
}

const LISTS = [
  "regions",
  "hamlets",
  "plots",
  "waters",
  "streams",
  "ways",
  "joined",
  "looks",
  "places",
] as const satisfies readonly (keyof Memory)[];
const NUMBERS = [
  "size",
  "drawn",
  "step",
  "n",
] as const satisfies readonly (keyof Memory)[];

/** Reads what lay in a file as the memory of a project, or gives nothing where it is none, another project's or of another version. */
export function memoryFrom(
  value: unknown,
  projectId: string,
): Memory | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const memory = value as Partial<Record<keyof Memory, unknown>>;
  const isWhole =
    memory.version === MEMORY_VERSION &&
    memory.project === projectId &&
    LISTS.every((name) => Array.isArray(memory[name])) &&
    NUMBERS.every((name) => Number.isFinite(memory[name]));
  return isWhole ? (value as Memory) : undefined;
}
