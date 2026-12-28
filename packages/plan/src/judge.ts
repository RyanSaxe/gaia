// One step chooses for everything: which block stands for a piece of code, and
// every closed choice that a block or a region leaves open. It is asked the same
// way each time, and whoever answers stands behind `Judge`.

import type { Leaning } from "./blocks.ts";

/**
 * What has to be settled before a question can be asked at all. Whoever judges
 * over a network answers one round after the other, so nothing is asked for a
 * thing that will not stand.
 */
export const ASKED_IN = {
  /** The whole world's outskirts and cohesive vision, answered once from the architectural brief. */
  vision: 0,
  /** The character, vernacular, ecological kit, and heart of each region. */
  regions: 1,
  /** What stands on the ground of each file and directory, informed by its settled district kit. */
  grounds: 2,
  /** How each place gathers what belongs to it. */
  places: 3,
  /** What stands in the gardens and in company. */
  company: 4,
  /** How each thing looks. */
  looks: 5,
} as const;
export type Round = (typeof ASKED_IN)[keyof typeof ASKED_IN];

/** One closed question. */
export interface Question {
  /** The piece of code or the region it is about. */
  readonly about: string;
  /** Names the question itself, such as `tree.species`. It stays when the words change. */
  readonly name: string;
  readonly round: Round;
  /** What has to be known to answer it, whatever it is about. */
  readonly given?: string;
  readonly ask: string;
  readonly options: Readonly<Record<string, string>>;
  /** All that whoever answers may know of what it is about, in words. */
  readonly told: Readonly<Record<string, unknown>>;
  /** The facts that the answer rests on, and no words. While they stay, the answer does. */
  readonly rests: Readonly<Record<string, unknown>>;
  /** What the stand-in thinks of each option, as the logarithm of its weight. A judge that can read the code has no need of it. */
  readonly guess: Leaning;
}

/** How likely each option is the right one, from 0 to 1. */
export interface Judge {
  (question: Question): Leaning;
  /** Whether somebody who read the code has answered this. A guess gives way to that later. */
  readonly hasSaid?: (question: Question) => boolean;
}

/** Answers without a network, by each question's own guess. */
export const standIn: Judge = ({ guess }) => {
  const all = Object.values(guess);
  const top = Math.max(...all);
  const sum = all.reduce((n, g) => n + Math.exp(g - top), 0);
  return Object.fromEntries(
    Object.entries(guess).map(([key, g]) => [key, Math.exp(g - top) / sum]),
  );
};

/** Returns the option that comes out best once the world adds what it has to say itself, such as a neighbor that already looks like that. */
export function decide(
  judge: Judge,
  question: Question,
  lean: Leaning = {},
): string {
  const keys = Object.keys(question.options).toSorted();
  const [only] = keys;
  if (only === undefined) {
    throw new Error(
      `Nothing can be chosen for ${question.about}: ${question.ask}`,
    );
  }
  if (keys.length === 1) return only;
  const says = judge(question);
  let best = only;
  let most = -Infinity;
  for (const key of keys) {
    const worth = Math.log(Math.max(1e-6, says[key] ?? 0)) + (lean[key] ?? 0);
    if (worth > most) {
      most = worth;
      best = key;
    }
  }
  return best;
}
