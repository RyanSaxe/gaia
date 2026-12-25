// What the stand-in judge goes by where a choice is one of character. It compares
// what the code's names say with what each option's description says, over a
// small shared vocabulary.

import type { Choice } from "./blocks.ts";
import { heldIn } from "./numbers.ts";
import { chanceOf, seedOf } from "./seeds.ts";

/** Each idea, with the words that carry it in code and those that carry it in descriptions of a place or a form. */
const IDEAS: Readonly<
  Record<string, { readonly code: string; readonly place: string }>
> = {
  old: {
    code: "legacy old v1 v0 deprecated attic archive compat shim shims tmp stale history backlog cellar damp mould mold dust ruin ruins abandoned migrate obsolete unused rust backup",
    place:
      "old ancient worn weathered moss mossy ruin ruined broken crumbling gnarled hollow leaning lichen bleached overgrown autumn fading dusk mist",
  },
  wet: {
    code: "stream streams flow pipe queue io net network socket sync watch feed feeds event events channel water river weir harbor mill sound audio music channel fetch http",
    place:
      "water brook stream marsh damp reed reeds willow alder pool pond wet mere sedge river fern lush",
  },
  core: {
    code: "core engine kernel root main schema base types runtime system server protocol primitives foundation graph node lib",
    place:
      "tall high tower crag great oak ridge broad stone massive proud commanding old summit wide spreading strong",
  },
  craft: {
    code: "build tool tools tooling cli bench script scripts forge release make generate compile codegen worker bin workflows ci",
    place:
      "timber workshop mill smith stepped terrace terraces walls worked boards beam birch coppice orchard dry",
  },
  learned: {
    code: "docs doc readme guide guides reference search index parse parser analyze journal book markdown decisions contributing library reading",
    place:
      "quiet orchard garden study tended neat lavender blossom terrace gentle calm rows apple cherry",
  },
  bright: {
    code: "ui render renderer view app web page style css color media image images brand immersive theme widget button layout component client",
    place:
      "flower flowers flowering blossom bright meadow sunny cottage plaster warm gold spring poppy rose colorful open light",
  },
  wild: {
    code: "test tests spec fixture fixtures random proving experimental lab playground sample samples e2e example examples",
    place:
      "wild thicket heath gorse pine scattered rough bramble windswept grass thorn heather loose",
  },
  guarded: {
    code: "auth security config lock permission policy settings redirects rules guard keep secret license cache store vault db data archive",
    place:
      "wall hedge closed dark dense fir deep sheltered yew holly enclosed boulder slab shade wood",
  },
};

const wordsIn = (text: string): string[] =>
  text
    .replace(/([a-z\d])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z\d]+/)
    .filter(Boolean);

type Vocabulary = ReadonlyMap<string, readonly string[]>;

function vocabularyOf(side: "code" | "place"): Vocabulary {
  const ideasOf = new Map<string, string[]>();
  for (const [idea, words] of Object.entries(IDEAS)) {
    for (const word of words[side].split(" ")) {
      heldIn(ideasOf, word, () => []).push(idea);
    }
  }
  return ideasOf;
}
const CODE = vocabularyOf("code");
const PLACE = vocabularyOf("place");

/** How strongly something speaks of each idea. */
export type Evidence = Readonly<Record<string, number>>;

function countIn(texts: readonly string[], by: Vocabulary): Evidence {
  const counts: Record<string, number> = {};
  for (const word of texts.flatMap(wordsIn)) {
    for (const idea of by.get(word) ?? []) {
      counts[idea] = (counts[idea] ?? 0) + 1;
    }
  }
  return counts;
}

/** What names say, by idea, from 0 up. Many mentions count less and less. */
export const evidenceOf = (names: readonly string[]): Evidence =>
  Object.fromEntries(
    Object.entries(countIn(names, CODE)).map(([idea, n]) => [
      idea,
      Math.log2(1 + n) / Math.log2(2 + names.length),
    ]),
  );

/** A thing speaks for itself first, and for its region as well. */
export function blended(region: Evidence, own: Evidence): Evidence {
  const both: Record<string, number> = { ...own };
  for (const [idea, n] of Object.entries(region)) {
    both[idea] = (both[idea] ?? 0) + 0.6 * n;
  }
  return both;
}

export interface Asked {
  readonly says: Evidence;
  /** Seeds, and how much each sways the answer. Things that share a seed tend to agree, so a grove is mostly one tree. */
  readonly sway: readonly (readonly [seed: number, amount: number])[];
}

const described = new Map<string, Evidence>();

/** How well each option of a closed choice fits. The same question and evidence always give the same scores, whatever order the options are in. */
export function scoresOf(
  choice: Pick<Choice, "ask" | "options">,
  { says, sway }: Asked,
): Record<string, number> {
  const scoreOf = (key: string, doc: string): number => {
    const text = `${key} ${doc}`;
    const speaks = heldIn(described, text, () => countIn([text], PLACE));
    let score = 0;
    for (const [idea, n] of Object.entries(speaks)) {
      score += 0.45 * Math.min(2, n) * (says[idea] ?? 0);
    }
    for (const [seed, amount] of sway) {
      score += amount * chanceOf(seedOf(`${seed}|${choice.ask}|${key}`));
    }
    return score;
  };
  return Object.fromEntries(
    Object.entries(choice.options).map(([key, doc]) => [
      key,
      scoreOf(key, doc),
    ]),
  );
}
