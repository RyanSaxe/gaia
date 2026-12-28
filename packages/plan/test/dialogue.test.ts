import {
  CATALOG,
  DISTRICT_KIT,
  type DistrictKitChosen,
  WORLD_VISION,
  briefEvidenceOf,
  briefForJev,
  clusterForDir,
  compose,
  evidenceOf,
  judgedSoFar,
  propViolatesDistrictKit,
  scoresOf,
} from "@gaia/plan";
import type { ArchitecturalBrief } from "@gaia/schema";
import { describe, expect, it } from "vitest";
import { project } from "./project.ts";

const SLOW = 60_000;

const SAMPLE_ENGINE_BRIEF: ArchitecturalBrief = {
  schemaVersion: 1,
  project: {
    projectId: "demo-id",
    name: "multi-subsystem",
    readmeSummary: "A split Rust engine and TypeScript visual renderer.",
    archetype: "engine-and-app-split",
    scale: "medium",
    languages: [
      { name: "typescript", files: 45, lines: 4500, share: 0.75 },
      { name: "rust", files: 15, lines: 1500, share: 0.25 },
    ],
    externalStack: {
      js: ["electron", "three", "vite"],
      rust: ["serde", "tree-sitter"],
    },
    totals: {
      dirs: 6,
      files: 60,
      prodCodeFiles: 48,
      testFiles: 12,
      testHelperFiles: 0,
      lines: 6000,
      defs: 180,
      resolvedEdges: 90,
      pendingRefs: 0,
    },
  },
  outskirtsHint: {
    exposure: "twin-bays",
    shore: "mixed",
    horizon: "highlands",
    waters: "abundant",
    rationale: "Split Rust engine and TS UI bridged over JSON-RPC.",
  },
  worldHeroCandidates: [
    {
      clusterId: "engine",
      role: "core-engine",
      hubCentrality: 1,
      lines: 1500,
      reason: "L0 core-engine, centrality=1.00",
    },
  ],
  clusters: [
    {
      id: "engine",
      name: "engine",
      entityForm: "crate",
      primaryLanguage: "rust",
      role: "core-engine",
      layer: 0,
      flowDepth: 0,
      hubCentrality: 1,
      files: 12,
      prodCodeFiles: 12,
      lines: 1500,
      afferent: 2,
      efferent: 0,
      instability: 0,
      couplingLevel: "moderate",
      internalEdgeDensity: 1.5,
      cycleFileCount: 0,
      bridgePeers: ["ui"],
      tests: {
        state: "well-guarded",
        testFiles: 0,
        externallyTested: 0,
        inlineTested: 10,
        coveredShare: 0.83,
      },
      astProfile: {
        cyclomaticPer100Loc: 5.5,
        maxNestingDepth: 4,
        unsafeOrConcurrentBlocks: 0,
        exportRatio: 0.4,
        docCoverageOnExports: 0.8,
        typeToActionRatio: 0.3,
      },
      geographyHint: {
        elevation: "summit-tor",
        vernacular: "woodland-sanctuary",
        ecology: "lush-thriving",
      },
      keyFiles: ["engine/mod_0.ts"],
    },
    {
      id: "ui",
      name: "ui",
      entityForm: "package",
      primaryLanguage: "typescript",
      role: "entrypoint",
      layer: 1,
      flowDepth: 1,
      hubCentrality: 0.4,
      files: 12,
      prodCodeFiles: 12,
      lines: 1200,
      afferent: 0,
      efferent: 1,
      instability: 1,
      couplingLevel: "loose",
      internalEdgeDensity: 1.1,
      cycleFileCount: 0,
      bridgePeers: ["engine"],
      tests: {
        state: "partially-tested",
        testFiles: 2,
        externallyTested: 5,
        inlineTested: 0,
        coveredShare: 0.42,
      },
      astProfile: {
        cyclomaticPer100Loc: 4.2,
        maxNestingDepth: 3,
        unsafeOrConcurrentBlocks: 0,
        exportRatio: 0.35,
        docCoverageOnExports: 0.5,
        typeToActionRatio: 0.2,
      },
      geographyHint: {
        elevation: "high-ridge",
        vernacular: "garden-village",
        ecology: "lush-thriving",
      },
      keyFiles: ["ui/mod_1.ts"],
    },
  ],
  corridors: [
    {
      from: "engine",
      to: "ui",
      weight: 18.4,
      imports: 0,
      calls: 0,
      coCommits: 14,
      jaccard: 0.33,
      class: "bridge-crossing",
      geographyCue: "stone-bridge",
    },
  ],
  hotspots: [],
  untestedHotspots: [],
  cycles: [],
  cochangePairs: [
    {
      a: "engine",
      b: "ui",
      coCommits: 14,
      jaccard: 0.33,
      crossLanguage: true,
    },
  ],
  stalePockets: [],
  isolatedSubtrees: [],
};

const briefFor = (
  archetype: ArchitecturalBrief["project"]["archetype"],
  outskirtsHint: ArchitecturalBrief["outskirtsHint"],
): ArchitecturalBrief => ({
  ...SAMPLE_ENGINE_BRIEF,
  project: { ...SAMPLE_ENGINE_BRIEF.project, archetype },
  outskirtsHint,
});

const rootFormOf = (
  plan: ReturnType<typeof compose>["plan"],
): string | undefined =>
  plan.placed.find((p) => p.seat === "heart" && p.region === 0)?.chosen.form;

const multiSubsystemGraph = project(
  Array.from({ length: 60 }, (_, i) => {
    const folder = ["engine/", "ui/", "cli/", "docs/", "tests/"][i % 5];
    return `${folder}mod_${i}.ts`;
  }),
  "multi-subsystem",
);

describe("coherent multi-stage Jev dialogue contracts", () => {
  it(
    "produces zero ecological or architectural kit violations across the entire plan",
    () => {
      const { plan } = compose(multiSubsystemGraph, CATALOG);
      expect(plan.vision).toBeDefined();
      const violations: string[] = [];
      for (const item of plan.placed) {
        const region = plan.regions[item.region];
        if (region === undefined) continue;
        const kit = {
          vernacular: region.chosen.vernacular,
          ecology: region.chosen.ecology,
          civicTheme: region.chosen.civicTheme,
        } as DistrictKitChosen;
        const hasWater =
          region.chosen.water !== "dry" ||
          plan.ground.waters.some(
            (w) =>
              Math.hypot(w.at[0] - item.x, w.at[1] - item.z) <= w.radius + 14,
          );
        const problem = propViolatesDistrictKit(
          kit,
          item.kind,
          item.chosen,
          hasWater,
        );
        if (problem !== null) violations.push(`${item.entity.id}: ${problem}`);
      }
      expect(violations).toEqual([]);
    },
    SLOW,
  );

  it("preserves ideas.ts stand-in word parity on every WORLD_VISION and DISTRICT_KIT option", () => {
    const allCodeWords = [
      "legacy",
      "stream",
      "core",
      "build",
      "docs",
      "ui",
      "test",
      "auth",
    ];
    const says = evidenceOf(allCodeWords);
    for (const [groupName, group] of Object.entries({
      ...WORLD_VISION,
      ...DISTRICT_KIT,
    })) {
      const scores = scoresOf(group, { says, sway: [] });
      for (const [opt, score] of Object.entries(scores)) {
        expect(
          score,
          `${groupName}.${opt} should match IDEAS place vocabulary`,
        ).toBeGreaterThan(0);
      }
    }
  });

  it(
    "slashes open Jev request & question volume dramatically in coherent mode vs full mode",
    () => {
      const full = judgedSoFar({
        graph: multiSubsystemGraph,
        catalog: CATALOG,
        says: {},
        mode: "full",
      });
      const coherent = judgedSoFar({
        graph: multiSubsystemGraph,
        catalog: CATALOG,
        says: {},
        mode: "coherent",
      });
      const fullQs = full.open.reduce(
        (n, o) => n + Object.keys(o.questions).length,
        0,
      );
      const coherentQs = coherent.open.reduce(
        (n, o) => n + Object.keys(o.questions).length,
        0,
      );
      expect(coherentQs).toBeLessThan(fullQs * 0.25);
      expect(coherent.open.length).toBeLessThan(full.open.length);
    },
    SLOW,
  );

  it(
    "projects Rust ArchitecturalBrief into compact Jev state and stand-in evidence cleanly",
    () => {
      const compact = briefForJev(SAMPLE_ENGINE_BRIEF);
      expect(compact.project.summary).toBe(
        SAMPLE_ENGINE_BRIEF.project.readmeSummary,
      );
      expect(compact.mainCorridors).toEqual([
        "engine <-> ui (bridge-crossing: stone-bridge)",
      ]);
      const engineCluster = clusterForDir(SAMPLE_ENGINE_BRIEF, "engine");
      expect(engineCluster?.id).toBe("engine");

      const worldEvidence = briefEvidenceOf(SAMPLE_ENGINE_BRIEF);
      expect(worldEvidence.core).toBeGreaterThan(0);
      expect(worldEvidence.bright).toBeGreaterThan(0);

      const clusterEvidence = briefEvidenceOf(
        SAMPLE_ENGINE_BRIEF,
        engineCluster,
      );
      expect(clusterEvidence.core).toBeGreaterThan(worldEvidence.core ?? 0);

      const { plan } = compose(
        multiSubsystemGraph,
        CATALOG,
        undefined,
        undefined,
        SAMPLE_ENGINE_BRIEF,
      );
      expect(plan.vision).toBeDefined();

      const judged = judgedSoFar({
        graph: multiSubsystemGraph,
        catalog: CATALOG,
        says: {},
        brief: SAMPLE_ENGINE_BRIEF,
      });
      const visionReq = judged.open.find(
        (o) =>
          "whole world" in
          (o.request.state as { things: Record<string, unknown> }).things,
      );
      expect(visionReq).toBeDefined();
      if (visionReq === undefined) return;
      const wholeWorld = (
        visionReq.request.state as {
          things: { "whole world": Record<string, unknown> };
        }
      ).things["whole world"];
      expect(wholeWorld.summary).toBe(
        SAMPLE_ENGINE_BRIEF.project.readmeSummary,
      );
      expect(wholeWorld["main corridors"]).toEqual([
        "engine <-> ui (bridge-crossing: stone-bridge)",
      ]);
      expect(wholeWorld).not.toHaveProperty("outskirts hint");
      expect(wholeWorld["geography rationale"]).toBe(
        SAMPLE_ENGINE_BRIEF.outskirtsHint.rationale,
      );
      const outskirtsThing = (
        visionReq.request.state as {
          things: { "world outskirts": Record<string, unknown> };
        }
      ).things["world outskirts"];
      expect(outskirtsThing).toBeDefined();
      expect(outskirtsThing).not.toHaveProperty("outskirts hint");
      expect(outskirtsThing["structural geography"]).toBe(
        SAMPLE_ENGINE_BRIEF.outskirtsHint.rationale,
      );
    },
    SLOW,
  );

  it(
    "disambiguates colliding district names and never names a district or landmark bare src",
    () => {
      const colliding = project(
        [
          ...Array.from({ length: 24 }, (_, i) => `src/m${i}.ts`),
          ...Array.from(
            { length: 24 },
            (_, i) => `app/renderer/terrain/r${i}.ts`,
          ),
          ...Array.from(
            { length: 24 },
            (_, i) => `packages/terrain/src/p${i}.ts`,
          ),
          ...Array.from(
            { length: 24 },
            (_, i) => `packages/world/src/w${i}.ts`,
          ),
        ],
        "colliding-demo",
      );
      const { plan } = compose(colliding, CATALOG);
      const lowerNames = plan.regions.map((r) => r.name.toLowerCase());
      expect(new Set(lowerNames).size).toBe(lowerNames.length);
      expect(lowerNames).not.toContain("src");
      const hearts = plan.placed.filter((p) => p.seat === "heart");
      for (const heart of hearts) {
        expect(heart.entity.name.toLowerCase()).not.toBe("src");
      }
    },
    SLOW,
  );

  it(
    "differentiates root landmarks and outskirts by archetype and avoids weathered turf on healthy districts",
    () => {
      const libPlan = compose(
        multiSubsystemGraph,
        CATALOG,
        undefined,
        undefined,
        briefFor("pure-library", {
          exposure: "sheltered",
          shore: "cliffs",
          horizon: "crags",
          waters: "spare",
          rationale: "PureLibrary architecture.",
        }),
      ).plan;
      const cliPlan = compose(
        multiSubsystemGraph,
        CATALOG,
        undefined,
        undefined,
        briefFor("cli-tool", {
          exposure: "cove",
          shore: "mixed",
          horizon: "ranges",
          waters: "balanced",
          rationale: "CliTool architecture.",
        }),
      ).plan;
      const docsPlan = compose(
        multiSubsystemGraph,
        CATALOG,
        undefined,
        undefined,
        briefFor("docs-or-content", {
          exposure: "wide-bay",
          shore: "beaches",
          horizon: "low-downs",
          waters: "spare",
          rationale: "DocsOrContent architecture.",
        }),
      ).plan;

      expect(rootFormOf(libPlan)).not.toBe("hall");
      expect(rootFormOf(cliPlan)).not.toBe("hall");
      expect(rootFormOf(docsPlan)).not.toBe("hall");
      expect(
        new Set([
          libPlan.outskirts?.exposure,
          cliPlan.outskirts?.exposure,
          docsPlan.outskirts?.exposure,
        ]).size,
      ).toBeGreaterThanOrEqual(2);

      // Healthy active districts (default quality > 0.58) should not adopt weathered turf vernacular.
      for (const region of cliPlan.regions) {
        if (region.quality >= 0.58) {
          expect(region.chosen.vernacular).not.toBe("turf");
          expect(region.chosen.civicTheme).not.toBe("ancient-sanctuary");
        }
      }
    },
    SLOW,
  );
});
