// Puts the open questions of a plan into requests for Jev, and reads his answers.

import {
  type CodeGraph,
  type JevAnswer,
  type JevQuestion,
  type JevRequest,
  type JevResponse,
} from "@gaia/schema";
import type { Catalog, Leaning } from "./blocks.ts";
import { compose } from "./compose.ts";
import { ASKED_IN, type Question, type Round } from "./judge.ts";
import type { Memory } from "./memory.ts";
import { heldIn } from "./numbers.ts";
import { type Says, familyOf, judgeBy } from "./said.ts";

const MODEL = "typesafe/jev-1.13";
/**
 * So many questions share a request when each file is asked on its own. In the
 * first round (`grounds`), weighing several files together makes Jev turn houses
 * into trees, so grounds and region-heart requests stay at one file and every
 * option always says in full what it means.
 */
const MOST = 24;
/**
 * Later rounds (`places`, `company`, `looks`) pack up to four files into one
 * request and hoist repeated `given` notes into `state.notes`, keeping every
 * option's full description on each question.
 */
const FILES_IN_LATER = 4;
const MOST_IN_LATER = 48;
/** All regions share a request, because they have to differ from each other. A project with so many that they would not fit has several, and each tells of all. */
const REGIONS = "regions";
const MOST_OF_REGIONS = 126;
const WORLD =
  "Every piece of code in a project stands as one thing in a painted country, and shows by what it is what the code is like.";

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

/** Whatever is asked together, so its parts can be told apart: a file with its definitions, and all regions with their hearts and the world's outskirts. */
const placeOf = ({ about, name }: Question): string =>
  about.startsWith("region:") ||
  about.startsWith("world:") ||
  name === "stands.heart"
    ? REGIONS
    : familyOf(about);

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

function requestFor(
  questions: readonly Open[],
  { place, all }: { readonly place: string; readonly all: readonly Open[] },
): Asked {
  const names = new Map<string, string>();
  const things: Record<string, unknown> = {};
  const asks: Record<string, JevQuestion> = {};
  const asked: Record<string, AskedQuestion> = {};
  const sort = place === REGIONS ? "region" : "thing";
  let regionCount = 0;
  const nameOf = (about: string, told: Question["told"]): string => {
    const key = `${about.startsWith("world:") ? "world" : sort}:${JSON.stringify(told)}`;
    const name = heldIn(names, key, () =>
      about.startsWith("world:") ? "whole world" : `${sort} ${++regionCount}`,
    );
    things[name] = told;
    return name;
  };
  if (place === REGIONS) {
    for (const { about, told } of all) nameOf(about, told);
  }
  const { notes, instructionsFor } = notesOf(questions);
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
  const state =
    Object.keys(notes).length > 0
      ? { world: WORLD, notes, things }
      : { world: WORLD, things };
  return {
    request: { model: MODEL, state, questions: asks },
    questions: asked,
  };
}

const chunksOf = <T>(items: readonly T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, i) =>
    items.slice(i * size, (i + 1) * size),
  );

function packLater(places: readonly (readonly Open[])[]): Open[][] {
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
    if (list.length > MOST_IN_LATER) {
      flush();
      batches.push(...chunksOf(list, MOST_IN_LATER));
      continue;
    }
    if (
      files >= FILES_IN_LATER ||
      current.length + list.length > MOST_IN_LATER
    ) {
      flush();
    }
    current.push(...list);
    files++;
  }
  flush();
  return batches;
}

function requestsFor(questions: readonly Open[]): Asked[] {
  const byRound = new Map<Round, Open[]>();
  for (const q of questions) heldIn(byRound, q.round, () => []).push(q);
  const asked: Asked[] = [];
  for (const [round, inRound] of byRound) {
    const places = new Map<string, Open[]>();
    for (const q of inRound) heldIn(places, placeOf(q), () => []).push(q);
    const regions = places.get(REGIONS);
    if (regions !== undefined) {
      places.delete(REGIONS);
      for (const batch of chunksOf(regions, MOST_OF_REGIONS)) {
        asked.push(requestFor(batch, { place: REGIONS, all: regions }));
      }
    }
    if (round < ASKED_IN.places) {
      for (const [place, all] of places) {
        for (const batch of chunksOf(all, MOST)) {
          asked.push(requestFor(batch, { place, all }));
        }
      }
    } else {
      for (const batch of packLater([...places.values()])) {
        asked.push(requestFor(batch, { place: "", all: batch }));
      }
    }
  }
  return asked;
}

/** The first round that is asked for only after all of a round, where laying out the world for that round alone may end. */
const AFTER: Readonly<Record<Round, number>> = {
  [ASKED_IN.grounds]: ASKED_IN.regions,
  [ASKED_IN.regions]: ASKED_IN.company,
  [ASKED_IN.places]: ASKED_IN.company,
  [ASKED_IN.company]: ASKED_IN.looks,
  [ASKED_IN.looks]: Infinity,
};

/** Ends the laying out of a world of which enough is known. */
class Enough extends Error {}

export interface Asking {
  readonly graph: CodeGraph;
  readonly catalog: Catalog;
  readonly says: Says;
  /** What is remembered of the world. What it settles is not asked again. */
  readonly memory?: Memory | undefined;
  /** The keys of questions that are not to be asked, such as those that failed. */
  readonly without: ReadonlySet<string>;
}

/** The requests of the first round in which anything is still open. */
export function nextRound(asking: Asking): Asked[] {
  const { graph, catalog, says, memory, without } = asking;
  const open = new Map<string, Open>();
  let first: Round | undefined;
  const judge = judgeBy(graph, says, (key, question) => {
    const { round } = question;
    if (first !== undefined && round >= AFTER[first]) throw new Enough();
    if (without.has(key)) return;
    open.set(key, { ...question, key });
    if (first === undefined || round < first) first = round;
  });
  try {
    compose(graph, catalog, judge, memory);
  } catch (error) {
    if (!(error instanceof Enough)) throw error;
  }
  return requestsFor([...open.values()].filter((q) => q.round === first));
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
}: Omit<Asking, "without">): Judged {
  const open = new Map<string, Open>();
  const used: Record<string, Leaning> = {};
  const judge = judgeBy(
    graph,
    says,
    (key, question) => {
      open.set(key, { ...question, key });
    },
    (key, said) => {
      used[key] = said;
    },
  );
  compose(graph, catalog, judge, memory);
  return { used, open: requestsFor([...open.values()]) };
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
