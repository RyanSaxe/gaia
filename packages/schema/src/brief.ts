// Architectural intelligence payload returned by `project.brief`.
// `engine/src/graph/brief.rs` derives the exact same shapes.

export type ArchitectureArchetype =
  | "engine-and-app-split"
  | "monorepo-platform"
  | "desktop-or-web-app"
  | "service-or-api"
  | "cli-tool"
  | "pure-library"
  | "docs-or-content";

export type RepoScale = "tiny" | "small" | "medium" | "large" | "massive";

export type OutskirtsExposure =
  | "sheltered"
  | "cove"
  | "wide-bay"
  | "twin-bays"
  | "headland";

export type OutskirtsShore = "beaches" | "mixed" | "cliffs" | "estuary";

export type OutskirtsHorizon = "low-downs" | "ranges" | "highlands" | "crags";

export type OutskirtsWaters = "spare" | "balanced" | "abundant";

export type EntityForm = "package" | "crate";

export type ClusterRole =
  | "entrypoint"
  | "orchestrator"
  | "core-engine"
  | "foundation-hub"
  | "domain-library"
  | "adapter-bridge"
  | "leaf-feature"
  | "utility-tooling"
  | "docs-reference"
  | "example-fixture"
  | "isolated-subtree";

export type CouplingLevel =
  | "self-contained"
  | "loose"
  | "moderate"
  | "tight"
  | "entangled";

export type ActivityState =
  | "thriving-active"
  | "steady-lived-in"
  | "settled-mature"
  | "quiet-stale"
  | "fossilized-neglected";

export type TestPairingState =
  | "well-guarded"
  | "partially-tested"
  | "lightly-tested"
  | "untested"
  | "test-only"
  | "non-code";

export type ElevationCue =
  | "summit-tor"
  | "high-ridge"
  | "stepped-terrace"
  | "rolling-midland"
  | "river-flat"
  | "sheltered-hollow";

export type VernacularCue =
  | "stone-citadel"
  | "timber-workshop"
  | "coastal-harbor"
  | "garden-village"
  | "scholarly-archive"
  | "woodland-sanctuary"
  | "wild-heath"
  | "weathered-ruin";

export type EcologicalCue =
  | "lush-thriving"
  | "tended-steady"
  | "ancient-mossy"
  | "sun-worn-working"
  | "overgrown-ruin";

export type CorridorClass =
  | "trunk-highway"
  | "trade-route"
  | "bridge-crossing"
  | "footpath";

export type CorridorGeographyCue =
  | "main-road"
  | "river-channel"
  | "village-lane"
  | "stone-bridge"
  | "footpath";

export type IsolationReason =
  | "zero-inbound-and-stale"
  | "unreachable-code"
  | "orphan-directory";

export interface ArchitecturalBrief {
  readonly schemaVersion: number;
  readonly project: ProjectOverview;
  readonly outskirtsHint: OutskirtsHint;
  readonly worldHeroCandidates: readonly HeroCandidate[];
  readonly clusters: readonly ClusterBrief[];
  readonly corridors: readonly CorridorBrief[];
  readonly hotspots: readonly HotspotBrief[];
  readonly untestedHotspots: readonly HotspotBrief[];
  readonly cycles: readonly CycleBrief[];
  readonly cochangePairs: readonly CochangePair[];
  readonly stalePockets: readonly StalePocket[];
  readonly isolatedSubtrees: readonly IsolatedSubtree[];
}

export interface ProjectOverview {
  readonly projectId: string;
  readonly name: string;
  readonly commit?: string;
  readonly readmeSummary?: string;
  readonly archetype: ArchitectureArchetype;
  readonly scale: RepoScale;
  readonly languages: readonly LanguageShare[];
  readonly externalStack: Readonly<Record<string, readonly string[]>>;
  readonly totals: RepoTotals;
}

export interface LanguageShare {
  readonly name: string;
  readonly files: number;
  readonly lines: number;
  readonly share: number;
}

export interface RepoTotals {
  readonly dirs: number;
  readonly files: number;
  readonly prodCodeFiles: number;
  readonly testFiles: number;
  readonly testHelperFiles: number;
  readonly lines: number;
  readonly defs: number;
  readonly resolvedEdges: number;
  readonly pendingRefs: number;
  readonly commits?: number;
  readonly historySpanDays?: number;
  readonly authors?: number;
}

export interface OutskirtsHint {
  readonly exposure: OutskirtsExposure;
  readonly shore: OutskirtsShore;
  readonly horizon: OutskirtsHorizon;
  readonly waters: OutskirtsWaters;
  readonly rationale: string;
}

export interface HeroCandidate {
  readonly clusterId: string;
  readonly role: ClusterRole;
  readonly hubCentrality: number;
  readonly lines: number;
  readonly leadFile?: string;
  readonly reason: string;
}

export interface ClusterBrief {
  readonly id: string;
  readonly name: string;
  readonly entityForm?: EntityForm;
  readonly entry?: string;
  readonly primaryLanguage: string;
  readonly role: ClusterRole;
  readonly layer: number;
  readonly flowDepth: number;
  readonly hubCentrality: number;
  readonly files: number;
  readonly prodCodeFiles: number;
  readonly lines: number;
  readonly afferent: number;
  readonly efferent: number;
  readonly instability: number;
  readonly couplingLevel: CouplingLevel;
  readonly internalEdgeDensity: number;
  readonly cycleFileCount: number;
  readonly bridgePeers: readonly string[];
  readonly activity?: ClusterActivity;
  readonly tests: ClusterTestPairing;
  readonly astProfile: ClusterAstProfile;
  readonly qualityProfile?: ClusterQualityProfile;
  readonly geographyHint: ClusterGeographyHint;
  readonly keyFiles: readonly string[];
}

export interface ClusterActivity {
  readonly state: ActivityState;
  readonly medianStaleDays: number;
  readonly p90StaleDays: number;
  readonly recent14dFiles: number;
  readonly churnPerFile: number;
}

export interface ClusterTestPairing {
  readonly state: TestPairingState;
  readonly testFiles: number;
  readonly externallyTested: number;
  readonly inlineTested: number;
  readonly coveredShare: number;
}

export interface ClusterAstProfile {
  readonly cyclomaticPer100Loc: number;
  readonly maxNestingDepth: number;
  readonly unsafeOrConcurrentBlocks: number;
  readonly exportRatio: number;
  readonly docCoverageOnExports: number;
  readonly typeToActionRatio: number;
}

export interface ClusterQualityProfile {
  readonly judgedFiles: number;
  readonly meanQuality: number;
  readonly p10Quality: number;
  readonly qualityVariance: number;
  readonly meanImportance: number;
  readonly weakestConcept?: string;
  readonly strongestConcept?: string;
}

export interface ClusterGeographyHint {
  readonly elevation: ElevationCue;
  readonly vernacular: VernacularCue;
  readonly ecology: EcologicalCue;
}

export interface CorridorBrief {
  readonly from: string;
  readonly to: string;
  readonly weight: number;
  readonly imports: number;
  readonly calls: number;
  readonly coCommits?: number;
  readonly jaccard?: number;
  readonly class: CorridorClass;
  readonly geographyCue: CorridorGeographyCue;
}

export interface HotspotBrief {
  readonly path: string;
  readonly cluster: string;
  readonly lines: number;
  readonly fanIn: number;
  readonly fanOut: number;
  readonly commits: number;
  readonly recent14d: number;
  readonly score: number;
  readonly tested: boolean;
}

export interface CycleBrief {
  readonly size: number;
  readonly clusters: readonly string[];
  readonly sampleFiles: readonly string[];
}

export interface CochangePair {
  readonly a: string;
  readonly b: string;
  readonly coCommits: number;
  readonly jaccard: number;
  readonly crossLanguage: boolean;
}

export interface StalePocket {
  readonly path: string;
  readonly cluster: string;
  readonly files: number;
  readonly lines: number;
  readonly medianStaleDays: number;
  readonly state: ActivityState;
}

export interface IsolatedSubtree {
  readonly path: string;
  readonly cluster: string;
  readonly files: number;
  readonly lines: number;
  readonly medianStaleDays?: number;
  readonly reason: IsolationReason;
}
