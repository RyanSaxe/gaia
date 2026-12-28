// The character of a region: closed choices for whoever judges, with neighbors
// kept apart.

import type { Choice, Choices, Chosen, Leaning } from "./blocks.ts";
import { type Evidence, scoresOf } from "./ideas.ts";
import { ASKED_IN, type Judge, type Question, decide } from "./judge.ts";
import { byText } from "./numbers.ts";
import {
  DISTRICT_KIT,
  type DistrictKitChosen,
  type WorldVisionChosen,
  visionDistrictLeaning,
} from "./vision.ts";
import type { Answers } from "./world.ts";

export const REGION = {
  landform: {
    ask: "What shape does its land take?",
    options: {
      "river-flats":
        "low, wide and nearly level, with long views and slow water, for entrypoints, adapters, bridges, sync or network layers, or straightforward scripts",
      "rolling-downs":
        "broad round hills under open sunny grass, one behind another, for feature modules, UI components, pages, pickers, sibling tools, or domain collections",
      "sunk-dell":
        "a deep sheltered hollow with steep green sides, quiet and enclosed, strictly for hidden private storage, caches, low-level state internals, or deep legacy archives—not for active UI views, feature folders, or domain libraries",
      "stepped-terraces":
        "a hillside in broad steps with old walled edges, for staged pipelines, build steps, planners, workflows, math ops, or layered frameworks where one stage feeds the next",
      "long-ridge":
        "a high windswept spine of land, seen from far and seeing far, for orchestrators, coordinators, CLI routers, renderers, or top-level hubs that direct other regions",
      "stone-tor":
        "a proud high summit of broken rock standing over everything near it, for foundational core libraries, engines, schemas, types, or shared primitives that others rest on",
    },
  },
  ground: {
    ask: "What covers the open ground?",
    options: {
      "tall-meadow":
        "deep summer grass full of flowers, moving in the wind, for colorful, blooming, or decorative code: flowers, gardens, themes, art, or lively visual UI",
      "short-turf":
        "close, neat turf trimmed clean, for crisp, exact, well-structured code: planning, math, geometry, schemas, pure logic, or tidy shared foundations",
      "moss-floor":
        "moss, fern and leaf litter in cool deep shade, for old, deep, sheltered, or foundational code: engines, trees, forests, storage, or internals hidden under the surface",
      heath:
        "heather, gorse and rough wild grass between stones, for rugged, strict, low-level, or structural code: terrain, cliffs, rock, landmarks, parsers, builders, or workers",
      sedge:
        "damp sedge, reeds and rushes around moving water, for code through which requests, events, streams, sound, loading, arrival, IPC, or live updates flow",
      "dry-grass":
        "pale dry grass, worn earth and gravel around worked ground, for busy everyday glue, tools, configuration, app shells, CLI scripts, or neglected code showing heavy wear",
    },
  },
  water: {
    ask: "What water does this land hold?",
    options: {
      dry: "no water, only dry ground and wind, for self-contained geometry, pure definitions, static rules, or standalone code that neither streams nor stores",
      brook:
        "a clear stream running down to the lake, for directed pipelines, builders, planners, or transforms that pass work cleanly from stage to stage",
      pool: "a still pool in the open ground, dark, deep and quiet, for libraries, catalogs, registries, stores, or shared state that other regions draw from",
      marsh:
        "shallow pools and wet sedge where many currents mingle, for interactive, event-driven, or coordinating code: UI views, input, lifecycles, orchestration, or glue where many signals cross",
    },
  },
  woodland: {
    ask: "How do trees stand on this land?",
    options: {
      "old-wood":
        "one deep, dark wood with ancient trees and a sudden bright edge, for old, rooted, self-contained core engines, trees, or thick subsystems that have grown into themselves",
      copses:
        "small sheltered clumps of trees with sunny grass between them, for code organized into several small sub-folders or mini-families that each keep to themselves",
      orchard:
        "tended rows of small blossom trees near the homes, for catalogs, UI panels, docs, guides, or sibling forms and shapes set out side by side",
      "lone-trees":
        "a few great spreading trees, each alone in open ground, for code built around a few big, distinct pillars or major standalone modules",
      "pine-stand":
        "tall fir and pine in dense groups with stone and heather below, for tight, technical, low-level, or terrain and worker code whose parts work close together",
      open: "hardly any trees: flowers, light and wide meadow, for light, airy, outward-facing, visual, or entry-level code with long views",
    },
  },
  settling: {
    ask: "How do its homes sit on the land?",
    options: {
      hamlet:
        "gathered close around a shared green, a warm small village, for tightly-knit feature code, UI screens, or cohesive modules where every file collaborates directly on one user-facing craft",
      waterside:
        "drawn down to the water, each looking over the stream or lake, for services, RPC, IPC, networking, loading, sound, arrival, or code at the edge where work flows in and out",
      apart:
        "far from each other in wild ground, each with its own deep quiet, for standalone utility libraries, primitives, shapes, species, or tools that callers pick and combine separately",
      hillside:
        "stepped up the high slope, each roof with a broad view over the one below, for layered engines, compilers, planners, layouts, builders, or multi-stage subsystems where higher steps stack on lower ones",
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
  readonly kit: DistrictKitChosen;
  readonly palette: string;
}

/** Said with every question about a region. */
const APART =
  "All regions of this codebase are shown together and lie side by side in one country. Actively vary landform, ground, palette, woodland, vernacular, ecology, and civicTheme across regions so neighboring regions read clearly apart in silhouette and color, and avoid repeating the same landform or palette across more than a few regions. Use the full range of options (including rolling-downs, river-flats, stone-tor, stepped-terraces, long-ridge, sunk-dell, and all palettes including orchard, garden, hill, lake, forest, moor) wherever a region's specific role, layer, domain, or contents fit.";

/** How much a neighbor with the same answer counts against an option. Neighboring countries should read clearly apart in ground, woods, color, architectural vernacular, and ecological kit. */
const CONTRAST: Readonly<Record<string, number>> = {
  landform: 2.2,
  woodland: 1.45,
  ground: 1.35,
  palette: 1.8,
  water: 0.9,
  settling: 1.15,
  vernacular: 1.75,
  ecology: 1.75,
  civicTheme: 1.65,
};

function applyWeatheredGuards(
  name: string,
  region: Pick<RegionAsked, "quality" | "importance" | "says">,
  less: (option: string, by: number) => void,
): void {
  // Reserve weathered/ruined architectural kits and hidden dells for genuinely
  // weathered, stale, or deep low-importance districts rather than active code.
  if (region.quality < 0.58 || (region.says.old ?? 0) >= 0.45) return;
  if (name === "vernacular") less("turf", 2.8);
  else if (name === "civicTheme") less("ancient-sanctuary", 2.8);
  else if (name === "landform" && region.importance >= 0.45) {
    less("sunk-dell", 1.4);
  }
}

function applyUsagePenalties(
  name: string,
  options: readonly string[],
  used: ReadonlyMap<string, number>,
  total: number,
  less: (option: string, by: number) => void,
): void {
  const share = Math.max(1, Math.ceil(total / options.length));
  const overWeight = name === "landform" || name === "palette" ? 1.45 : 1.05;
  for (const option of options) {
    const count = used.get(`${name}:${option}`) ?? 0;
    less(option, 0.52 * count + overWeight * Math.max(0, count - share));
  }
}

/** What a region has to say itself against each option of a choice. */
function leaningOf(
  name: string,
  choice: Choice,
  mine: Answers,
  beside: readonly (Answers | undefined)[],
  used: ReadonlyMap<string, number>,
  total: number,
  region: Pick<RegionAsked, "quality" | "importance" | "says">,
  vision?: WorldVisionChosen,
): Leaning {
  const options = Object.keys(choice.options);
  const lean: Record<string, number> =
    vision === undefined ? {} : visionDistrictLeaning(vision, name, options);
  const less = (option: string, by: number): void => {
    lean[option] = (lean[option] ?? 0) - by;
  };
  for (const theirs of beside) {
    const same = theirs?.[name];
    if (same !== undefined) less(same, CONTRAST[name] as number);
  }
  applyUsagePenalties(name, options, used, total, less);
  applyWeatheredGuards(name, region, less);
  for (const never of Object.values(mine).flatMap((had) => NEVER[had] ?? [])) {
    less(never, 9);
  }
  return lean;
}

/** Chooses the character and coherent architectural/ecological kit of each region, contrasting with neighbors while harmonizing with the World Vision. */
export function charactersOf(
  regions: readonly RegionAsked[],
  palettes: Choice,
  judge: Judge,
  vision?: WorldVisionChosen,
): Character[] {
  const choices = Object.entries<Choice>({
    ...REGION,
    palette: palettes,
    ...DISTRICT_KIT,
  });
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
      const prefix = name in DISTRICT_KIT ? "district" : "region";
      const answer = decide(
        judge,
        {
          about: `region:${r.key}`,
          name: `${prefix}.${name}`,
          round: ASKED_IN.regions,
          given: APART,
          ask: choice.ask,
          options: choice.options,
          told: r.told,
          rests: r.rests,
          guess: scoresOf(choice, { says, sway: [[r.seed, 0.7]] }),
        },
        leaningOf(name, choice, mine, beside, used, regions.length, r, vision),
      );
      mine[name] = answer;
      const key = `${name}:${answer}`;
      used.set(key, (used.get(key) ?? 0) + 1);
    }
    picked.set(r, mine);
  }
  return regions.map((r) => {
    const { palette, vernacular, ecology, civicTheme, ...chosen } = picked.get(
      r,
    ) as Record<string, string>;
    return {
      palette: palette as string,
      kit: { vernacular, ecology, civicTheme } as DistrictKitChosen,
      chosen: chosen as unknown as RegionChosen,
    };
  });
}
