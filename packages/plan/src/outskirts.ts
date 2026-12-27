// The wild outskirts and water character of a whole world: independent axes
// chosen in round 1 so combining them with each world's seed yields endlessly
// varied, natural coastlines, horizons and inland waters.

import type { Choice, Choices, Chosen } from "./blocks.ts";
import { evidenceOf, scoresOf } from "./ideas.ts";
import { ASKED_IN, type Judge, decide } from "./judge.ts";
import type { CodeModel } from "./model.ts";
import { byText } from "./numbers.ts";

export const OUTSKIRTS_ABOUT = "world:outskirts";

export const OUTSKIRTS = {
  exposure: {
    ask: "How does the outer edge of this country meet the sea and the hills?",
    options: {
      sheltered:
        "deeply sheltered by surrounding hills, opening at most through a narrow fjord or low pass, for self-contained code that keeps to itself",
      cove: "one deep sheltered cove tucked between bold enclosing headlands, with hills behind the other sides, for a close-knit project with one clear entry",
      "wide-bay":
        "a sweeping coastal bay of coves and headlands looking out over open water, for code that meets users or the outside world broadly",
      "twin-bays":
        "two scalloped bays divided by a bold central headland reaching into the sea, for a project with two distinct halves or sides",
      headland:
        "an exposed peninsula headland where the coast wraps wide around the seaward flank, for outward-facing code that looks out in many directions",
    },
  },
  shore: {
    ask: "What is the shore like where the land meets the sea?",
    options: {
      beaches:
        "broad pale sandy coves and low dunes under soft green brows, for welcoming, gentle or visual code",
      mixed:
        "sandy bays alternating with steep turfed headlands and sea rocks, for balanced code with varied parts",
      cliffs:
        "tall rocky sea cliffs and jutting spurs with narrow shingle coves between them, for strict, hardened or low-level code",
      estuary:
        "wide tidal sands, low marshy banks and long gentle approaches to the water, for code through which streams, data or messages flow",
    },
  },
  horizon: {
    ask: "What rises beyond the rim of the country on the distant horizon?",
    options: {
      "low-downs":
        "gentle rolling downs fading softly into wide sky and haze, for light, plain or airy code",
      ranges:
        "layered hills climbing range behind range into the distance, for broad multi-part code",
      highlands:
        "soaring high moorland ridges and steep surrounding backs framing the sky, for deep, ambitious or foundational systems",
      crags:
        "steep craggy foothills and broken rocky shoulders standing close behind the rim, for sharp, strict or rugged technical code",
    },
  },
  waters: {
    ask: "How generously do lakes, pools and wetlands spread across the inland country?",
    options: {
      spare:
        "modest clear water tucked among broad dry hills and open meadows, for compact or self-contained code",
      balanced:
        "a generous main lake with scattered regional pools and winding brooks, for a varied codebase",
      abundant:
        "a wide sweeping lake and ample regional meres, marshes and streams, for a large or data-rich codebase with much flowing through it",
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
  "These choices shape the wild outskirts around the whole project—its coast, shore, distant skyline and inland waters. Mix and match each axis independently to fit the project's character.";

/** Chooses the composable outskirts axes for a world in round 1. */
export function outskirtsOf(model: CodeModel, judge: Judge): OutskirtsChosen {
  const topDirs = model.root.dirs.map((d) => d.entity.name).toSorted(byText);
  const topFiles = model.root.files.map((f) => f.entity.name).toSorted(byText);
  const says = evidenceOf([model.name, ...topDirs, ...topFiles]);
  const seed = model.seeds("outskirts");
  const told = {
    project: model.name,
    "top folders": topDirs.slice(0, 12),
    "top files": topFiles.slice(0, 8),
  };
  const rests = {
    project: model.name,
    folders: topDirs.slice(0, 12),
  };
  const chosen: Record<string, string> = {};
  for (const [name, choice] of Object.entries<Choice>(OUTSKIRTS)) {
    chosen[name] = decide(judge, {
      about: OUTSKIRTS_ABOUT,
      name: `outskirts.${name}`,
      round: ASKED_IN.regions,
      given: GIVEN,
      ask: choice.ask,
      options: choice.options,
      told,
      rests,
      guess: scoresOf(choice, { says, sway: [[seed, 0.9]] }),
    });
  }
  return chosen as unknown as OutskirtsChosen;
}
