// Keeps what was chosen before. A choice that somebody made who read the code is
// never asked for again. One that was only guessed is, and holds until there is an
// answer.

import type { Judge, Question } from "./judge.ts";

/** What was chosen for one piece of code or one region, by the names of the questions. */
export interface ChosenBefore {
  readonly options: Readonly<Record<string, string>>;
  readonly guessed: ReadonlySet<string>;
}

const keyOf = (about: string, name: string): string => `${about}\n${name}`;

/** Counts for more than all that a world has to say itself. */
const certain = (option: string): Record<string, number> => ({
  [option]: Infinity,
});

export class Choices {
  readonly #before: ReadonlyMap<string, ChosenBefore>;
  readonly #inner: Judge;
  readonly #said = new Set<string>();

  constructor(inner: Judge, before: ReadonlyMap<string, ChosenBefore>) {
    this.#inner = inner;
    this.#before = before;
  }

  /** Asks whoever judges only what is not settled yet. */
  readonly judge: Judge = (question: Question) => {
    const { about, name, options } = question;
    const before = this.#before.get(about);
    const option = before?.options[name];
    const isOffered = option !== undefined && option in options;
    const key = keyOf(about, name);
    if (isOffered && before?.guessed.has(name) === false) {
      this.#said.add(key);
      return certain(option);
    }
    const says = this.#inner(question);
    if (this.#inner.hasSaid?.(question) === true) {
      this.#said.add(key);
      return says;
    }
    return isOffered ? certain(option) : says;
  };

  /** Those of the questions about something that nobody has answered who read the code. */
  guessed(about: string, names: readonly string[]): string[] {
    return names.filter((name) => !this.#said.has(keyOf(about, name)));
  }
}
