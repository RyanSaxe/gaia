// Computes a deterministic Architectural Brief from the code graph and model
// before world planning starts (Stage 0, $0.00 LLM cost). Accepts an optional
// engine-supplied brief when the Rust engine provides `project.brief`.

import type {
  ArchitecturalBrief,
  ClusterBrief,
  CodeGraph,
  DefNode,
  FileNode,
  GraphNode,
} from "@gaia/schema";
import type { Divided, RegionDir } from "./divide.ts";
import { isTest } from "./facts.ts";
import { type CodeFile, type CodeModel, dirsOf, isFile } from "./model.ts";
import { byText, heldIn, known, sumOf } from "./numbers.ts";

/** Coarse word scale for repository size in planner-local briefs. */
export type PlanScale = "compact" | "moderate" | "expansive" | "sprawling";

/** Structural role of a district in the dependency graph. */
export type DistrictLayer =
  | "entrypoint"
  | "orchestrator"
  | "domain"
  | "foundation"
  | "adapter"
  | "isolated-utility"
  | "test-suite";

/** Coupling density of a district in planner-local briefs. */
export type PlanCoupling =
  | "isolated"
  | "loosely-coupled"
  | "well-connected"
  | "central-hub";

/** Temporal activity regime of a district from git history. */
export type ChurnRegime =
  | "unknown"
  | "fossilized"
  | "quiet"
  | "steady"
  | "active-hotspot";

/** Directed inter-district dependency corridor. */
export interface Highway {
  readonly from: string;
  readonly to: string;
  readonly weight: number;
  readonly tier: "arterial" | "collector" | "lane";
}

/** Per-district architectural intelligence passed to Jev in Stage 1. */
export interface DistrictBrief {
  readonly key: string;
  readonly name: string;
  readonly folder: string;
  readonly layer: DistrictLayer;
  readonly coupling: PlanCoupling;
  readonly churn: ChurnRegime;
  readonly testPairing: "none" | "light" | "paired" | "test-heavy";
  readonly languages: readonly string[];
  readonly fileCount: number;
  readonly avgComplexity: "low" | "moderate" | "high";
  readonly exportShare: "internal" | "mixed" | "public-surface";
  readonly orphanShare: "none" | "some" | "many";
  readonly geographyHint: string;
  readonly bridges?: readonly string[];
}

/** Whole-repository architectural brief passed to Jev in Stage 0 (World Vision). */
export interface WorldBrief {
  readonly project: string;
  readonly scale: PlanScale;
  readonly archetype: string;
  readonly readmeSummary?: string;
  readonly languages: readonly string[];
  readonly packages: readonly string[];
  readonly externalStack?: Readonly<Record<string, readonly string[]>>;
  readonly topFolders: readonly string[];
  readonly topFiles: readonly string[];
  readonly testShare: "none" | "sparse" | "balanced" | "thorough";
  readonly activity: string;
  readonly complexityProfile: string;
  readonly entrypoints: readonly string[];
  readonly coreHubs: readonly string[];
  readonly isolatedPockets: readonly string[];
  readonly lushVsBarrenHint: string;
}

/** Complete planner-level Stage 0 brief for a repository and its divided districts. */
export interface PlanBrief {
  readonly world: WorldBrief;
  readonly districts: ReadonlyMap<string, DistrictBrief>;
  readonly highways: readonly Highway[];
}

/** Compact ~2.5k-3.9k token projection of the Rust `ArchitecturalBrief` for Stage 1 Jev requests. */
export interface CompactJevBrief {
  readonly project: {
    readonly name: string;
    readonly summary?: string;
    readonly archetype: ArchitecturalBrief["project"]["archetype"];
    readonly scale: ArchitecturalBrief["project"]["scale"];
    readonly languages: readonly string[];
    readonly stack: Readonly<Record<string, readonly string[]>>;
  };
  readonly outskirtsHint: ArchitecturalBrief["outskirtsHint"];
  readonly worldHeroCandidates: readonly {
    readonly clusterId: string;
    readonly role: ClusterBrief["role"];
    readonly reason: string;
  }[];
  readonly subsystems: readonly {
    readonly id: string;
    readonly role: ClusterBrief["role"];
    readonly lang: string;
    readonly layer: string;
    readonly coupling: ClusterBrief["couplingLevel"];
    readonly activity?: NonNullable<ClusterBrief["activity"]>["state"];
    readonly tests: ClusterBrief["tests"]["state"];
    readonly bridges?: readonly string[];
    readonly weakestConcept?: string;
    readonly hint: ClusterBrief["geographyHint"];
  }[];
  readonly mainCorridors: readonly string[];
  readonly stalePockets: readonly string[];
  readonly cycleKnots: readonly string[];
}

/** Matches a region directory path to its closest cluster in the Rust `ArchitecturalBrief`. */
export function clusterForDir(
  brief: ArchitecturalBrief,
  dirPath: string,
): ClusterBrief | undefined {
  let best: ClusterBrief | undefined;
  for (const cluster of brief.clusters) {
    const matches =
      dirPath === cluster.id ||
      dirPath.startsWith(`${cluster.id}/`) ||
      cluster.id.startsWith(`${dirPath}/`);
    if (matches && (best === undefined || cluster.id.length > best.id.length)) {
      best = cluster;
    }
  }
  return best;
}

/**
 * Projects the full Rust `ArchitecturalBrief` (~25-29 KB local JSON) into a
 * compact word-level summary (~2.5k-3.9k tokens) suitable for Stage 1 Jev state.
 */
export function briefForJev(brief: ArchitecturalBrief): CompactJevBrief {
  const maxLayer = brief.clusters.reduce((m, c) => Math.max(m, c.layer), 0);
  const stack: Record<string, readonly string[]> = {};
  for (const [family, deps] of Object.entries(brief.project.externalStack)) {
    if (deps.length > 0) stack[family] = deps.slice(0, 6);
  }
  return {
    project: {
      name: brief.project.name,
      ...(brief.project.readmeSummary === undefined
        ? {}
        : { summary: brief.project.readmeSummary }),
      archetype: brief.project.archetype,
      scale: brief.project.scale,
      languages: brief.project.languages
        .slice(0, 4)
        .map((l) => `${l.name} (${Math.round(l.share * 100)}%)`),
      stack,
    },
    outskirtsHint: brief.outskirtsHint,
    worldHeroCandidates: brief.worldHeroCandidates.slice(0, 5).map((h) => ({
      clusterId: h.clusterId,
      role: h.role,
      reason: h.reason,
    })),
    subsystems: brief.clusters.slice(0, 18).map((c) => ({
      id: c.id,
      role: c.role,
      lang: c.primaryLanguage,
      layer: `L${c.layer}/${maxLayer}`,
      coupling: c.couplingLevel,
      ...(c.activity === undefined ? {} : { activity: c.activity.state }),
      tests: c.tests.state,
      ...(c.bridgePeers.length > 0 ? { bridges: c.bridgePeers } : {}),
      ...(c.qualityProfile?.weakestConcept === undefined
        ? {}
        : { weakestConcept: c.qualityProfile.weakestConcept }),
      hint: c.geographyHint,
    })),
    mainCorridors: brief.corridors
      .slice(0, 12)
      .map(
        (c) =>
          `${c.from} ${c.class === "bridge-crossing" ? "<->" : "->"} ${c.to} (${c.class}: ${c.geographyCue})`,
      ),
    stalePockets: brief.stalePockets
      .slice(0, 5)
      .map(
        (p) =>
          `${p.path} (${p.state}, ${Math.round(p.medianStaleDays)}d untouched)`,
      ),
    cycleKnots: brief.cycles
      .slice(0, 4)
      .map(
        (c) =>
          `${c.clusters.join(" / ") || c.sampleFiles[0] || "cycle"} (${c.size} files)`,
      ),
  };
}

interface AstStats {
  readonly blocks: number;
  readonly maxDepth: number;
  readonly exported: number;
  readonly totalDefs: number;
  readonly documented: number;
}

const scaleOf = (fileCount: number): PlanScale => {
  if (fileCount < 35) return "compact";
  if (fileCount < 150) return "moderate";
  if (fileCount < 500) return "expansive";
  return "sprawling";
};

const testShareOf = (
  ratio: number,
): "none" | "sparse" | "balanced" | "thorough" => {
  if (ratio === 0) return "none";
  if (ratio < 0.12) return "sparse";
  if (ratio < 0.35) return "balanced";
  return "thorough";
};

const complexityLabel = (density: number): "low" | "moderate" | "high" => {
  if (density > 1.2) return "high";
  if (density > 0.5) return "moderate";
  return "low";
};

const complexityProse = (density: number): string => {
  if (density > 1.3) {
    return "dense branching algorithmic logic and deep control flow";
  }
  if (density > 0.55) return "balanced modular craft with structured flow";
  return "clean declarative definitions, schemas, or straightforward scripts";
};

const exportLabel = (
  ratio: number,
): "internal" | "mixed" | "public-surface" => {
  if (ratio >= 0.45) return "public-surface";
  if (ratio >= 0.15) return "mixed";
  return "internal";
};

const orphanLabel = (ratio: number): "none" | "some" | "many" => {
  if (ratio >= 0.25) return "many";
  if (ratio > 0) return "some";
  return "none";
};

const testPairingLabel = (
  ratio: number,
): "none" | "light" | "paired" | "test-heavy" => {
  if (ratio >= 0.5) return "test-heavy";
  if (ratio >= 0.18) return "paired";
  if (ratio > 0) return "light";
  return "none";
};

const highwayTier = (weight: number, maxWeight: number): Highway["tier"] => {
  if (weight >= maxWeight * 0.45) return "arterial";
  if (weight >= maxWeight * 0.18) return "collector";
  return "lane";
};

function indexDefsAndBlocks(graph: CodeGraph): {
  readonly defsByFile: ReadonlyMap<string, readonly DefNode[]>;
  readonly blocksByFile: ReadonlyMap<
    string,
    { count: number; maxDepth: number }
  >;
} {
  const fileOfDef = new Map<string, string>();
  const defsByFile = new Map<string, DefNode[]>();
  const blocksByFile = new Map<string, { count: number; maxDepth: number }>();
  for (const node of graph.nodes) {
    if (node.kind === "def") {
      fileOfDef.set(node.id, node.file);
      heldIn(defsByFile, node.file, () => []).push(node);
    }
  }
  for (const node of graph.nodes) {
    if (node.kind !== "block") continue;
    const fileId = fileOfDef.get(node.def);
    if (fileId === undefined) continue;
    const entry = heldIn(blocksByFile, fileId, () => ({
      count: 0,
      maxDepth: 0,
    }));
    entry.count++;
    entry.maxDepth = Math.max(entry.maxDepth, node.depth);
  }
  return { defsByFile, blocksByFile };
}

function astStatsByFile(graph: CodeGraph): ReadonlyMap<string, AstStats> {
  const { defsByFile, blocksByFile } = indexDefsAndBlocks(graph);
  const out = new Map<string, AstStats>();
  for (const node of graph.nodes) {
    if (node.kind !== "file") continue;
    const defs = defsByFile.get(node.id) ?? [];
    const blocks = blocksByFile.get(node.id) ?? { count: 0, maxDepth: 0 };
    const exported = defs.filter((d) => d.exported).length;
    const documented = defs.filter(
      (d) => d.doc !== undefined && d.doc.trim().length > 0,
    ).length;
    out.set(node.path, {
      blocks: blocks.count,
      maxDepth: blocks.maxDepth,
      exported,
      totalDefs: defs.length,
      documented,
    });
  }
  return out;
}

const hasAnyPath = (
  paths: readonly string[],
  needles: readonly string[],
): boolean => paths.some((p) => needles.some((needle) => p.includes(needle)));

const hasTop = (top: ReadonlySet<string>, names: readonly string[]): boolean =>
  names.some((name) => top.has(name));

function archetypeFromFlags(
  packagesCount: number,
  hasUi: boolean,
  hasCli: boolean,
  hasEngine: boolean,
  looksLib: boolean,
): string {
  if (packagesCount >= 4) {
    return hasUi && hasEngine
      ? "multi-package full-stack application with engine and visual renderer"
      : "multi-package monorepo workspace";
  }
  if (hasCli && !hasUi) {
    return "focused command-line tool and developer utility";
  }
  if (hasUi) {
    return hasEngine
      ? "networked service, runtime, or systems engine"
      : "interactive visual web or desktop application";
  }
  if (hasEngine) return "networked service, runtime, or systems engine";
  return looksLib
    ? "pure self-contained software library and numerical or algorithmic primitives"
    : "general modular software toolkit";
}

function classifyArchetype(
  graph: CodeGraph,
  model: CodeModel,
  languages: readonly string[],
  packages: readonly string[],
): string {
  const top = new Set([
    ...model.root.dirs.map((d) => d.entity.name.toLowerCase()),
    ...model.root.files.map((f) => f.entity.name.toLowerCase()),
  ]);
  const paths = graph.nodes
    .filter((n): n is FileNode => n.kind === "file")
    .map((f) => f.path.toLowerCase());
  const hasUi =
    hasTop(top, ["app", "renderer"]) ||
    hasAnyPath(paths, ["renderer/", "components/", ".tsx", ".css"]);
  const hasCli =
    hasTop(top, ["cmd", "cli", "bin"]) ||
    hasAnyPath(paths, ["cmd/", "/cli/", "/cli.ts"]);
  const hasEngine =
    hasTop(top, ["engine", "server", "daemon"]) ||
    hasAnyPath(paths, ["rpc.", "server/"]);
  const looksLib =
    hasAnyPath(paths, [
      "ops/",
      "framework/",
      "utils/",
      "lib/",
      "__init__.py",
      "lib.rs",
    ]) ||
    (languages.length <= 2 && paths.length <= 80);
  return archetypeFromFlags(
    packages.length,
    hasUi,
    hasCli,
    hasEngine,
    looksLib,
  );
}

function activityLine(hotRatio: number, fossilRatio: number): string {
  if (hotRatio >= 0.35 && fossilRatio >= 0.25) {
    return "mixed thriving active hotspots alongside quiet older pockets";
  }
  if (hotRatio >= 0.35) return "actively evolving under rapid craft";
  if (fossilRatio >= 0.6) {
    return "quiet settled archive written cleanly and seldom disturbed";
  }
  return "steady mature codebase";
}

function contrastLine(
  lowCareRatio: number,
  avgQuality: number,
  hotRatio: number,
  fossilRatio: number,
): string {
  if (lowCareRatio > 0.15 || avgQuality < 0.65) {
    return "sharp contrast between lush tended active districts and weathered, mossy, or wind-scoured pockets of worn code";
  }
  if (hotRatio >= 0.25 && fossilRatio >= 0.25) {
    return "bright active workshops along hot dependency corridors contrasted against deep mossy shaded woods in quiet untouched modules";
  }
  if (fossilRatio >= 0.6) {
    return "calm disciplined stone, short turf and open negative space with weathered ancient accents rather than noisy clutter";
  }
  return "keep tended lush craft along active cores while letting quiet or low-use corners stay spare and natural";
}

function summarizeActivity(files: readonly CodeFile[]): {
  readonly activity: string;
  readonly lushVsBarrenHint: string;
} {
  const dated = files.filter((f) => f.history !== undefined);
  if (dated.length === 0) {
    return {
      activity: "untracked snapshot without version history",
      lushVsBarrenHint:
        "contrast central high-dependency foundations with quiet leaf modules and utility edges",
    };
  }
  const hotRatio =
    dated.filter((f) => (f.history?.recent ?? 0) > 0).length / dated.length;
  const fossilRatio =
    dated.filter(
      (f) => (f.history?.recent ?? 0) === 0 && (f.history?.commits ?? 0) <= 2,
    ).length / dated.length;
  const avgQuality =
    sumOf(files, (f) => f.entity.quality) / Math.max(1, files.length);
  const lowCareRatio =
    files.filter((f) => f.entity.quality < 0.55).length /
    Math.max(1, files.length);
  return {
    activity: activityLine(hotRatio, fossilRatio),
    lushVsBarrenHint: contrastLine(
      lowCareRatio,
      avgQuality,
      hotRatio,
      fossilRatio,
    ),
  };
}

function topLanguages(graph: CodeGraph): readonly string[] {
  const counts = new Map<string, number>();
  for (const n of graph.nodes) {
    if (n.kind === "file" && !n.binary && n.language !== null) {
      counts.set(n.language, (counts.get(n.language) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .toSorted((a, b) => b[1] - a[1] || byText(a[0], b[0]))
    .slice(0, 5)
    .map(([lang]) => lang);
}

const isEntryCandidate = (f: CodeFile): boolean =>
  f.facts.usedBy === 0 &&
  f.facts.uses > 0 &&
  (f.entity.name.startsWith("main.") ||
    f.entity.name.startsWith("index.") ||
    f.entity.name.startsWith("cli.") ||
    f.path.includes("cmd/") ||
    f.facts.uses >= 3);

function engineWorldOverrides(
  engineBrief: ArchitecturalBrief | undefined,
  fallback: {
    readonly name: string;
    readonly archetype: string;
    readonly languages: readonly string[];
    readonly coreHubs: readonly string[];
    readonly isolatedPockets: readonly string[];
  },
): Pick<
  WorldBrief,
  | "project"
  | "archetype"
  | "readmeSummary"
  | "languages"
  | "externalStack"
  | "coreHubs"
  | "isolatedPockets"
> {
  if (engineBrief === undefined) {
    return {
      project: fallback.name,
      archetype: fallback.archetype,
      languages: fallback.languages,
      coreHubs: fallback.coreHubs,
      isolatedPockets: fallback.isolatedPockets,
    };
  }
  const { project, worldHeroCandidates, isolatedSubtrees } = engineBrief;
  return {
    project: project.name,
    archetype: project.archetype,
    ...(project.readmeSummary === undefined
      ? {}
      : { readmeSummary: project.readmeSummary }),
    languages:
      project.languages.length > 0
        ? project.languages.slice(0, 5).map((l) => l.name)
        : fallback.languages,
    ...(Object.keys(project.externalStack).length > 0
      ? { externalStack: project.externalStack }
      : {}),
    coreHubs:
      worldHeroCandidates.length > 0
        ? worldHeroCandidates.map((h) => h.clusterId)
        : fallback.coreHubs,
    isolatedPockets:
      isolatedSubtrees.length > 0
        ? isolatedSubtrees.slice(0, 5).map((s) => s.path)
        : fallback.isolatedPockets,
  };
}

/** Computes the Stage 0 WorldBrief from `CodeGraph` and `CodeModel`, enriched by `project.brief` when supplied. */
export function worldBriefOf(
  graph: CodeGraph,
  model: CodeModel,
  engineBrief?: ArchitecturalBrief,
): WorldBrief {
  const allFiles = dirsOf(model.root).flatMap((d) => d.files);
  const languages = topLanguages(graph);
  const packages = graph.nodes
    .filter(
      (n): n is Extract<GraphNode, { kind: "dir" }> =>
        n.kind === "dir" && n.entity !== undefined,
    )
    .map((d) => d.entity?.name as string)
    .toSorted(byText)
    .slice(0, 12);
  const topFolders = model.root.dirs
    .map((d) => d.entity.name)
    .toSorted(byText)
    .slice(0, 12);
  const topFiles = model.root.files
    .map((f) => f.entity.name)
    .toSorted(byText)
    .slice(0, 8);
  const prodFiles = allFiles.filter((f) => !f.facts.test);
  const testCount = allFiles.length - prodFiles.length;

  const entrypoints = prodFiles
    .filter(isEntryCandidate)
    .toSorted((a, b) => b.facts.uses - a.facts.uses || byText(a.path, b.path))
    .slice(0, 5)
    .map((f) => f.path);
  const coreHubs = prodFiles
    .filter((f) => f.facts.usedBy >= 2)
    .toSorted(
      (a, b) => b.facts.usedBy - a.facts.usedBy || byText(a.path, b.path),
    )
    .slice(0, 6)
    .map((f) => f.path);
  const isolatedPockets = prodFiles
    .filter(
      (f) =>
        f.facts.usedBy === 0 &&
        f.facts.uses === 0 &&
        f.entity.lines >= 15 &&
        !f.path.endsWith(".md"),
    )
    .toSorted(
      (a, b) => b.entity.lines - a.entity.lines || byText(a.path, b.path),
    )
    .slice(0, 5)
    .map((f) => f.path);

  const ast = astStatsByFile(graph);
  const totalBlocks = sumOf(allFiles, (f) => ast.get(f.path)?.blocks ?? 0);
  const totalLines = Math.max(
    1,
    sumOf(allFiles, (f) => f.entity.lines),
  );
  const { activity, lushVsBarrenHint } = summarizeActivity(allFiles);
  const overrides = engineWorldOverrides(engineBrief, {
    name: model.name,
    archetype: classifyArchetype(graph, model, languages, packages),
    languages,
    coreHubs,
    isolatedPockets,
  });

  return {
    ...overrides,
    scale: scaleOf(allFiles.length),
    packages,
    topFolders,
    topFiles,
    testShare: testShareOf(testCount / Math.max(1, allFiles.length)),
    activity,
    complexityProfile: complexityProse(totalBlocks / (totalLines / 20)),
    entrypoints,
    lushVsBarrenHint,
  };
}

const isIsolatedUtility = (fileCount: number, churn: ChurnRegime): boolean =>
  fileCount <= 4 || churn === "fossilized";

function connectedLayer(usedBy: number, uses: number): DistrictLayer {
  if (uses === 0) return usedBy >= 3 ? "foundation" : "domain";
  if (usedBy >= 2 && uses >= 2) return "orchestrator";
  return uses >= 2 ? "adapter" : "domain";
}

function layerOf(
  isRoot: boolean,
  usedBy: number,
  uses: number,
  testRatio: number,
  fileCount: number,
  churn: ChurnRegime,
): DistrictLayer {
  if (testRatio >= 0.65) return "test-suite";
  if (isRoot) return "entrypoint";
  if (usedBy === 0) {
    if (uses > 0) return "entrypoint";
    return isIsolatedUtility(fileCount, churn) ? "isolated-utility" : "domain";
  }
  return connectedLayer(usedBy, uses);
}

function couplingOf(
  usedBy: number,
  uses: number,
  totalRegions: number,
): PlanCoupling {
  if (usedBy + uses === 0) return "isolated";
  if (usedBy >= Math.max(2, Math.ceil(totalRegions * 0.35))) {
    return "central-hub";
  }
  if (usedBy + uses >= Math.max(2, Math.ceil(totalRegions * 0.25))) {
    return "well-connected";
  }
  return "loosely-coupled";
}

function churnOf(files: readonly CodeFile[]): ChurnRegime {
  const dated = files.filter((f) => f.history !== undefined);
  if (dated.length === 0) return "unknown";
  const recentShare =
    dated.filter((f) => (f.history?.recent ?? 0) > 0).length / dated.length;
  const avgCommits =
    sumOf(dated, (f) => f.history?.commits ?? 0) / dated.length;
  if (recentShare >= 0.35) return "active-hotspot";
  if (recentShare > 0) return "steady";
  return avgCommits <= 2 ? "fossilized" : "quiet";
}

const LAYER_HINTS: Readonly<Record<DistrictLayer, string>> = {
  foundation:
    "central foundation anchoring shared contracts and main dependency highways",
  orchestrator:
    "coordinating hub linking several neighboring subsystems across stages",
  entrypoint:
    "open front-facing arrival quarter where users or callers first enter",
  adapter:
    "boundary corridor where requests, streams, or translations flow between sides",
  "test-suite":
    "watchful verification border guarding nearby modules and invariants",
  "isolated-utility":
    "quiet self-contained module set apart from main dependency traffic",
  domain:
    "distinct domain neighborhood with its own focused craft and character",
};

function geographyHintOf(
  layer: DistrictLayer,
  coupling: PlanCoupling,
  churn: ChurnRegime,
  quality: number,
): string {
  if (quality < 0.55) {
    return "weathered older pocket showing wear and repair needed";
  }
  if (coupling === "central-hub") return LAYER_HINTS.foundation;
  if (layer !== "domain") return LAYER_HINTS[layer];
  if (churn === "fossilized") return LAYER_HINTS["isolated-utility"];
  if (churn === "active-hotspot") {
    return "bright active craft quarter humming with daily changes";
  }
  return LAYER_HINTS.domain;
}

const regionNameOf = (r: RegionDir, projectName: string): string =>
  isFile(r.lead)
    ? r.lead.entity.name.replace(/(?<=.)\.[^.]*$/, "")
    : r.dir.path || projectName;

interface RegionLinks {
  readonly filesByRegion: readonly (readonly CodeFile[])[];
  readonly usedBy: readonly ReadonlySet<number>[];
  readonly uses: readonly ReadonlySet<number>[];
  readonly highways: readonly Highway[];
}

function regionLinksOf(model: CodeModel, d: Divided): RegionLinks {
  const filesByRegion = d.regions.map((): CodeFile[] => []);
  const regionAtPath = new Map<string, number>();
  for (const f of dirsOf(model.root).flatMap((dir) => dir.files)) {
    const idx = known(d.regionOf, f.entity.id);
    (filesByRegion[idx] as CodeFile[]).push(f);
    regionAtPath.set(f.path, idx);
  }
  const usedBy = d.regions.map(() => new Set<number>());
  const uses = d.regions.map(() => new Set<number>());
  const pairs = new Map<string, { from: number; to: number; weight: number }>();
  for (const l of model.links) {
    const from = regionAtPath.get(l.from);
    const to = regionAtPath.get(l.to);
    if (from === undefined || to === undefined || from === to) continue;
    uses[from]?.add(to);
    usedBy[to]?.add(from);
    const entry = heldIn(pairs, `${from}->${to}`, () => ({
      from,
      to,
      weight: 0,
    }));
    entry.weight += l.weight;
  }
  const maxW = Math.max(1, ...[...pairs.values()].map((p) => p.weight));
  const highways: Highway[] = [...pairs.values()]
    .toSorted((a, b) => b.weight - a.weight || a.from - b.from || a.to - b.to)
    .slice(0, 18)
    .map(({ from, to, weight }) => ({
      from: regionNameOf(d.regions[from] as RegionDir, model.name),
      to: regionNameOf(d.regions[to] as RegionDir, model.name),
      weight: Math.round(weight * 10) / 10,
      tier: highwayTier(weight, maxW),
    }));
  return { filesByRegion, usedBy, uses, highways };
}

const isOrphanFile = (f: CodeFile): boolean =>
  !f.facts.test &&
  f.facts.usedBy === 0 &&
  f.facts.uses === 0 &&
  f.entity.lines >= 15;

function districtStatsOf(
  mine: readonly CodeFile[],
  ast: ReadonlyMap<string, AstStats>,
): Pick<
  DistrictBrief,
  "languages" | "avgComplexity" | "exportShare" | "orphanShare"
> {
  const langs = new Map<string, number>();
  for (const f of mine) {
    if (f.entity.role !== "other") {
      langs.set(f.entity.role, (langs.get(f.entity.role) ?? 0) + 1);
    }
  }
  const totalBlocks = sumOf(mine, (f) => ast.get(f.path)?.blocks ?? 0);
  const exported = sumOf(mine, (f) => ast.get(f.path)?.exported ?? 0);
  const totalDefs = sumOf(mine, (f) => ast.get(f.path)?.totalDefs ?? 0);
  const totalLines = sumOf(mine, (f) => f.entity.lines);
  const orphanCount = mine.filter(isOrphanFile).length;
  const languages = [...langs.entries()]
    .toSorted((a, b) => b[1] - a[1] || byText(a[0], b[0]))
    .slice(0, 3)
    .map(([l]) => l);
  return {
    languages,
    avgComplexity: complexityLabel(totalBlocks / Math.max(1, totalLines / 20)),
    exportShare: exportLabel(exported / Math.max(1, totalDefs)),
    orphanShare: orphanLabel(orphanCount / Math.max(1, mine.length)),
  };
}

/** Computes the full Stage 0 PlanBrief (WorldBrief + per-district briefs + inter-district highways), fusing Rust `project.brief` when available. */
export function briefOf(
  graph: CodeGraph,
  model: CodeModel,
  d: Divided,
  engineBrief?: ArchitecturalBrief,
): PlanBrief {
  const world = worldBriefOf(graph, model, engineBrief);
  const ast = astStatsByFile(graph);
  const { filesByRegion, usedBy, uses, highways } = regionLinksOf(model, d);
  const districts = new Map<string, DistrictBrief>();
  for (const [i, r] of d.regions.entries()) {
    const mine = filesByRegion[i] as readonly CodeFile[];
    const testRatio =
      mine.filter((f) => f.facts.test || isTest(f.path)).length /
      Math.max(1, mine.length);
    const inCount = (usedBy[i] as ReadonlySet<number>).size;
    const outCount = (uses[i] as ReadonlySet<number>).size;
    const churn = churnOf(mine);
    const layer = layerOf(
      r.dir.path === "",
      inCount,
      outCount,
      testRatio,
      mine.length,
      churn,
    );
    const coupling = couplingOf(inCount, outCount, d.regions.length);
    const cluster =
      engineBrief === undefined
        ? undefined
        : clusterForDir(engineBrief, r.dir.path);
    const baseHint = geographyHintOf(layer, coupling, churn, r.quality);
    const geographyHint =
      cluster === undefined
        ? baseHint
        : `${baseHint} (${cluster.role}, layer L${cluster.layer}, tests: ${cluster.tests.state})`;
    districts.set(r.key, {
      key: r.key,
      name: regionNameOf(r, model.name),
      folder: r.dir.path || model.name,
      layer,
      coupling,
      churn,
      testPairing: testPairingLabel(testRatio),
      fileCount: mine.length,
      ...districtStatsOf(mine, ast),
      geographyHint,
      ...(cluster !== undefined && cluster.bridgePeers.length > 0
        ? { bridges: cluster.bridgePeers }
        : {}),
    });
  }
  return { world, districts, highways };
}
