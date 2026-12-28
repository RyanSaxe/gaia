// Puts the open questions of a plan into requests for Jev, and reads his answers.
// Supports the Coherent Multi-Stage Dialogue (`mode: "coherent"`, default) where
// Jev first establishes a cohesive World Vision from the Architectural Brief,
// then directs every District & Landmark together, then refines Hero Buildings,
// while minor flora/company props are settled deterministically by each district's
// ecological kit.

import {
  type ArchitecturalBrief,
  type CodeGraph,
  type JevAnswer,
  type JevQuestion,
  type JevRequest,
  type JevResponse,
} from "@gaia/schema";
import type { Catalog, Leaning } from "./blocks.ts";
import { worldBriefOf } from "./brief.ts";
import { compose } from "./compose.ts";
import { ASKED_IN, type Question, type Round } from "./judge.ts";
import type { Memory } from "./memory.ts";
import { modelOf } from "./model.ts";
import { heldIn } from "./numbers.ts";
import { outskirtsOf } from "./outskirts.ts";
import { type Says, familyOf, judgeBy } from "./said.ts";
import { describeVision, visionOf } from "./vision.ts";

const MODEL = "typesafe/jev-1.13";
/**
 * Maximum questions per request in single-file or small-batch rounds.
 */
const MOST = 24;
/**
 * Hero plot rounds (`grounds`) pack up to twelve sibling files/folders into one
 * request so hero plot decisions share district context without 1-question-per-request overhead.
 */
const FILES_IN_GROUNDS = 12;
const MOST_IN_GROUNDS = 24;
/**
 * Later rounds (`places`, `company`, `looks`) pack up to four files into one
 * request and hoist repeated `given` notes into `state.notes`, keeping every
 * option's full description on each question.
 */
const FILES_IN_LATER = 4;
const MOST_IN_LATER = 48;
/** All regions share a request, because they have to differ from each other. A project with so many that they would not fit has several, and each tells of all. */
const REGIONS = "regions";
const VISION = "vision";
const LANDMARKS = "landmarks";
const MOST_OF_REGIONS = 126;
const MOST_OF_LANDMARKS = 96;
const WORLD =
  "Every piece of code in a project stands as one thing in a painted country, and shows by what it is what the code is like.";

/** Questions that belong to Hero Buildings & Landmarks in Coherent Multi-Stage Dialogue. */
const HERO_LOOK_PREFIXES = [
  "landmark.",
  "home.",
  "working.",
  "civic.",
  "waterfront.",
] as const;

const isHeroLook = (name: string): boolean =>
  HERO_LOOK_PREFIXES.some((prefix) => name.startsWith(prefix));

const numOf = (v: unknown): number => (typeof v === "number" ? v : 0);

const isNotablePlot = (rests: Question["rests"]): boolean =>
  rests.of === "directory" ||
  numOf(rests.length) >= 2 ||
  numOf(rests.usedBy) >= 2 ||
  numOf(rests.uses) >= 2;

const isHeroPlot = ({ name, options, rests }: Question): boolean =>
  name === "stands.plot" &&
  ("home" in options || "working" in options || "civic" in options) &&
  isNotablePlot(rests);

/** Whether a question is asked of Jev in Coherent Multi-Stage mode (high-leverage macro + hero architecture only). */
export function isCoherentQuestion(q: Question): boolean {
  if (q.round === ASKED_IN.vision || q.round === ASKED_IN.regions) return true;
  if (q.round === ASKED_IN.grounds) return isHeroPlot(q);
  if (q.round === ASKED_IN.looks) return isHeroLook(q.name);
  return false;
}

/** A question nobody has answered yet, with the key its answer will have. */
interface Open extends Question {
  readonly key: string;
}

/** A request, and what each of its questions stands for. */
export interface Asked {
  readonly request: JevRequest;
  readonly questions: Readonly<Record<string, AskedQuestion>>;
}
interface AskedQuestion {
  readonly key: string;
  readonly options: readonly string[];
}

/** Whatever is asked together, so its parts can be told apart: world vision alone, all regions with their hearts, all landmarks together, or a file with its definitions. */
const placeOf = ({ about, name, round }: Question): string => {
  if (round === ASKED_IN.vision || about.startsWith("world:")) return VISION;
  if (about.startsWith("region:") || name === "stands.heart") return REGIONS;
  if (round === ASKED_IN.looks && name.startsWith("landmark.")) {
    return LANDMARKS;
  }
  return familyOf(about);
};

function notesOf(questions: readonly Open[]): {
  readonly notes: Record<string, string>;
  readonly instructionsFor: (name: string, question: Open) => string;
} {
  const counts = new Map<string, number>();
  for (const { given } of questions) {
    if (given !== undefined) counts.set(given, (counts.get(given) ?? 0) + 1);
  }
  const names = new Map<string, string>();
  const notes: Record<string, string> = {};
  const noteOf = (text: string): string => {
    const own = `note ${names.size + 1}`;
    const id = heldIn(names, text, () => own);
    notes[id] = text;
    return id;
  };
  return {
    notes,
    instructionsFor: (name, { given, ask }): string => {
      if (given === undefined) return `About ${name}. ${ask}`;
      if ((counts.get(given) ?? 0) > 1) {
        return `About ${name} (${noteOf(given)}). ${ask}`;
      }
      return `About ${name}. ${given} ${ask}`;
    },
  };
}

interface RequestOptions {
  readonly place: string;
  readonly all: readonly Open[];
  readonly vision?: Readonly<Record<string, string>> | undefined;
}

const LANDMARK_DIVERSITY_NOTE =
  "All district landmarks are shown together. Vary landmark forms (tower, mill, keep, arcade, hall, bridge, tree), stone, and roof across districts so each district has a distinct silhouette that matches its actual subsystem role. Avoid defaulting root or hub districts to `hall` across every project: use `keep` for foundational libraries/engines, `tower` for CLIs/watchers/search/validators, `mill` for pipelines/builders/crawlers/renderers, `arcade` for sibling components/ops/modules/directories, `hall` specifically for interactive app shells, `bridge` for waterfront connectors, and `tree` for deep rooted archives or living content.";

function sortForPlace(place: string): string {
  if (place === REGIONS) return "region";
  if (place === LANDMARKS) return "landmark";
  return "thing";
}

function requestFor(
  questions: readonly Open[],
  { place, all, vision }: RequestOptions,
): Asked {
  const names = new Map<string, string>();
  const things: Record<string, unknown> = {};
  const asks: Record<string, JevQuestion> = {};
  const asked: Record<string, AskedQuestion> = {};
  const sort = sortForPlace(place);
  let itemCount = 0;
  const nameOf = (about: string, told: Question["told"]): string => {
    const isWorld = about.startsWith("world:");
    const worldName =
      about === "world:outskirts" ? "world outskirts" : "whole world";
    const key = `${isWorld ? worldName : sort}:${JSON.stringify(told)}`;
    const name = heldIn(names, key, () =>
      isWorld ? worldName : `${sort} ${++itemCount}`,
    );
    things[name] = told;
    return name;
  };
  if (place === REGIONS || place === LANDMARKS) {
    for (const { about, told } of all) nameOf(about, told);
  }
  const { notes, instructionsFor } = notesOf(questions);
  if (place === LANDMARKS) {
    notes["landmark diversity"] = LANDMARK_DIVERSITY_NOTE;
  }
  for (const [i, question] of questions.entries()) {
    const { about, key, options, told } = question;
    const name = nameOf(about, told);
    const id = `q${i + 1}`;
    asks[id] = {
      type: "choice",
      instructions: instructionsFor(name, question),
      criteria: options,
    };
    asked[id] = { key, options: Object.keys(options) };
  }
  const state: Record<string, unknown> = { world: WORLD };
  if (vision !== undefined && place !== VISION) state.vision = vision;
  if (Object.keys(notes).length > 0) state.notes = notes;
  state.things = things;
  return {
    request: { model: MODEL, state, questions: asks },
    questions: asked,
  };
}

const chunksOf = <T>(items: readonly T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, i) =>
    items.slice(i * size, (i + 1) * size),
  );

function packPlaces(
  places: readonly (readonly Open[])[],
  maxFiles: number,
  maxQuestions: number,
): Open[][] {
  const batches: Open[][] = [];
  let current: Open[] = [];
  let files = 0;
  const flush = (): void => {
    if (current.length === 0) return;
    batches.push(current);
    current = [];
    files = 0;
  };
  for (const list of places) {
    if (list.length > maxQuestions) {
      flush();
      batches.push(...chunksOf(list, maxQuestions));
      continue;
    }
    if (files >= maxFiles || current.length + list.length > maxQuestions) {
      flush();
    }
    current.push(...list);
    files++;
  }
  flush();
  return batches;
}

function takeGrouped(
  places: Map<string, Open[]>,
  key: string,
  maxSize: number,
  vision: Readonly<Record<string, string>> | undefined,
): Asked[] {
  const group = places.get(key);
  if (group === undefined) return [];
  places.delete(key);
  return chunksOf(group, maxSize).map((batch) =>
    requestFor(batch, { place: key, all: group, vision }),
  );
}

function requestsForRound(
  round: Round,
  inRound: readonly Open[],
  vision?: Readonly<Record<string, string>>,
): Asked[] {
  const places = new Map<string, Open[]>();
  for (const q of inRound) heldIn(places, placeOf(q), () => []).push(q);

  const asked: Asked[] = [
    ...takeGrouped(places, VISION, MOST_OF_REGIONS, undefined),
    ...takeGrouped(places, REGIONS, MOST_OF_REGIONS, vision),
    ...takeGrouped(places, LANDMARKS, MOST_OF_LANDMARKS, vision),
  ];

  const [maxFiles, maxQuestions] =
    round === ASKED_IN.grounds
      ? [FILES_IN_GROUNDS, MOST_IN_GROUNDS]
      : [FILES_IN_LATER, MOST_IN_LATER];

  if (round < ASKED_IN.places && round !== ASKED_IN.grounds) {
    for (const [place, all] of places) {
      for (const batch of chunksOf(all, MOST)) {
        asked.push(requestFor(batch, { place, all, vision }));
      }
    }
    return asked;
  }

  for (const batch of packPlaces(
    [...places.values()],
    maxFiles,
    maxQuestions,
  )) {
    asked.push(requestFor(batch, { place: "", all: batch, vision }));
  }
  return asked;
}

function requestsFor(
  questions: readonly Open[],
  vision?: Readonly<Record<string, string>>,
): Asked[] {
  const byRound = new Map<Round, Open[]>();
  for (const q of questions) heldIn(byRound, q.round, () => []).push(q);
  const asked: Asked[] = [];
  const rounds = [...byRound.keys()].toSorted((a, b) => a - b);
  for (const round of rounds) {
    const inRound = byRound.get(round) ?? [];
    asked.push(...requestsForRound(round, inRound, vision));
  }
  return asked;
}

/** The first round that is asked for only after all of a round, where laying out the world for that round alone may end. */
const AFTER: Readonly<Record<Round, number>> = {
  [ASKED_IN.vision]: ASKED_IN.regions,
  [ASKED_IN.regions]: ASKED_IN.grounds,
  [ASKED_IN.grounds]: ASKED_IN.places,
  [ASKED_IN.places]: ASKED_IN.company,
  [ASKED_IN.company]: ASKED_IN.looks,
  [ASKED_IN.looks]: Infinity,
};

/** Ends the laying out of a world of which enough is known. */
class Enough extends Error {}

export type AskingMode = "coherent" | "full";

export interface Asking {
  readonly graph: CodeGraph;
  readonly catalog: Catalog;
  readonly says: Says;
  /** What is remembered of the world. What it settles is not asked again. */
  readonly memory?: Memory | undefined;
  /** Optional deterministic Rust `project.brief` payload enriching Stage 0/1 prompts and stand-in evidence. */
  readonly brief?: ArchitecturalBrief | undefined;
  /** The keys of questions that are not to be asked, such as those that failed. */
  readonly without: ReadonlySet<string>;
  /**
   * `"coherent"` (default): multi-stage World Vision -> Districts & Landmarks -> Hero Buildings
   * dialogue, resolving minor flora/company props deterministically via each district's kit.
   * `"full"`: asks Jev every question across all rounds.
   */
  readonly mode?: AskingMode;
}

function visionContextOf(
  graph: CodeGraph,
  says: Says,
  engineBrief?: ArchitecturalBrief,
): Readonly<Record<string, string>> {
  const model = modelOf(graph);
  const brief = worldBriefOf(graph, model, engineBrief);
  const judge = judgeBy(graph, says);
  return describeVision(
    visionOf(model, brief, judge, engineBrief),
    outskirtsOf(model, judge, brief, engineBrief),
  );
}

/** The requests of the first round in which anything is still open. */
export function nextRound(asking: Asking): Asked[] {
  const {
    graph,
    catalog,
    says,
    memory,
    brief,
    without,
    mode = "coherent",
  } = asking;
  const open = new Map<string, Open>();
  let first: Round | undefined;
  const judge = judgeBy(graph, says, (key, question) => {
    if (mode === "coherent" && !isCoherentQuestion(question)) return;
    const { round } = question;
    if (first !== undefined && round >= AFTER[first]) throw new Enough();
    if (without.has(key)) return;
    open.set(key, { ...question, key });
    if (first === undefined || round < first) first = round;
  });
  try {
    compose(graph, catalog, judge, memory, brief);
  } catch (error) {
    if (!(error instanceof Enough)) throw error;
  }
  const list = [...open.values()].filter((q) => q.round === first);
  if (list.length === 0) return [];
  const vision =
    first !== undefined && first > ASKED_IN.vision
      ? visionContextOf(graph, says, brief)
      : undefined;
  return requestsFor(list, vision);
}

/** How far a world is judged. */
export interface Judged {
  /** The answers that it rests on, which are those of its own code. */
  readonly used: Says;
  /** Requests for all that is open, as far as can be told while it is. */
  readonly open: readonly Asked[];
}

export function judgedSoFar({
  graph,
  catalog,
  says,
  memory,
  brief,
  mode = "coherent",
}: Omit<Asking, "without">): Judged {
  const open = new Map<string, Open>();
  const used: Record<string, Leaning> = {};
  const judge = judgeBy(
    graph,
    says,
    (key, question) => {
      if (mode === "coherent" && !isCoherentQuestion(question)) return;
      open.set(key, { ...question, key });
    },
    (key, said) => {
      used[key] = said;
    },
  );
  compose(graph, catalog, judge, memory, brief);
  const vision = visionContextOf(graph, says, brief);
  return { used, open: requestsFor([...open.values()], vision) };
}

function leaningIn(
  answer: JevAnswer | undefined,
  options: AskedQuestion["options"],
): Leaning | undefined {
  if (answer?.type !== "choice") return undefined;
  const said = Object.entries(answer.probabilities);
  const isSound =
    said.some(([, p]) => p > 0) &&
    said.every(
      ([name, p]) => options.includes(name) && Number.isFinite(p) && p >= 0,
    );
  if (!isSound) return undefined;
  return Object.fromEntries(said.filter(([, p]) => p > 0));
}

/** Reads the answers to a request. One that is none of what was offered is left out. */
export function saysOf({ questions }: Asked, response: JevResponse): Says {
  const says: Record<string, Leaning> = {};
  for (const [id, { key, options }] of Object.entries(questions)) {
    const said = leaningIn(response.answers[id], options);
    if (said !== undefined) says[key] = said;
  }
  return says;
}
