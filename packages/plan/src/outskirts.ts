// The wild outskirts and water character of a whole world: independent axes
// chosen in round 1 so combining them with each world's seed yields endlessly
// varied, natural coastlines, horizons and inland waters.

import type { ArchitecturalBrief } from "@gaia/schema";
import type { Choice, Choices, Chosen } from "./blocks.ts";
import type { WorldBrief } from "./brief.ts";
import {
  briefEvidenceOf,
  combinedEvidence,
  evidenceOf,
  scoresOf,
} from "./ideas.ts";
import { ASKED_IN, type Judge, decide } from "./judge.ts";
import type { CodeModel } from "./model.ts";
import { byText } from "./numbers.ts";

export const OUTSKIRTS_ABOUT = "world:outskirts";

export const OUTSKIRTS = {
  exposure: {
    ask: "How does the outer edge of this country meet the sea and the hills?",
    options: {
      sheltered:
        "deeply sheltered by surrounding hills, opening at most through a narrow fjord or pass, for closed, internal, pure libraries, math kernels, compilers, databases, or hardened engines",
      cove: "one deep sheltered cove tucked between bold headlands with hills behind, for focused CLI tools, terminal plugins, or single-entry developer utilities",
      "wide-bay":
        "a sweeping coastal bay of coves and headlands looking out over open water, for welcoming web directories, documentation sites, design systems, creative tools, or visual products that open broadly to people",
      "twin-bays":
        "two scalloped bays divided by a bold central headland reaching into the sea, for split-architecture projects with two major halves: frontend and backend, client and server, engine and app, or code and docs",
      headland:
        "an exposed peninsula headland where the coast wraps wide around the seaward flank, for outward-facing interactive apps, API gateways, SDKs, streaming brokers, or connector ecosystems projecting outward in many directions",
    },
  },
  shore: {
    ask: "What is the shore like where the land meets the sea?",
    options: {
      beaches:
        "broad pale sandy coves and low dunes under soft green brows, for welcoming, gentle, visual, or documentation-centered code",
      mixed:
        "sandy bays alternating with steep turfed headlands and sea rocks, for balanced multi-purpose code with varied craft",
      cliffs:
        "tall rocky sea cliffs and jutting spurs with narrow shingle coves between them, for strict, hardened, safety-critical, or low-level systems code",
      estuary:
        "wide tidal sands, low marshy banks and long gentle approaches to the water, for code through which streams, data, requests, or messages flow",
    },
  },
  horizon: {
    ask: "What rises beyond the rim of the country on the distant horizon?",
    options: {
      "low-downs":
        "gentle rolling downs fading softly into wide sky and haze, for light, airy, or human-facing projects: docs, static web directories, UI kits, or small editor plugins",
      ranges:
        "layered hills climbing range behind range into the distance, for multi-module applications, multi-package CLIs, data pipelines, or platforms with cooperating domains",
      highlands:
        "soaring high moorland ridges and steep surrounding backs framing the sky, for ambitious, deep, or world-scale systems: engines, runtimes, or complex multi-language platforms",
      crags:
        "steep craggy foothills and broken rocky shoulders standing close behind the rim, for pure libraries, math kernels, databases, storage engines, crypto, or strict validators",
    },
  },
  waters: {
    ask: "How generously do lakes, pools and wetlands spread across the inland country?",
    options: {
      spare:
        "modest clear water tucked among broad dry hills and open meadows, for compact, static, or self-contained code",
      balanced:
        "a generous main lake with scattered regional pools and winding brooks, for a varied codebase",
      abundant:
        "a wide sweeping lake and ample regional meres, marshes and streams, for a large or data-rich codebase with streams, pipelines, or messages flowing through it",
    },
  },
} as const satisfies Choices;

export type OutskirtsChosen = Chosen<typeof OUTSKIRTS>;

export const DEFAULT_OUTSKIRTS: OutskirtsChosen = {
  exposure: "wide-bay",
  shore: "mixed",
  horizon: "ranges",
  waters: "balanced",
};

const GIVEN =
  "These choices shape the wild outskirts around the whole project—its coast, shore, distant skyline and inland waters. Weigh the project's purpose, README summary, scale, architecture, and structure independently for each axis rather than copying defaults.";

function structuralGeographyOf(
  engineBrief: ArchitecturalBrief,
): Record<string, unknown> {
  const bridges = engineBrief.corridors.filter(
    (c) => c.class === "bridge-crossing",
  ).length;
  const maxLayer = engineBrief.clusters.reduce(
    (m, c) => Math.max(m, c.layer),
    0,
  );
  const stack: Record<string, readonly string[]> = {};
  for (const [family, deps] of Object.entries(
    engineBrief.project.externalStack,
  )) {
    if (deps.length > 0) stack[family] = deps.slice(0, 6);
  }
  return {
    "structural geography": engineBrief.outskirtsHint.rationale,
    subsystems: engineBrief.clusters.length,
    "dependency depth": `L0..L${maxLayer}`,
    corridors: engineBrief.corridors.length,
    ...(bridges > 0 ? { "cross-language bridges": bridges } : {}),
    ...(Object.keys(stack).length > 0 ? { stack } : {}),
  };
}

function outskirtsHintLeaning(
  engineBrief: ArchitecturalBrief | undefined,
  name: keyof typeof OUTSKIRTS,
): Record<string, number> {
  const hinted = engineBrief?.outskirtsHint[name];
  return hinted === undefined ? {} : { [hinted]: 1.15 };
}

/** Chooses the composable outskirts axes for a world in Stage 0 (informed by the Architectural Brief when available). */
export function outskirtsOf(
  model: CodeModel,
  judge: Judge,
  brief?: WorldBrief,
  engineBrief?: ArchitecturalBrief,
): OutskirtsChosen {
  const topDirs = model.root.dirs.map((d) => d.entity.name).toSorted(byText);
  const topFiles = model.root.files.map((f) => f.entity.name).toSorted(byText);
  const baseSays = evidenceOf([
    model.name,
    ...(brief ? [brief.archetype, ...brief.languages, ...brief.packages] : []),
    ...topDirs,
    ...topFiles,
  ]);
  const says =
    engineBrief === undefined
      ? baseSays
      : combinedEvidence(baseSays, briefEvidenceOf(engineBrief));
  const seed = model.seeds("outskirts");
  const told = {
    project: model.name,
    ...(brief?.readmeSummary === undefined
      ? {}
      : { summary: brief.readmeSummary }),
    ...(brief
      ? {
          scale: brief.scale,
          archetype: brief.archetype,
          languages: brief.languages,
          ...(brief.packages.length > 0 ? { packages: brief.packages } : {}),
          activity: brief.activity,
          tests: brief.testShare,
        }
      : {}),
    ...(engineBrief === undefined ? {} : structuralGeographyOf(engineBrief)),
    "top folders": topDirs.slice(0, 12),
    "top files": topFiles.slice(0, 8),
  };
  const rests = {
    project: model.name,
    folders: topDirs.slice(0, 12),
  };
  const chosen: Record<string, string> = {};
  for (const [name, choice] of Object.entries<Choice>(OUTSKIRTS)) {
    chosen[name] = decide(
      judge,
      {
        about: OUTSKIRTS_ABOUT,
        name: `outskirts.${name}`,
        round: ASKED_IN.vision,
        given: GIVEN,
        ask: choice.ask,
        options: choice.options,
        told,
        rests,
        guess: scoresOf(choice, { says, sway: [[seed, 0.9]] }),
      },
      outskirtsHintLeaning(engineBrief, name as keyof typeof OUTSKIRTS),
    );
  }
  return chosen as unknown as OutskirtsChosen;
}
