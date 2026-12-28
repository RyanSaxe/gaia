// Stage 0 World Vision and Stage 1 District Kit contracts: closed, instructed
// choices with full `ideas.ts` stand-in word parity, plus hard compatibility
// matrices that guarantee cohesive architectural vernaculars and zero
// ecologically mismatched props across every district.

import type { ArchitecturalBrief } from "@gaia/schema";
import type { Choice, Choices, Chosen } from "./blocks.ts";
import { type WorldBrief, briefForJev } from "./brief.ts";
import {
  briefEvidenceOf,
  combinedEvidence,
  evidenceOf,
  scoresOf,
} from "./ideas.ts";
import { ASKED_IN, type Judge, decide } from "./judge.ts";
import type { CodeModel } from "./model.ts";

export const VISION_ABOUT = "world:vision";

/**
 * Closed choices that establish a cohesive World Vision in Stage 0 before
 * districts or buildings are settled. Every option intentionally carries words
 * from `IDEAS` (`ideas.ts`) so the offline stand-in keeps full parity.
 */
export const WORLD_VISION = {
  climate: {
    ask: "What climate and quality of light bind this whole country together?",
    options: {
      "sunlit-coastal":
        "Warm sunny sea light, bright breezy meadow air and clear water reflections, for open visual apps, client renderers, web pages and welcoming products",
      "golden-pastoral":
        "Gentle golden orchard light, warm plaster, calm tended gardens and quiet blossom terraces, for readable guides, libraries, creative workspaces and gentle craft",
      "crisp-highland":
        "Clear windswept high ridge air, cool stone crags, pine stands and sharp open sky, for focused CLI tools, compilers, strict engines, schemas and technical systems",
      "deep-woodland":
        "Dappled dark shade, ancient oak wood, mossy stone and quiet sheltered hollows, for deep layered runtimes, persistent engines, archives and old rooted foundations",
      "silver-estuary":
        "Bright misty river air, damp sedge banks, wide moving water and luminous pools, for streaming services, IPC networks, event brokers and async coordinators",
    },
  },
  vernacularRoot: {
    ask: "What overarching architectural tradition gives this whole codebase a recognizable building voice?",
    options: {
      "timber-and-tile":
        "Dark worked timber framing, busy workshops, stepped mills and warm clay tiles, for engineering toolchains, CLI utilities, builders, planners and multi-stage pipelines",
      "stone-and-slate":
        "Proud cut stone towers, dark slate roofs, enclosed walls and strong massive foundations, for core libraries, math engines, schemas, parsers and guarded primitives",
      "limewash-and-terracotta":
        "Bright sunlit ochre plaster cottages, flowering trellises and open welcoming pavilions, for visual renderers, interactive UI apps, themes and outward-facing products",
      "woodland-shingle":
        "Handmade rough boards, sheltered timber lodges, ancient mossy halls and wild coppice yards, for deep multi-subsystem platforms blending engines, tools and visual craft",
      "meadow-thatch":
        "Gentle limewashed cottages under deep thatch, quiet orchard gardens and calm lavender borders, for human-centered guides, documentation, reading tools and tidy libraries",
    },
  },
  floraBiome: {
    ask: "What overarching botanical and material biome grows naturally across this country?",
    options: {
      "english-downs":
        "Broad sunny meadow grass, lime and apple blossom, neat lavender borders, cottage roses and warm stone walls, for welcoming apps, UI kits, guides and tended libraries",
      "ancient-sylvan":
        "Great old spreading oaks, beech woods, mossy boulders, deep damp ferns and weathered ivy, for layered engines, graphics systems, storage and mature core code",
      "northern-conifer":
        "Tall dark fir and windswept pine, rough heather, gorse, tilted bedrock slabs and wild thorn, for compact CLI tools, strict compilers, math kernels and rugged utilities",
      "wetland-willow":
        "Sheltering willow, tall poplar, damp marsh reeds, river sedge, wet ferns and lush stream banks, for networked services, streaming pipelines, sockets, audio and event routers",
      "blossom-orchard":
        "Tended rows of cherry and apple blossom, bright sunlit flowers, gentle calm birch coppices and tidy gardens, for pure libraries, catalogs, design primitives and orderly modules",
    },
  },
  vitalityStory: {
    ask: "How does this world express contrast between its thriving active heart and its weathered or wild corners?",
    options: {
      "ancient-core-bright-craft":
        "Deep mossy ancient woods and old stone at the strong core surrounded by bright sunny workshops and fresh flowering yards, for mature engines powering lively modern apps",
      "thriving-heart-wild-frontier":
        "Lush tended flowering gardens and proud timber roofs at the active center giving way to rough windswept heath, gorse and scattered wild thickets on the rim, for active projects with experimental or test frontiers",
      "crisp-order-spare-stone":
        "Clean neat short turf, calm stone terraces and restrained open ground with quiet weathered cairns, for compact pure libraries, exact math engines and disciplined schemas",
      "busy-corridors-quiet-hollows":
        "Worked timber workshops humming along busy stream and road corridors contrasting with hushed mossy shaded hollows where old quiet utilities rest, for actively evolving CLI tools and multi-tool repos",
    },
  },
} as const satisfies Choices;

export type WorldVisionChosen = Chosen<typeof WORLD_VISION>;

export const DEFAULT_WORLD_VISION: WorldVisionChosen = {
  climate: "golden-pastoral",
  vernacularRoot: "timber-and-tile",
  floraBiome: "english-downs",
  vitalityStory: "ancient-core-bright-craft",
};

/**
 * District-level architectural and ecological contracts chosen in Stage 1
 * alongside `REGION` landform/ground/water/woodland/settling/palette.
 * Every option carries `IDEAS` place vocabulary for stand-in parity.
 */
export const DISTRICT_KIT = {
  vernacular: {
    ask: "Which architectural family defines the roofs, walls and timber of this district?",
    options: {
      halftimber:
        "Dark worked oak timber frames, pale plaster and warm tile workshops, for craft builders, planners, compilers, pipelines and multi-part engineering code",
      slate:
        "Proud gray cut stone, dark enclosed walls and weatherproof slate roofs, for core engines, strict libraries, schemas, math primitives, security and guarded foundations",
      villa:
        "Warm sunny ochre plaster, bright flowering eaves and open welcoming arches, for visual renderers, interactive UI components, client pages and outward-facing apps",
      thatch:
        "Gentle limewashed cottage walls under deep soft thatch and quiet lavender borders, for guides, documentation, reading tools, text parsers and calm approachable helpers",
      shingle:
        "Handmade rough timber boards, wooden shingles and broad porches, for CLI commands, developer scripts, workers, tools and practical everyday glue",
      turf: "Old weathered stone and timber under mossy ancient living roofs half-sunk in shade, strictly for deprecated legacy archives, quiet cold storage, or long-untouched cellars—not active feature code",
    },
  },
  ecology: {
    ask: "Which cohesive ecological flora and yard kit belongs in this district so every tree, shrub, flower and fixture fits naturally?",
    options: {
      "woodland-moss":
        "Deep old oak and beech wood, mossy boulders, woodland ferns, holly berry, wild bramble and hollow fallen logs in cool dark shade, for core engines, deep internals and rooted subsystems",
      "cottage-garden":
        "Sunny bright lime and blossom trees, warm cottage roses, colorful flowering borders, neat garden trellises and worked brick ovens, for visual UI, interactive features and tended craft",
      "highland-heath":
        "Tall dark fir and windswept pine, rough heather, gorse, wild thorn, tilted bedrock slabs and stone cairns on dry high ridges, for strict CLI tools, math kernels, compilers and rugged low-level code",
      "waterside-willow":
        "Sheltering willow, tall poplar, lush damp river reeds, wet marsh ferns, stream irises and mossy timber docks, for streaming pipelines, IPC, networking, sockets, audio and live updates",
      "orchard-meadow":
        "Tended rows of apple and cherry blossom, gentle birch coppices, calm lavender, sunny poppies and open wild meadow drifts, for pure libraries, catalogs, tests, docs and sibling primitives",
      "walled-civic":
        "Broad commanding oak and deep cedar behind enclosed dry-stone walls, neat clipped hedges, calm lilies and quiet sheltered benches, for shared schemas, entry routers, guards, configs and public contracts",
    },
  },
  civicTheme: {
    ask: "Which family of working and civic landmarks suits this district's role in the codebase?",
    options: {
      "foundry-craft":
        "Timber workshops, stepped mills, smithies and granaries for building, compiling, transforming and crafting code",
      "scholarly-archive":
        "Quiet stone halls, tall observatories, neat libraries and calm sundials for parsing, analyzing, indexing, math and documentation",
      "harbor-exchange":
        "Waterside mills, river docks, covered bridges, bright market stalls and coastal lighthouses for networking, IPC, streams and external entrypoints",
      "garden-conservatory":
        "Bright sunlit glasshouses, flowering pavilions, lush fountains and open cottage gardens for UI rendering, visual craft and interactive pages",
      "walled-citadel":
        "Strong massive stone keeps, tall commanding watchtowers, belfries and guarded stone walls for core engines, schemas, locks and central coordinators",
      "ancient-sanctuary":
        "Old weathered mossy abbeys, gnarled hollow trees, crumbling stone arches and quiet wild paths strictly for deprecated legacy code, forgotten archives, or long-untouched ruins—not active UI, CLI, or feature modules",
    },
  },
} as const satisfies Choices;

export type DistrictKitChosen = Chosen<typeof DISTRICT_KIT>;
export type DistrictVernacular = DistrictKitChosen["vernacular"];
export type DistrictEcology = DistrictKitChosen["ecology"];
export type CivicTheme = DistrictKitChosen["civicTheme"];

const VISION_GIVEN =
  "Establish one cohesive World Vision from the repository's Architectural Brief before districts are laid out. Choose the climate, architectural vernacular root, botanical biome, and lush-vs-barren story that best fit this specific codebase's identity rather than a generic default.";

function compactVisionFields(
  engineBrief: ArchitecturalBrief | undefined,
): Record<string, unknown> {
  if (engineBrief === undefined) return {};
  const compact = briefForJev(engineBrief);
  return {
    stack: compact.project.stack,
    "geography rationale": compact.outskirtsHint.rationale,
    "hero candidates": compact.worldHeroCandidates,
    "main corridors": compact.mainCorridors,
    ...(compact.stalePockets.length > 0
      ? { "stale pockets": compact.stalePockets }
      : {}),
    ...(compact.cycleKnots.length > 0
      ? { "cycle knots": compact.cycleKnots }
      : {}),
  };
}

function visionToldOf(
  brief: WorldBrief,
  engineBrief: ArchitecturalBrief | undefined,
): Record<string, unknown> {
  return {
    project: brief.project,
    ...(brief.readmeSummary === undefined
      ? {}
      : { summary: brief.readmeSummary }),
    scale: brief.scale,
    archetype: brief.archetype,
    languages: brief.languages,
    ...(brief.packages.length > 0 ? { packages: brief.packages } : {}),
    ...compactVisionFields(engineBrief),
    "top folders": brief.topFolders,
    "top files": brief.topFiles,
    tests: brief.testShare,
    activity: brief.activity,
    complexity: brief.complexityProfile,
    ...(brief.entrypoints.length > 0 ? { entrypoints: brief.entrypoints } : {}),
    ...(brief.coreHubs.length > 0 ? { "core hubs": brief.coreHubs } : {}),
    ...(brief.isolatedPockets.length > 0
      ? { "isolated pockets": brief.isolatedPockets }
      : {}),
    "contrast hint": brief.lushVsBarrenHint,
  };
}

/** Chooses the Stage 0 WorldVision from the repo's Architectural Brief. */
export function visionOf(
  model: CodeModel,
  brief: WorldBrief,
  judge: Judge,
  engineBrief?: ArchitecturalBrief,
): WorldVisionChosen {
  const evidenceTokens = [
    brief.project,
    brief.archetype,
    ...brief.languages,
    ...brief.packages,
    ...brief.topFolders,
    ...brief.topFiles,
    ...brief.entrypoints,
    ...brief.coreHubs,
    brief.activity,
  ];
  const baseSays = evidenceOf(evidenceTokens);
  const says =
    engineBrief === undefined
      ? baseSays
      : combinedEvidence(baseSays, briefEvidenceOf(engineBrief));
  const seed = model.seeds("world:vision");
  const told = visionToldOf(brief, engineBrief);
  const rests = {
    project: brief.project,
    scale: brief.scale,
    languages: brief.languages,
    folders: brief.topFolders,
  };
  const chosen: Record<string, string> = {};
  for (const [name, choice] of Object.entries<Choice>(WORLD_VISION)) {
    chosen[name] = decide(judge, {
      about: VISION_ABOUT,
      name: `vision.${name}`,
      round: ASKED_IN.vision,
      given: VISION_GIVEN,
      ask: choice.ask,
      options: choice.options,
      told,
      rests,
      guess: scoresOf(choice, { says, sway: [[seed, 0.85]] }),
    });
  }
  return chosen as unknown as WorldVisionChosen;
}

// ---------------------------------------------------------------------------
// Hard Compatibility Matrices (WorldVision -> District -> Building/Flora Props)
// ---------------------------------------------------------------------------

const CLIMATE_PALETTE_AFFINITY: Readonly<
  Record<WorldVisionChosen["climate"], readonly string[]>
> = {
  "sunlit-coastal": ["lake", "garden", "orchard", "hill"],
  "golden-pastoral": ["hill", "orchard", "garden", "forest"],
  "crisp-highland": ["moor", "hill", "forest", "lake"],
  "deep-woodland": ["forest", "garden", "moor", "hill"],
  "silver-estuary": ["lake", "moor", "forest", "garden"],
};

const ROOT_VERNACULAR_AFFINITY: Readonly<
  Record<WorldVisionChosen["vernacularRoot"], readonly DistrictVernacular[]>
> = {
  "timber-and-tile": ["halftimber", "shingle", "slate", "thatch"],
  "stone-and-slate": ["slate", "turf", "halftimber", "shingle"],
  "limewash-and-terracotta": ["villa", "thatch", "halftimber", "shingle"],
  "woodland-shingle": ["shingle", "turf", "halftimber", "slate"],
  "meadow-thatch": ["thatch", "villa", "halftimber", "shingle"],
};

const BIOME_ECOLOGY_AFFINITY: Readonly<
  Record<WorldVisionChosen["floraBiome"], readonly DistrictEcology[]>
> = {
  "english-downs": [
    "cottage-garden",
    "orchard-meadow",
    "walled-civic",
    "woodland-moss",
  ],
  "ancient-sylvan": [
    "woodland-moss",
    "walled-civic",
    "waterside-willow",
    "highland-heath",
  ],
  "northern-conifer": [
    "highland-heath",
    "woodland-moss",
    "walled-civic",
    "waterside-willow",
  ],
  "wetland-willow": [
    "waterside-willow",
    "woodland-moss",
    "orchard-meadow",
    "cottage-garden",
  ],
  "blossom-orchard": [
    "orchard-meadow",
    "cottage-garden",
    "walled-civic",
    "waterside-willow",
  ],
};

function preferredForVision(
  vision: WorldVisionChosen,
  choiceName: string,
): readonly string[] | undefined {
  if (choiceName === "palette") return CLIMATE_PALETTE_AFFINITY[vision.climate];
  if (choiceName === "vernacular") {
    return ROOT_VERNACULAR_AFFINITY[vision.vernacularRoot];
  }
  if (choiceName === "ecology") {
    return BIOME_ECOLOGY_AFFINITY[vision.floraBiome];
  }
  return undefined;
}

/** Gentle WorldVision-to-District affinity leaning (keeps strong neighbor diversity while binding the country into one coherent world). */
export function visionDistrictLeaning(
  vision: WorldVisionChosen,
  choiceName: string,
  options: readonly string[],
): Record<string, number> {
  const preferred = preferredForVision(vision, choiceName);
  if (preferred === undefined) return {};
  const rankBonus = [0.75, 0.45, 0.2, 0.2];
  return Object.fromEntries(
    options.map((opt) => {
      const idx = preferred.indexOf(opt);
      return [opt, idx >= 0 ? (rankBonus[idx] ?? 0.2) : -0.35];
    }),
  );
}

/**
 * Harmonious architectural cousins per DistrictVernacular.
 * Any `home.tradition` outside this list is strictly excluded (-99).
 */
export const VERNACULAR_ALLOWED_TRADITIONS: Readonly<
  Record<DistrictVernacular, readonly string[]>
> = {
  halftimber: ["halftimber", "shingle", "slate"],
  slate: ["slate", "halftimber", "turf"],
  villa: ["villa", "thatch", "halftimber"],
  thatch: ["thatch", "shingle", "villa"],
  shingle: ["shingle", "halftimber", "thatch"],
  turf: ["turf", "slate", "shingle"],
};

const CIVIC_THEME_WORKING: Readonly<Record<CivicTheme, readonly string[]>> = {
  "foundry-craft": ["workshop", "windmill", "granary", "watermill"],
  "scholarly-archive": ["archive", "observatory", "bell-tower", "granary"],
  "harbor-exchange": ["watermill", "lighthouse", "granary", "workshop"],
  "garden-conservatory": ["greenhouse", "windmill", "archive", "bell-tower"],
  "walled-citadel": ["bell-tower", "observatory", "granary", "archive"],
  "ancient-sanctuary": ["archive", "granary", "windmill", "bell-tower"],
};

const CIVIC_THEME_CIVIC: Readonly<Record<CivicTheme, readonly string[]>> = {
  "foundry-craft": [
    "covered-bridge",
    "aqueduct-arch",
    "market-stall",
    "sundial",
  ],
  "scholarly-archive": ["sundial", "fountain", "abbey", "gazebo"],
  "harbor-exchange": [
    "covered-bridge",
    "market-stall",
    "aqueduct-arch",
    "fountain",
  ],
  "garden-conservatory": ["gazebo", "fountain", "sundial", "market-stall"],
  "walled-citadel": ["aqueduct-arch", "abbey", "sundial", "fountain"],
  "ancient-sanctuary": ["abbey", "aqueduct-arch", "covered-bridge", "sundial"],
};

/** Hard ecological whitelists per DistrictEcology (anything outside gets -99). */
export interface EcologyWhitelist {
  readonly "wilding.kind": readonly string[];
  readonly "tree.species": readonly string[];
  readonly "shrub.form": readonly string[];
  readonly "flowers.planting": readonly string[];
  readonly "yardcraft.kind": readonly string[];
  readonly "rock.form": readonly string[];
}

export const ECOLOGY_WHITELIST: Readonly<
  Record<DistrictEcology, EcologyWhitelist>
> = {
  "woodland-moss": {
    "wilding.kind": ["hollow-log", "mushroom-ring"],
    "tree.species": ["oak", "beech", "cedar", "elder", "maple"],
    "shrub.form": ["fern", "bramble", "berry", "juniper"],
    "flowers.planting": ["bluebells", "foxgloves", "daisies"],
    "yardcraft.kind": ["brick-oven", "dovecote"],
    "rock.form": ["mossy", "boulders", "standing", "steps"],
  },
  "cottage-garden": {
    "wilding.kind": ["sunflower-scarecrow", "cypress-row"],
    "tree.species": ["lime", "maple", "blossom", "oak", "birch"],
    "shrub.form": ["cottage", "hydrangea", "rose", "lilac"],
    "flowers.planting": ["border", "lavender", "spires", "lilies"],
    "yardcraft.kind": ["pergola", "brick-oven", "dovecote", "trellis-row"],
    "rock.form": ["wall", "steps", "boulders"],
  },
  "highland-heath": {
    "wilding.kind": ["chalk-outcrop", "hollow-log"],
    "tree.species": ["fir", "pine", "thorn", "birch", "cedar"],
    "shrub.form": ["broom", "juniper", "bramble", "berry"],
    "flowers.planting": ["poppies", "daisies", "meadow"],
    "yardcraft.kind": ["brick-oven", "haystack", "dovecote"],
    "rock.form": ["slabs", "cairn", "standing", "boulders", "wall"],
  },
  "waterside-willow": {
    "wilding.kind": ["bamboo-grove", "hollow-log", "mushroom-ring"],
    "tree.species": ["willow", "poplar", "birch", "lime", "oak"],
    "shrub.form": ["fern", "bramble", "lilac", "hydrangea"],
    "flowers.planting": ["irises", "bluebells", "meadow", "daisies"],
    "yardcraft.kind": ["dovecote", "brick-oven", "pergola"],
    "rock.form": ["mossy", "steps", "boulders"],
  },
  "orchard-meadow": {
    "wilding.kind": ["sunflower-scarecrow", "chalk-outcrop"],
    "tree.species": ["blossom", "maple", "lime", "birch", "oak"],
    "shrub.form": ["cottage", "rose", "lilac", "broom"],
    "flowers.planting": ["meadow", "lavender", "daisies", "poppies", "spires"],
    "yardcraft.kind": ["trellis-row", "haystack", "pergola"],
    "rock.form": ["boulders", "wall", "steps"],
  },
  "walled-civic": {
    "wilding.kind": ["cypress-row", "chalk-outcrop"],
    "tree.species": ["oak", "cedar", "beech", "poplar", "lime"],
    "shrub.form": ["topiary", "berry", "lilac", "rose"],
    "flowers.planting": ["lilies", "lavender", "border", "spires"],
    "yardcraft.kind": ["dovecote", "pergola", "trellis-row"],
    "rock.form": ["wall", "steps", "slabs", "standing"],
  },
};

const WATER_GATED: Readonly<Record<string, ReadonlySet<string>>> = {
  "working.kind": new Set(["watermill", "lighthouse"]),
  "civic.kind": new Set(["covered-bridge"]),
};

function traditionLeaning(
  vernacular: DistrictVernacular,
  options: readonly string[],
): Record<string, number> {
  const allowed = VERNACULAR_ALLOWED_TRADITIONS[vernacular];
  return Object.fromEntries(
    options.map((opt) => {
      if (opt === vernacular) return [opt, 3.0];
      return [opt, allowed.includes(opt) ? 0.0 : -99];
    }),
  );
}

function themedBuildingLeaning(
  fullName: string,
  preferred: readonly string[],
  options: readonly string[],
  hasWater: boolean,
): Record<string, number> {
  const gated = WATER_GATED[fullName];
  const lean: Record<string, number> = {};
  for (const opt of options) {
    if (!hasWater && gated?.has(opt) === true) lean[opt] = -99;
    else if (preferred.includes(opt)) lean[opt] = 1.6;
  }
  return lean;
}

function whitelistLeaning(
  allowed: readonly string[],
  options: readonly string[],
): Record<string, number> {
  const rankBonus = [0.7, 0.35];
  return Object.fromEntries(
    options.map((opt) => {
      const idx = allowed.indexOf(opt);
      return [opt, idx < 0 ? -99 : (rankBonus[idx] ?? 0)];
    }),
  );
}

/**
 * Computes hard district compatibility leaning for any block choice (`looks` round):
 * enforces district architectural vernacular, hard water gating on coastal/river
 * buildings, civic theme affinity, and hard ecological whitelists (-99 outside kit).
 */
export function districtChoiceLeaning(
  kit: DistrictKitChosen,
  blockId: string,
  choiceName: string,
  options: readonly string[],
  nearWater: boolean,
  isCoastalOrWetRegion: boolean,
): Record<string, number> {
  const fullName = `${blockId}.${choiceName}`;
  const hasWater = nearWater || isCoastalOrWetRegion;
  if (fullName === "home.tradition") {
    return traditionLeaning(kit.vernacular, options);
  }
  if (fullName === "working.kind") {
    return themedBuildingLeaning(
      fullName,
      CIVIC_THEME_WORKING[kit.civicTheme],
      options,
      hasWater,
    );
  }
  if (fullName === "civic.kind") {
    return themedBuildingLeaning(
      fullName,
      CIVIC_THEME_CIVIC[kit.civicTheme],
      options,
      hasWater,
    );
  }
  const whitelist = ECOLOGY_WHITELIST[kit.ecology];
  if (fullName in whitelist) {
    return whitelistLeaning(
      whitelist[fullName as keyof EcologyWhitelist],
      options,
    );
  }
  return {};
}

function ecologyViolation(
  ecology: DistrictEcology,
  kind: string,
  chosen: Readonly<Record<string, string>>,
): string | null {
  for (const [choiceKey, allowed] of Object.entries(
    ECOLOGY_WHITELIST[ecology],
  )) {
    const [bId, field] = choiceKey.split(".") as [string, string];
    const value = chosen[field];
    if (kind === bId && value !== undefined && !allowed.includes(value)) {
      return `${choiceKey}=${value} clashes with ecology ${ecology}`;
    }
  }
  return null;
}

/** Checks whether a placed item's chosen option violates its district's ecological or vernacular kit. */
export function propViolatesDistrictKit(
  kit: DistrictKitChosen,
  kind: string,
  chosen: Readonly<Record<string, string>>,
  hasWater: boolean,
): string | null {
  const tradition = chosen.tradition;
  if (kind === "home" && tradition !== undefined) {
    if (!VERNACULAR_ALLOWED_TRADITIONS[kit.vernacular].includes(tradition)) {
      return `home.tradition=${tradition} clashes with vernacular ${kit.vernacular}`;
    }
  }
  const gated = WATER_GATED[`${kind}.kind`];
  if (
    !hasWater &&
    chosen.kind !== undefined &&
    gated?.has(chosen.kind) === true
  ) {
    return `${kind}.kind=${chosen.kind} placed dry inland without water`;
  }
  return ecologyViolation(kit.ecology, kind, chosen);
}

/** Human-readable summary of WorldVision for Jev's `state.vision` context in Stages 1–2. */
export function describeVision(
  vision: WorldVisionChosen,
  outskirts: Readonly<Record<string, string>>,
): Record<string, string> {
  return {
    climate: `${vision.climate} (${WORLD_VISION.climate.options[vision.climate]})`,
    vernacularRoot: `${vision.vernacularRoot} (${WORLD_VISION.vernacularRoot.options[vision.vernacularRoot]})`,
    floraBiome: `${vision.floraBiome} (${WORLD_VISION.floraBiome.options[vision.floraBiome]})`,
    vitalityStory: `${vision.vitalityStory} (${WORLD_VISION.vitalityStory.options[vision.vitalityStory]})`,
    coast: `${outskirts.exposure ?? "wide-bay"} (${outskirts.shore ?? "mixed"}), horizon ${outskirts.horizon ?? "ranges"}, waters ${outskirts.waters ?? "balanced"}`,
  };
}

/** Human-readable summary of a District's settled blueprint for Jev's `state.district` context in Stage 2b. */
export function describeDistrict(
  name: string,
  palette: string,
  chosen: Readonly<Record<string, string>>,
): Record<string, string> {
  return {
    district: name,
    palette,
    landform: chosen.landform ?? "rolling-downs",
    ground: chosen.ground ?? "short-turf",
    water: chosen.water ?? "dry",
    woodland: chosen.woodland ?? "copses",
    settling: chosen.settling ?? "hamlet",
    vernacular: chosen.vernacular ?? "halftimber",
    ecology: chosen.ecology ?? "cottage-garden",
    civicTheme: chosen.civicTheme ?? "foundry-craft",
  };
}
