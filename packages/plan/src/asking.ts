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
 * So many questions share a request at most. With many files in one request Jev
 * weighs them against each other instead of looking at each: most then become
 * trees, and few houses. So a request is about one file, and every option says in
 * full what it means.
 */
const MOST = 24;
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

/** Whatever is asked together, so its parts can be told apart: a file with its definitions, and all regions. */
const placeOf = ({ about }: Question): string =>
  about.startsWith("region:") ? REGIONS : familyOf(about);

function requestFor(
  questions: readonly Open[],
  { place, all }: { readonly place: string; readonly all: readonly Open[] },
): Asked {
  const names = new Map<string, string>();
  const things: Record<string, unknown> = {};
  const asks: Record<string, JevQuestion> = {};
  const asked: Record<string, AskedQuestion> = {};
  const sort = place === REGIONS ? "region" : "thing";
  const nameOf = (told: Question["told"]): string => {
    const own = `${sort} ${names.size + 1}`;
    const name = heldIn(names, JSON.stringify(told), () => own);
    things[name] = told;
    return name;
  };
  if (place === REGIONS) for (const { told } of all) nameOf(told);
  for (const [i, { key, given, ask, options, told }] of questions.entries()) {
    const name = nameOf(told);
    const id = `q${i + 1}`;
    const words = given === undefined ? ask : `${given} ${ask}`;
    asks[id] = {
      type: "choice",
      instructions: `About ${name}. ${words}`,
      criteria: options,
    };
    asked[id] = { key, options: Object.keys(options) };
  }
  const state = { world: WORLD, things };
  return {
    request: { model: MODEL, state, questions: asks },
    questions: asked,
  };
}

function requestsFor(questions: readonly Open[]): Asked[] {
  const places = new Map<string, Open[]>();
  for (const q of questions) heldIn(places, placeOf(q), () => []).push(q);
  return [...places].flatMap(([place, all]) => {
    const most = place === REGIONS ? MOST_OF_REGIONS : MOST;
    return Array.from({ length: Math.ceil(all.length / most) }, (_, i) =>
      requestFor(all.slice(i * most, (i + 1) * most), { place, all }),
    );
  });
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
