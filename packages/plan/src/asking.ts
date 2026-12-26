// Puts the open questions of a plan into requests for Jev, and reads his answers.

import {
  type CodeGraph,
  type JevAnswer,
  type JevQuestion,
  type JevRequest,
  type JevResponse,
  rand,
  seedOf,
} from "@gaia/schema";
import type { Catalog, Leaning } from "./blocks.ts";
import { compose } from "./compose.ts";
import { ASKED_IN, type Question, type Round } from "./judge.ts";
import type { Memory } from "./memory.ts";
import { heldIn } from "./numbers.ts";
import { type Says, judgeBy } from "./said.ts";

const MODEL = "typesafe/jev-1.13";
/** Jev reads at most 32,000 tokens at once, and this text has about three letters to a token. */
const MOST_LETTERS = 48_000;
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
  /** The options by what the request calls them. */
  readonly options: Readonly<Record<string, string>>;
}

/**
 * A judge likes the first option a little better, so each thing hears them in an
 * order of its own. The engine sorts them by name, so the name begins with a letter.
 */
function shuffled({ key, options }: Open): Record<string, string> {
  const draw = rand(seedOf(key));
  return Object.fromEntries(
    Object.keys(options)
      .map((option) => ({ option, at: draw.next() }))
      .toSorted((a, b) => a.at - b.at)
      .map(({ option }, i) => [
        `${String.fromCodePoint(97 + i)} ${option}`,
        option,
      ]),
  );
}

/** What a request says once for all of its questions of one name. */
interface Explained {
  readonly given: string;
  readonly choices: Record<string, string>;
}

/** A request while it is filled. What each choice means stands in it once, since most questions are asked of many things. */
class Filling {
  readonly #things = new Map<string, { name: string; told: unknown }>();
  readonly #explained: Record<string, Explained> = {};
  readonly #asks: Record<string, JevQuestion> = {};
  readonly #questions: Record<string, AskedQuestion> = {};
  letters = 0;

  add(q: Open): void {
    const thing = heldIn(this.#things, q.about, () => {
      this.letters += JSON.stringify(q.told).length;
      return { name: `thing ${this.#things.size + 1}`, told: q.told };
    });
    const explained = (this.#explained[q.name] ??= {
      given: q.given,
      choices: {},
    });
    for (const [option, says] of Object.entries(q.options)) {
      if (option in explained.choices) continue;
      explained.choices[option] = says;
      this.letters += says.length;
    }
    const id = `${thing.name}, ${q.name}`;
    const options = shuffled(q);
    const ask: JevQuestion = {
      type: "choice",
      instructions: `About ${thing.name}: ${q.ask} "${q.name}" tells what each choice means.`,
      criteria: options,
    };
    this.#asks[id] = ask;
    this.#questions[id] = { key: q.key, options };
    this.letters += id.length + JSON.stringify(ask).length;
  }

  done(): Asked {
    const things = [...this.#things.values()].map(({ name, told }) => [
      name,
      told,
    ]);
    return {
      request: {
        model: MODEL,
        state: {
          world: WORLD,
          questions: this.#explained,
          things: Object.fromEntries(things) as unknown,
        },
        questions: this.#asks,
      },
      questions: this.#questions,
    };
  }
}

/** What a question is asked of: `tree.species` of trees. */
const topicOf = ({ name }: Question): string =>
  name.slice(0, name.indexOf("."));

/** The great things come first, in the order of the catalog, in case not everything can be asked. */
function requestsFor(questions: readonly Open[], catalog: Catalog): Asked[] {
  const topics = new Map<string, Open[]>(
    catalog.blocks.map((block) => [block.id, []]),
  );
  for (const q of questions) heldIn(topics, topicOf(q), () => []).push(q);
  return [...topics.values()].flatMap((all) => {
    const filled: Filling[] = [];
    for (const [i, q] of all.entries()) {
      const last = filled.at(-1);
      const isNext = all[i - 1]?.about !== q.about;
      if (last === undefined || (isNext && last.letters > MOST_LETTERS)) {
        filled.push(new Filling());
      }
      filled.at(-1)?.add(q);
    }
    return filled.map((filling) => filling.done());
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
  return requestsFor(
    [...open.values()].filter((q) => q.round === first),
    catalog,
  );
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
  return { used, open: requestsFor([...open.values()], catalog) };
}

function leaningIn(
  answer: JevAnswer | undefined,
  options: AskedQuestion["options"],
): Leaning | undefined {
  if (answer?.type !== "choice") return undefined;
  const said = Object.entries(answer.probabilities);
  const isSound =
    said.some(([, p]) => p > 0) &&
    said.every(([name, p]) => name in options && Number.isFinite(p) && p >= 0);
  if (!isSound) return undefined;
  return Object.fromEntries(
    said
      .filter(([, p]) => p > 0)
      .map(([name, p]) => [options[name] as string, p]),
  );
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
