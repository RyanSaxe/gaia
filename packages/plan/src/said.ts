// What somebody who read the code has said, kept for good by the question it
// answers, and how a world is judged by it.

import { type CodeGraph, contentHash } from "@gaia/schema";
import type { Leaning } from "./blocks.ts";
import { type Judge, type Question, ASKED_IN, standIn } from "./judge.ts";
import { type Seeds, chanceOf, seedsOf } from "./seeds.ts";

/** How likely each option is the right one, by the key of the question (`keyOf`). */
export type Says = Readonly<Record<string, Leaning>>;

/**
 * Asks a question of everything anew once its number is raised here. New words
 * alone keep every answer that is paid for, so only a change of what is really
 * asked raises it. A question that isn't named here has the number 1.
 */
const ASKED_ANEW: Readonly<Record<string, number>> = {};

/** Names an answer by who it is about and by the facts it rests on. Other words for the same facts and options keep it. */
const keyOf = ({ name, options, rests }: Question, lineage: string): string =>
  contentHash({
    name,
    number: ASKED_ANEW[name] ?? 1,
    of: lineage,
    options: Object.keys(options).toSorted(),
    rests,
  });

/**
 * An option takes part in the draw when it is at least this likely against the
 * first. Below that a choice was made, and it stands. What a thing is on its own
 * plot says something strong about the code, so there two to one is a choice.
 * Region character, company plants and looks are matters of place and contrast:
 * keeping plausible runner-ups in range lets neighbor contrast and woodland
 * setting shape the landscape instead of collapsing every region into one type.
 */
const CLOSE = 0.5;
const CLOSE_COMPANY = 0.2;
const CLOSE_LOOK = 0.15;
const CLOSE_REGION = 0.06;
/** So many of the things in one file share its luck. Where the answers are close they come out the same way, as a family does, and the rest are strangers among them. */
const KIN = 2 / 3;

/** The file that holds a definition, and everything else itself. */
export const familyOf = (about: string): string =>
  about.replace(/^def:([^#]*)#.*$/s, "file:$1");

/**
 * One draw by weight among the options that lie close together, so things alike
 * come out either way as often as the answer leans to each. The luck of a file
 * and of each thing never changes, so a thing turns only when the answer does.
 * What is out of the draw keeps its order far behind, for a place that can't
 * take what was drawn.
 */
function drawn(
  { about, name, round }: Question,
  said: Leaning,
  seeds: Seeds,
): Leaning {
  const luckOf = (of: string): number =>
    Math.min(1 - 1e-9, Math.max(1e-9, chanceOf(seeds(of))));
  if (
    round === ASKED_IN.vision ||
    round === ASKED_IN.regions ||
    name === "home.tradition"
  ) {
    // Keep World Vision, district contracts, and home architectural traditions
    // free of Gumbel style-scrambling so neighbor contrast and vernacular locks hold.
    const most = Math.max(...Object.values(said));
    return Object.fromEntries(
      Object.entries(said).map(([option, p]) => [
        option,
        p >= CLOSE_REGION * most ? p : p * 0.15,
      ]),
    );
  }
  let close = CLOSE;
  if (round === ASKED_IN.looks) close = CLOSE_LOOK;
  else if (round === ASKED_IN.company) close = CLOSE_COMPANY;
  const tail = round === ASKED_IN.company ? 0.05 : 1e-3;
  const most = Math.max(...Object.values(said));
  const kin = luckOf(`${about}|kin`) < KIN ? familyOf(about) : about;
  return Object.fromEntries(
    Object.entries(said).map(([option, p]) => [
      option,
      p >= close * most ? p / -Math.log(luckOf(`${kin}|${option}`)) : p * tail,
    ]),
  );
}

/** Judges a graph by what was said. The stand-in guesses the rest. `open` hears of each question that nobody has answered, and `used` of each answer that is read. */
export function judgeBy(
  graph: CodeGraph,
  says: Says,
  open: (key: string, question: Question) => void = () => {},
  used: (key: string, said: Leaning) => void = () => {},
): Judge {
  const seeds = seedsOf(graph.projectId);
  const lineages = new Map(graph.nodes.map((n) => [n.id, n.lineage]));
  const keyIn = (question: Question): string =>
    keyOf(question, lineages.get(question.about) ?? question.about);
  const judge = (question: Question): Leaning => {
    const key = keyIn(question);
    const said = says[key];
    if (said !== undefined) {
      used(key, said);
      return drawn(question, said, seeds);
    }
    open(key, question);
    return standIn(question);
  };
  return Object.assign(judge, {
    hasSaid: (question: Question): boolean => keyIn(question) in says,
  });
}
