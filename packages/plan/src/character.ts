// The character of a region: closed choices for whoever judges, with neighbors
// kept apart.

import type { Choice, Choices, Chosen, Leaning } from "./blocks.ts";
import { type Evidence, scoresOf } from "./ideas.ts";
import { ASKED_IN, type Judge, type Question, decide } from "./judge.ts";
import { byText } from "./numbers.ts";
import type { Answers } from "./world.ts";

export const REGION = {
  landform: {
    ask: "What shape does its land take?",
    options: {
      "river-flats":
        "low, wide and nearly level, with long views and slow water, for code that is plain and quickly crossed",
      "rolling-downs":
        "broad round hills under open sunny grass, one behind another, for code whose parts are much alike, so one passes from each to the next",
      "sunk-dell":
        "a deep sheltered hollow with steep green sides, quiet and enclosed, for code that is shut off and that few come to",
      "stepped-terraces":
        "a hillside in broad steps with old walled edges, for code that works step by step, each step resting on the one below",
      "long-ridge":
        "a high windswept spine of land, seen from far and seeing far, for code from which the whole project can be overlooked",
      "stone-tor":
        "a proud high summit of broken rock standing over everything near it, for the firm core that everything else steers by",
    },
  },
  ground: {
    ask: "What covers the open ground?",
    options: {
      "tall-meadow":
        "deep summer grass full of flowers, moving in the wind, for code that is alive with many small different things",
      "short-turf":
        "close, neat turf grazed for years, for code that is small, exact and finished",
      "moss-floor":
        "moss, fern and leaf litter in deep shade, for old code that lies still",
      heath:
        "heather, gorse and rough wild grass between stones, for strict, spare code that has to hold out",
      sedge:
        "damp sedge, reeds and rushes around standing water, for code through which text, files or data flow",
      "dry-grass":
        "pale dry grass, worn earth and gravel around worked ground, for busy code that is walked over every day",
    },
  },
  water: {
    ask: "What water does this land hold?",
    options: {
      dry: "no water, only dry ground and wind, for code that stands by itself and hands nothing on",
      brook:
        "a stream that starts here and runs down to the lake, for code that hands things on from one step to the next",
      pool: "a still pool in the open ground, dark, deep and quiet, for code that holds something others come to draw from",
      marsh:
        "shallow pools and wet sedge with reeds, for code in which many things mix and nothing runs straight",
    },
  },
  woodland: {
    ask: "How do trees stand on this land?",
    options: {
      "old-wood":
        "one deep, dark wood with ancient trees, and a sudden bright edge, for old code that has grown into itself",
      copses:
        "small sheltered clumps of trees with sunny grass between them, for code in several small families that each keep to themselves",
      orchard:
        "tended rows of small blossom trees near the homes, for many things of one sort set out side by side",
      "lone-trees":
        "a few great spreading trees, each alone in open ground, for a few strong things that each stand for themselves",
      "pine-stand":
        "tall fir and pine in dense groups, with stone and heather below, for dense code in which many parts work close together",
      open: "hardly any trees: flowers, light and wide meadow, for light code with little in it",
    },
  },
  settling: {
    ask: "How do its homes sit on the land?",
    options: {
      hamlet:
        "gathered close around a shared green, a warm small village, for parts that all serve one thing together",
      waterside:
        "drawn down to the water, each looking over the stream or lake, for parts that deal with what comes in and goes out",
      apart:
        "far from each other in wild ground, each with its own deep quiet, for parts that have little to do with each other",
      hillside:
        "stepped up the high side, each with a broad view over the last roof, for parts of which each builds on the one before",
    },
  },
} as const satisfies Choices;
export type RegionChosen = Chosen<typeof REGION>;
export type Landform = RegionChosen["landform"];

/** Water that a landform cannot hold, and ground that would never lie on it. */
const NEVER: Readonly<Record<string, readonly string[]>> = {
  "stone-tor": ["marsh", "sedge"],
  "long-ridge": ["marsh"],
};

/** Meters each landform rises above the lake, in a world of ordinary size. */
export const RISE: Readonly<Record<Landform, number>> = {
  "river-flats": 2.5,
  "sunk-dell": 3.5,
  "rolling-downs": 9,
  "stepped-terraces": 13,
  "long-ridge": 18,
  "stone-tor": 24,
};

interface RegionAsked {
  readonly key: string;
  /** What a judge is told of it. */
  readonly told: Question["told"];
  readonly rests: Question["rests"];
  readonly seed: number;
  readonly says: Evidence;
  readonly importance: number;
  readonly quality: number;
  /** Whether it was there before. New land is set off against it, and not the other way round. */
  readonly isKnown: boolean;
  /** The regions beside it, by index. */
  readonly neighbors: readonly number[];
}

interface Character {
  readonly chosen: RegionChosen;
  readonly palette: string;
}

/** Said with every question about a region. */
const APART =
  "The regions lie side by side in one country, and whoever walks from one into the next should know by the land alone which one they are in. So tell this one apart from the others by what its code is like and does.";

/** How much a neighbor with the same answer counts against an option. Neighboring countries should read clearly apart in ground, woods, color and form. */
const CONTRAST: Readonly<Record<string, number>> = {
  landform: 1.15,
  woodland: 1.25,
  ground: 1.15,
  palette: 1.25,
  water: 0.75,
  settling: 0.9,
};

/** What a region has to say itself against each option of a choice. */
function leaningOf(
  name: string,
  choice: Choice,
  mine: Answers,
  beside: readonly (Answers | undefined)[],
  used: ReadonlyMap<string, number>,
  total: number,
): Leaning {
  const lean: Record<string, number> = {};
  const less = (option: string, by: number): void => {
    lean[option] = (lean[option] ?? 0) - by;
  };
  for (const theirs of beside) {
    const same = theirs?.[name];
    if (same !== undefined) less(same, CONTRAST[name] as number);
  }
  // Across the whole world, an answer already given often is worth less, and once it passes its share it yields more strongly so large worlds keep real range.
  const options = Object.keys(choice.options);
  const share = Math.max(1, Math.ceil(total / options.length));
  for (const option of options) {
    const count = used.get(`${name}:${option}`) ?? 0;
    less(option, 0.32 * count + 0.55 * Math.max(0, count - share));
  }
  for (const never of Object.values(mine).flatMap((had) => NEVER[had] ?? [])) {
    less(never, 9);
  }
  return lean;
}

/** Chooses the character of each region, those that were there before and then the most important first, so each contrasts with the neighbors already chosen. */
export function charactersOf(
  regions: readonly RegionAsked[],
  palettes: Choice,
  judge: Judge,
): Character[] {
  const choices = Object.entries<Choice>({ ...REGION, palette: palettes });
  const picked = new Map<RegionAsked, Record<string, string>>();
  const used = new Map<string, number>();
  const order = regions.toSorted(
    (a, b) =>
      Number(b.isKnown) - Number(a.isKnown) ||
      b.importance - a.importance ||
      byText(a.key, b.key),
  );
  for (const r of order) {
    const mine: Record<string, string> = {};
    const beside = r.neighbors.map((n) =>
      picked.get(regions[n] as RegionAsked),
    );
    // Neglect reads as age, and weight reads as height.
    const says = {
      ...r.says,
      old: (r.says.old ?? 0) + Math.max(0, 0.72 - r.quality) * 2.2,
      core: (r.says.core ?? 0) + r.importance * 0.5,
    };
    for (const [name, choice] of choices) {
      const answer = decide(
        judge,
        {
          about: `region:${r.key}`,
          name: `region.${name}`,
          round: ASKED_IN.regions,
          given: APART,
          ask: choice.ask,
          options: choice.options,
          told: r.told,
          rests: r.rests,
          guess: scoresOf(choice, { says, sway: [[r.seed, 0.7]] }),
        },
        leaningOf(name, choice, mine, beside, used, regions.length),
      );
      mine[name] = answer;
      const key = `${name}:${answer}`;
      used.set(key, (used.get(key) ?? 0) + 1);
    }
    picked.set(r, mine);
  }
  return regions.map((r) => {
    const { palette, ...chosen } = picked.get(r) as Record<string, string>;
    return {
      palette: palette as string,
      chosen: chosen as unknown as RegionChosen,
    };
  });
}
