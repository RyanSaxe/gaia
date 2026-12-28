// What the stand-in judge goes by where a choice is one of character. It compares
// what the code's names say with what each option's description says, over a
// small shared vocabulary.

import type { ArchitecturalBrief, ClusterBrief } from "@gaia/schema";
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

/** Adds evidence buckets together without mutating inputs. */
export function combinedEvidence(...parts: readonly Evidence[]): Evidence {
  const out: Record<string, number> = {};
  for (const part of parts) {
    for (const [idea, n] of Object.entries(part)) {
      out[idea] = (out[idea] ?? 0) + n;
    }
  }
  return out;
}

function addBoost(
  target: Record<string, number>,
  boost: Readonly<Record<string, number>> | undefined,
): void {
  if (boost === undefined) return;
  for (const [idea, weight] of Object.entries(boost)) {
    target[idea] = (target[idea] ?? 0) + weight;
  }
}

const ARCHETYPE_EVIDENCE: Readonly<
  Record<string, Readonly<Record<string, number>>>
> = {
  "engine-and-app-split": { core: 0.7, bright: 0.5, wet: 0.4 },
  "monorepo-platform": { core: 0.6, craft: 0.5 },
  "desktop-or-web-app": { bright: 0.8, wet: 0.2 },
  "service-or-api": { wet: 0.8, guarded: 0.4 },
  "cli-tool": { craft: 0.8, core: 0.3 },
  "pure-library": { core: 0.8, guarded: 0.6 },
  "docs-or-content": { learned: 1.0 },
};

const ROLE_EVIDENCE: Readonly<
  Record<string, Readonly<Record<string, number>>>
> = {
  "foundation-hub": { core: 0.9, guarded: 0.3 },
  "adapter-bridge": { wet: 0.8, craft: 0.3 },
  "core-engine": { craft: 0.7, core: 0.4 },
  "docs-reference": { learned: 1.0 },
  "utility-tooling": { wild: 0.8, craft: 0.4 },
  entrypoint: { bright: 0.7 },
  orchestrator: { core: 0.5, wet: 0.4 },
  "example-fixture": { wild: 0.6, bright: 0.3 },
  "isolated-subtree": { old: 0.8 },
};

const VERNACULAR_EVIDENCE: Readonly<
  Record<string, Readonly<Record<string, number>>>
> = {
  "stone-citadel": { core: 0.6, guarded: 0.4 },
  "timber-workshop": { craft: 0.7, core: 0.3 },
  "coastal-harbor": { wet: 0.7 },
  "garden-village": { bright: 0.8 },
  "scholarly-archive": { learned: 0.9 },
  "woodland-sanctuary": { core: 0.5, old: 0.3 },
  "wild-heath": { wild: 0.8 },
  "weathered-ruin": { old: 1.0 },
};

const ECOLOGY_EVIDENCE: Readonly<
  Record<string, Readonly<Record<string, number>>>
> = {
  "overgrown-ruin": { old: 1.1 },
  "ancient-mossy": { old: 0.5, core: 0.4, guarded: 0.3 },
  "lush-thriving": { bright: 0.4 },
  "sun-worn-working": { craft: 0.3 },
};

/**
 * Maps closed enums from the Rust engine's `ArchitecturalBrief` (and optional
 * `ClusterBrief`) into the same `IDEAS` evidence weights so the offline
 * stand-in responds to the same structural truth as live Jev.
 */
export function briefEvidenceOf(
  brief: ArchitecturalBrief,
  cluster?: ClusterBrief,
): Evidence {
  const out: Record<string, number> = {};
  addBoost(out, ARCHETYPE_EVIDENCE[brief.project.archetype]);
  if (cluster === undefined) return out;
  addBoost(out, ROLE_EVIDENCE[cluster.role]);
  if (cluster.geographyHint.elevation === "summit-tor") {
    addBoost(out, { core: 0.5, guarded: 0.2 });
  } else if (cluster.geographyHint.elevation === "river-flat") {
    addBoost(out, { wet: 0.5 });
  }
  addBoost(out, VERNACULAR_EVIDENCE[cluster.geographyHint.vernacular]);
  addBoost(out, ECOLOGY_EVIDENCE[cluster.geographyHint.ecology]);
  if (cluster.activity?.state === "fossilized-neglected") {
    addBoost(out, { old: 0.9 });
  }
  return out;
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
