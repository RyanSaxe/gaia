//! Deterministic architectural intelligence computed from the code graph,
//! manifests, AST complexity, and git history before Jev plans a world.
//! Mirrors `packages/schema/src/brief.ts`.

use super::entities::{self, Found, Listed, LocalDep};
use super::git::{self, Commit};
use super::languages;
use super::model::{CodeGraph, DefNode, DirNode, FileNode, Node};
use super::walk::Snapshot;
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, OnceLock};

pub const BRIEF_SCHEMA_VERSION: u32 = 1;
pub const DEFAULT_MAX_CLUSTERS: usize = 24;
pub const MAX_CORRIDORS: usize = 20;
pub const MAX_HOTSPOTS: usize = 12;
pub const MAX_UNTESTED_HOTSPOTS: usize = 6;
pub const MAX_CYCLES: usize = 8;
pub const MAX_COCHANGE_PAIRS: usize = 10;
pub const MAX_STALE_POCKETS: usize = 8;
pub const MAX_ISOLATED_SUBTREES: usize = 8;
pub const MAX_HERO_CANDIDATES: usize = 5;

const DAY_SECS: f64 = 86_400.0;
const BULK_COMMIT_FILES: usize = 25;
const MIN_BRIDGE_COCOMMITS: u32 = 5;
const MIN_BRIDGE_JACCARD: f64 = 0.14;
const PAGERANK_DAMPING: f64 = 0.85;
const PAGERANK_ITERS: usize = 30;
const README_LIMIT: usize = 420;

/// Complete Stage 0 Architectural Brief returned by `project.brief`.
#[derive(Serialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ArchitecturalBrief {
    pub schema_version: u32,
    pub project: ProjectOverview,
    pub outskirts_hint: OutskirtsHint,
    pub world_hero_candidates: Vec<HeroCandidate>,
    pub clusters: Vec<ClusterBrief>,
    pub corridors: Vec<CorridorBrief>,
    pub hotspots: Vec<HotspotBrief>,
    pub untested_hotspots: Vec<HotspotBrief>,
    pub cycles: Vec<CycleBrief>,
    pub cochange_pairs: Vec<CochangePair>,
    pub stale_pockets: Vec<StalePocket>,
    pub isolated_subtrees: Vec<IsolatedSubtree>,
}

#[derive(Serialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ProjectOverview {
    pub project_id: String,
    pub name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub commit: Option<String>,
    /// Opening prose of the root README (badges/images stripped, <= 420 chars).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub readme_summary: Option<String>,
    pub archetype: ArchitectureArchetype,
    pub scale: RepoScale,
    pub languages: Vec<LanguageShare>,
    /// External dependencies installed from manifests, grouped by family (`js`, `rust`, `python`, `go`, `ruby`).
    pub external_stack: BTreeMap<String, Vec<String>>,
    pub totals: RepoTotals,
}

#[derive(Serialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum ArchitectureArchetype {
    EngineAndAppSplit,
    MonorepoPlatform,
    DesktopOrWebApp,
    ServiceOrApi,
    CliTool,
    PureLibrary,
    DocsOrContent,
}

#[derive(Serialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum RepoScale {
    Tiny,
    Small,
    Medium,
    Large,
    Massive,
}

#[derive(Serialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct LanguageShare {
    pub name: String,
    pub files: u32,
    pub lines: u32,
    /// Rounded to 3 decimals (0.000..=1.000).
    pub share: f64,
}

#[derive(Serialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct RepoTotals {
    pub dirs: u32,
    pub files: u32,
    pub prod_code_files: u32,
    pub test_files: u32,
    pub test_helper_files: u32,
    pub lines: u32,
    pub defs: u32,
    pub resolved_edges: u32,
    pub pending_refs: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub commits: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub history_span_days: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub authors: Option<u32>,
}

#[derive(Serialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum OutskirtsExposure {
    Sheltered,
    Cove,
    WideBay,
    TwinBays,
    Headland,
}

#[derive(Serialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum OutskirtsShore {
    Beaches,
    Mixed,
    Cliffs,
    Estuary,
}

#[derive(Serialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum OutskirtsHorizon {
    LowDowns,
    Ranges,
    Highlands,
    Crags,
}

#[derive(Serialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum OutskirtsWaters {
    Spare,
    Balanced,
    Abundant,
}

/// Structural geography prior for Stage 1 World Vision (`outskirts.ts` + climate/vernacular).
#[derive(Serialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct OutskirtsHint {
    pub exposure: OutskirtsExposure,
    pub shore: OutskirtsShore,
    pub horizon: OutskirtsHorizon,
    pub waters: OutskirtsWaters,
    pub rationale: String,
}

/// Candidate global landmark anchor for Stage 1 `world.hero_hub`.
#[derive(Serialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct HeroCandidate {
    pub cluster_id: String,
    pub role: ClusterRole,
    pub hub_centrality: f64,
    pub lines: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub lead_file: Option<String>,
    pub reason: String,
}

#[derive(Serialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum EntityForm {
    Package,
    Crate,
}

/// One architectural subsystem / directory cluster with topology, activity, test, AST, and geography signals.
#[derive(Serialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ClusterBrief {
    /// Directory path relative to root (e.g. "packages/plan", "app/renderer", "engine").
    pub id: String,
    /// Manifest name if entity-rooted, else path label.
    pub name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub entity_form: Option<EntityForm>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub entry: Option<String>,
    pub primary_language: String,
    pub role: ClusterRole,
    /// Topological layer on the SCC-condensed dependency DAG (0 = foundation bedrock).
    pub layer: u32,
    /// Normalized dependency depth (0.00 = foundation, 1.00 = entrypoint).
    pub flow_depth: f64,
    /// Normalized damped `PageRank` centrality on dependency flow (0.000..=1.000).
    pub hub_centrality: f64,
    pub files: u32,
    pub prod_code_files: u32,
    pub lines: u32,
    /// Unique external clusters statically depending on this cluster (Ca).
    pub afferent: u32,
    /// Unique external clusters this cluster statically depends on (Ce).
    pub efferent: u32,
    /// Robert Martin instability `Ce / (effectiveCa + Ce)` (0.00 = maximally stable, 1.00 = maximally unstable).
    pub instability: f64,
    pub coupling_level: CouplingLevel,
    /// Intra-cluster production file edges per production code file.
    pub internal_edge_density: f64,
    /// Number of production files participating in file-level import cycles (SCC size >= 2).
    pub cycle_file_count: u32,
    /// Cross-language peers coupled via git co-change (e.g. JSON-RPC / FFI boundaries).
    pub bridge_peers: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub activity: Option<ClusterActivity>,
    pub tests: ClusterTestPairing,
    pub ast_profile: ClusterAstProfile,
    /// Populated when `judged: true` and held Jev understanding answers exist.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub quality_profile: Option<ClusterQualityProfile>,
    pub geography_hint: ClusterGeographyHint,
    /// Top 3 focal files by inbound prod fan-in and size.
    pub key_files: Vec<String>,
}

#[derive(Serialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum ClusterRole {
    Entrypoint,
    Orchestrator,
    CoreEngine,
    FoundationHub,
    DomainLibrary,
    AdapterBridge,
    LeafFeature,
    UtilityTooling,
    DocsReference,
    ExampleFixture,
    IsolatedSubtree,
}

#[derive(Serialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum CouplingLevel {
    SelfContained,
    Loose,
    Moderate,
    Tight,
    Entangled,
}

#[derive(Serialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ClusterActivity {
    pub state: ActivityState,
    /// Median dormancy (days since last touch relative to HEAD) across production code files.
    pub median_stale_days: f64,
    /// 90th-percentile dormancy across production code files.
    pub p90_stale_days: f64,
    pub recent_14d_files: u32,
    pub churn_per_file: f64,
}

#[derive(Serialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum ActivityState {
    ThrivingActive,
    SteadyLivedIn,
    SettledMature,
    QuietStale,
    FossilizedNeglected,
}

#[derive(Serialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ClusterTestPairing {
    pub state: TestPairingState,
    pub test_files: u32,
    /// Production code files imported/called by >= 1 test file anywhere in the repo.
    pub externally_tested: u32,
    /// Production code files containing inline test modules (e.g. Rust `#[cfg(test)]`).
    pub inline_tested: u32,
    /// Union of externally + inline tested files divided by `prod_code_files` (0.00..=1.00).
    pub covered_share: f64,
}

#[derive(Serialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum TestPairingState {
    WellGuarded,
    PartiallyTested,
    LightlyTested,
    Untested,
    TestOnly,
    NonCode,
}

#[derive(Serialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ClusterAstProfile {
    /// Control-flow blocks (`branch`/`loop`/`match`/`try`) per 100 production lines.
    pub cyclomatic_per_100_loc: f64,
    pub max_nesting_depth: u32,
    pub unsafe_or_concurrent_blocks: u32,
    pub export_ratio: f64,
    pub doc_coverage_on_exports: f64,
    /// Ratio of type/interface/struct/enum definitions to function/method/class definitions.
    pub type_to_action_ratio: f64,
}

/// Multi-axis summary of held Jev understanding judgments (`engine/vocab/understanding.toml`).
#[derive(Serialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ClusterQualityProfile {
    pub judged_files: u32,
    pub mean_quality: f64,
    pub p10_quality: f64,
    pub quality_variance: f64,
    pub mean_importance: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub weakest_concept: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub strongest_concept: Option<String>,
}

#[derive(Serialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ClusterGeographyHint {
    pub elevation: ElevationCue,
    pub vernacular: VernacularCue,
    pub ecology: EcologicalCue,
}

#[derive(Serialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum ElevationCue {
    SummitTor,
    HighRidge,
    SteppedTerrace,
    RollingMidland,
    RiverFlat,
    ShelteredHollow,
}

#[derive(Serialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum VernacularCue {
    StoneCitadel,
    TimberWorkshop,
    CoastalHarbor,
    GardenVillage,
    ScholarlyArchive,
    WoodlandSanctuary,
    WildHeath,
    WeatheredRuin,
}

#[derive(Serialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum EcologicalCue {
    LushThriving,
    TendedSteady,
    AncientMossy,
    SunWornWorking,
    OvergrownRuin,
}

/// Inter-cluster dependency or cross-language bridge corridor.
#[derive(Serialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct CorridorBrief {
    pub from: String,
    pub to: String,
    pub weight: f64,
    pub imports: u32,
    pub calls: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub co_commits: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub jaccard: Option<f64>,
    pub class: CorridorClass,
    pub geography_cue: CorridorGeographyCue,
}

#[derive(Serialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum CorridorClass {
    TrunkHighway,
    TradeRoute,
    BridgeCrossing,
    Footpath,
}

#[derive(Serialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum CorridorGeographyCue {
    MainRoad,
    RiverChannel,
    VillageLane,
    StoneBridge,
    Footpath,
}

#[derive(Serialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct HotspotBrief {
    pub path: String,
    pub cluster: String,
    pub lines: u32,
    pub fan_in: u32,
    pub fan_out: u32,
    pub commits: u32,
    pub recent_14d: u32,
    pub score: f64,
    pub tested: bool,
}

#[derive(Serialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct CycleBrief {
    pub size: u32,
    pub clusters: Vec<String>,
    pub sample_files: Vec<String>,
}

#[derive(Serialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct CochangePair {
    pub a: String,
    pub b: String,
    pub co_commits: u32,
    pub jaccard: f64,
    pub cross_language: bool,
}

#[derive(Serialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct StalePocket {
    pub path: String,
    pub cluster: String,
    pub files: u32,
    pub lines: u32,
    pub median_stale_days: f64,
    pub state: ActivityState,
}

#[derive(Serialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum IsolationReason {
    ZeroInboundAndStale,
    UnreachableCode,
    OrphanDirectory,
}

#[derive(Serialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct IsolatedSubtree {
    pub path: String,
    pub cluster: String,
    pub files: u32,
    pub lines: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub median_stale_days: Option<f64>,
    pub reason: IsolationReason,
}

// ---------------------------------------------------------------------------
// Cache & Entry Point
// ---------------------------------------------------------------------------

type CacheKey = (PathBuf, Option<String>, bool, usize);
type BriefCache = Mutex<HashMap<CacheKey, Arc<ArchitecturalBrief>>>;

fn brief_cache() -> &'static BriefCache {
    static CACHE: OnceLock<BriefCache> = OnceLock::new();
    CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

/// Computes the deterministic Stage 0 `ArchitecturalBrief` for `root`.
/// Results are cached in memory by `(canonical_root, commit, judged, max_clusters)`
/// when inside git (`commit.is_some()`).
pub fn build(
    root: &Path,
    judged: bool,
    max_clusters: Option<usize>,
) -> Result<ArchitecturalBrief, String> {
    if !root.is_dir() {
        return Err(format!("{} is not a directory.", root.display()));
    }
    let cap = max_clusters.unwrap_or(DEFAULT_MAX_CLUSTERS).clamp(4, 48);
    let canonical = root.canonicalize().unwrap_or_else(|_| root.to_path_buf());
    let snapshot = Snapshot::of(root);
    let commit = snapshot.commit().map(String::from);
    let cache_key = (canonical, commit.clone(), judged, cap);
    if commit.is_some()
        && let Some(hit) = brief_cache()
            .lock()
            .map_err(|e| e.to_string())?
            .get(&cache_key)
    {
        return Ok((**hit).clone());
    }

    let graph = if judged {
        crate::jev::runner::judged_graph(root)?
    } else {
        super::build(root)?
    };
    let walked = snapshot.files();
    let commits = if commit.is_some() {
        git::history(root)
    } else {
        Vec::new()
    };
    let listed: Vec<Listed> = walked
        .iter()
        .map(|f| Listed {
            path: &f.path,
            text: f.text.as_deref(),
        })
        .collect();
    let found = entities::manifests(&listed);
    let installed = entities::installed(&listed);
    let local_deps = entities::local_deps(&listed, &found);
    let readme = extract_readme_summary(&listed);
    let inline_tested = detect_inline_tests(&listed);

    let brief = compute(&BriefInputs {
        graph: &graph,
        commits: &commits,
        manifests: &found,
        installed: &installed,
        local_deps: &local_deps,
        readme,
        inline_tested: &inline_tested,
        max_clusters: cap,
    });

    if commit.is_some() {
        brief_cache()
            .lock()
            .map_err(|e| e.to_string())?
            .insert(cache_key, Arc::new(brief.clone()));
    }
    Ok(brief)
}

// ---------------------------------------------------------------------------
// Numeric & Text Helpers
// ---------------------------------------------------------------------------

fn round_2(v: f64) -> f64 {
    if !v.is_finite() {
        return 0.0;
    }
    (v * 100.0).round() / 100.0
}

fn round_3(v: f64) -> f64 {
    if !v.is_finite() {
        return 0.0;
    }
    (v * 1000.0).round() / 1000.0
}

fn sat_u32(n: usize) -> u32 {
    u32::try_from(n).unwrap_or(u32::MAX)
}

fn usize_f64(n: usize) -> f64 {
    f64::from(sat_u32(n))
}

fn percentile(sorted: &[f64], p: f64) -> f64 {
    if sorted.is_empty() {
        return 0.0;
    }
    let last = sorted.len() - 1;
    let raw = (usize_f64(last) * p).round();
    let idx = if raw <= 0.0 {
        0
    } else {
        let mut i = 0usize;
        while i < last && usize_f64(i) < raw {
            i += 1;
        }
        i
    };
    sorted[idx]
}

fn dir_of(path: &str) -> &str {
    path.rsplit_once('/').map_or("", |(d, _)| d)
}

fn top_segment(path: &str) -> &str {
    path.split('/').next().unwrap_or("")
}

fn strip_markdown_badges(line: &str) -> String {
    let trimmed = line.trim();
    if trimmed.is_empty()
        || trimmed.starts_with('#')
        || trimmed.starts_with("![")
        || trimmed.starts_with("[![")
        || trimmed.starts_with('<')
        || trimmed.starts_with("---")
        || trimmed.starts_with("===")
        || trimmed.starts_with("```")
        || trimmed.starts_with('|')
    {
        return String::new();
    }
    // Replace markdown links `[label](url)` with `label`.
    let mut out = String::with_capacity(trimmed.len());
    let chars: Vec<char> = trimmed.chars().collect();
    let mut i = 0;
    while i < chars.len() {
        if chars[i] == '['
            && let Some(end_label) = chars[i + 1..].iter().position(|&c| c == ']')
        {
            let close = i + 1 + end_label;
            if chars.get(close + 1) == Some(&'(')
                && let Some(end_url) = chars[close + 2..].iter().position(|&c| c == ')')
            {
                for &c in &chars[i + 1..close] {
                    out.push(c);
                }
                i = close + 2 + end_url + 1;
                continue;
            }
        }
        out.push(chars[i]);
        i += 1;
    }
    out.replace('`', "")
}

fn extract_readme_summary(files: &[Listed]) -> Option<String> {
    let readme = files.iter().find(|f| {
        !f.path.contains('/')
            && matches!(
                f.path.to_ascii_lowercase().as_str(),
                "readme.md" | "readme.markdown" | "readme.rst" | "readme.txt" | "readme"
            )
    })?;
    let text = readme.text?;
    let mut parts: Vec<String> = Vec::new();
    let mut len = 0usize;
    for line in text.lines() {
        let cleaned = strip_markdown_badges(line);
        if cleaned.is_empty() {
            if !parts.is_empty() && len >= 140 {
                break;
            }
            continue;
        }
        if !parts.is_empty() {
            len += 1;
        }
        len += cleaned.len();
        parts.push(cleaned);
        if len >= README_LIMIT {
            break;
        }
    }
    let joined = parts.join(" ");
    let collapsed: String = joined.split_whitespace().collect::<Vec<_>>().join(" ");
    if collapsed.is_empty() {
        return None;
    }
    if collapsed.chars().count() <= README_LIMIT {
        Some(collapsed)
    } else {
        let truncated: String = collapsed.chars().take(README_LIMIT - 3).collect();
        Some(format!("{}...", truncated.trim_end()))
    }
}

fn detect_inline_tests(files: &[Listed]) -> BTreeSet<String> {
    let mut out = BTreeSet::new();
    for f in files {
        let Some(text) = f.text else { continue };
        let is_rust = std::path::Path::new(f.path)
            .extension()
            .is_some_and(|e| e.eq_ignore_ascii_case("rs"));
        if is_rust && (text.contains("#[cfg(test)]") || text.contains("#[test]")) {
            out.insert(f.path.to_string());
        }
    }
    out
}

fn is_test_path(path: &str, conventions: &[String]) -> bool {
    if conventions.iter().any(|c| c.contains("test")) {
        return true;
    }
    let lower = path.to_ascii_lowercase();
    let parts: Vec<&str> = lower.split('/').collect();
    if parts
        .iter()
        .any(|p| matches!(*p, "test" | "tests" | "__tests__" | "spec" | "specs"))
    {
        return true;
    }
    let file = parts.last().copied().unwrap_or("");
    file.contains(".test.")
        || file.contains(".spec.")
        || file.ends_with("_test.go")
        || file.ends_with("_test.rs")
        || file.ends_with("_test.py")
        || file.starts_with("test_")
}

fn is_code_file(file: &FileNode) -> bool {
    if file.binary {
        return false;
    }
    let Some(lang) = file.language.as_deref() else {
        return false;
    };
    languages::table().get(lang).is_some_and(|spec| !spec.data)
}

fn entity_form_of(form: &str) -> EntityForm {
    if form == "crate" {
        EntityForm::Crate
    } else {
        EntityForm::Package
    }
}

// ---------------------------------------------------------------------------
// Indexed Graph View
// ---------------------------------------------------------------------------

struct BriefInputs<'a> {
    graph: &'a CodeGraph,
    commits: &'a [Commit],
    manifests: &'a [Found],
    installed: &'a BTreeMap<String, BTreeSet<String>>,
    local_deps: &'a [LocalDep],
    readme: Option<String>,
    inline_tested: &'a BTreeSet<String>,
    max_clusters: usize,
}

#[derive(Default)]
struct FileAst {
    control_blocks: u32,
    max_depth: u32,
    unsafe_or_concurrent: u32,
    total_defs: u32,
    exported_defs: u32,
    documented_exports: u32,
    type_defs: u32,
    action_defs: u32,
}

struct GraphIndex<'a> {
    dirs: BTreeMap<&'a str, &'a DirNode>,
    files: BTreeMap<&'a str, &'a FileNode>,
    file_of_node: HashMap<&'a str, &'a str>,
    ast_by_file: HashMap<&'a str, FileAst>,
    is_test: HashMap<&'a str, bool>,
    is_prod_code: HashMap<&'a str, bool>,
    defs_count: u32,
}

impl<'a> GraphIndex<'a> {
    fn build(graph: &'a CodeGraph) -> Self {
        let mut dirs: BTreeMap<&'a str, &'a DirNode> = BTreeMap::new();
        let mut files: BTreeMap<&'a str, &'a FileNode> = BTreeMap::new();
        let mut file_of_node: HashMap<&'a str, &'a str> = HashMap::new();
        let mut def_file: HashMap<&'a str, &'a str> = HashMap::new();
        let mut ast_by_file: HashMap<&'a str, FileAst> = HashMap::new();
        let mut defs_count = 0u32;

        for node in &graph.nodes {
            match node {
                Node::Dir(d) => {
                    dirs.insert(d.path.as_str(), d);
                }
                Node::File(f) => {
                    files.insert(f.path.as_str(), f);
                    file_of_node.insert(f.id.as_str(), f.path.as_str());
                }
                Node::Def(d) => {
                    defs_count = defs_count.saturating_add(1);
                    if let Some(fp) = d.file.strip_prefix("file:") {
                        def_file.insert(d.id.as_str(), fp);
                        file_of_node.insert(d.id.as_str(), fp);
                        record_def_ast(ast_by_file.entry(fp).or_default(), d);
                    }
                }
                Node::Block(_) => {}
            }
        }
        for node in &graph.nodes {
            if let Node::Block(b) = node {
                let fp = b
                    .def
                    .strip_prefix("file:")
                    .or_else(|| def_file.get(b.def.as_str()).copied());
                if let Some(fp) = fp {
                    file_of_node.insert(b.id.as_str(), fp);
                    let ast = ast_by_file.entry(fp).or_default();
                    if matches!(b.shape.as_str(), "branch" | "loop" | "match" | "try") {
                        ast.control_blocks = ast.control_blocks.saturating_add(1);
                    }
                    if matches!(b.shape.as_str(), "unsafe" | "concurrent") {
                        ast.unsafe_or_concurrent = ast.unsafe_or_concurrent.saturating_add(1);
                    }
                    ast.max_depth = ast.max_depth.max(b.depth);
                }
            }
        }

        let mut is_test = HashMap::with_capacity(files.len());
        let mut is_prod_code = HashMap::with_capacity(files.len());
        for (&path, &f) in &files {
            let test = is_test_path(path, &f.conventions);
            let code = is_code_file(f);
            is_test.insert(path, test);
            is_prod_code.insert(path, code && !test);
        }

        Self {
            dirs,
            files,
            file_of_node,
            ast_by_file,
            is_test,
            is_prod_code,
            defs_count,
        }
    }

    fn edge_file(&self, id: &'a str) -> Option<&'a str> {
        if let Some(&fp) = self.file_of_node.get(id) {
            return Some(fp);
        }
        id.strip_prefix("file:")
            .filter(|fp| self.files.contains_key(fp))
    }
}

fn record_def_ast(ast: &mut FileAst, d: &DefNode) {
    ast.total_defs = ast.total_defs.saturating_add(1);
    if d.exported {
        ast.exported_defs = ast.exported_defs.saturating_add(1);
        if d.doc.as_deref().is_some_and(|s| !s.trim().is_empty()) {
            ast.documented_exports = ast.documented_exports.saturating_add(1);
        }
    }
    let role = d.role.to_ascii_lowercase();
    if matches!(
        role.as_str(),
        "type" | "interface" | "struct" | "enum" | "trait" | "protocol" | "union"
    ) {
        ast.type_defs = ast.type_defs.saturating_add(1);
    } else if matches!(role.as_str(), "function" | "method" | "class" | "macro") {
        ast.action_defs = ast.action_defs.saturating_add(1);
    }
}

// ---------------------------------------------------------------------------
// Adaptive Subsystem Clustering
// ---------------------------------------------------------------------------

fn prod_lines_per_dir(index: &GraphIndex<'_>) -> BTreeMap<String, u32> {
    let mut out: BTreeMap<String, u32> = BTreeMap::new();
    for (&path, &f) in &index.files {
        if !index.is_prod_code.get(path).copied().unwrap_or(false) {
            continue;
        }
        let mut d = dir_of(path);
        loop {
            *out.entry(d.to_string()).or_insert(0) += f.measures.lines;
            if d.is_empty() {
                break;
            }
            d = dir_of(d);
        }
    }
    out
}

fn all_lines_and_files_per_dir(index: &GraphIndex<'_>) -> BTreeMap<String, (u32, u32)> {
    let mut out: BTreeMap<String, (u32, u32)> = BTreeMap::new();
    for (&path, &f) in &index.files {
        let mut d = dir_of(path);
        loop {
            let e = out.entry(d.to_string()).or_insert((0, 0));
            e.0 = e.0.saturating_add(f.measures.lines);
            e.1 = e.1.saturating_add(1);
            if d.is_empty() {
                break;
            }
            d = dir_of(d);
        }
    }
    out
}

fn direct_subdirs(parent: &str, dirs: &BTreeMap<&str, &DirNode>) -> Vec<String> {
    let prefix = if parent.is_empty() {
        String::new()
    } else {
        format!("{parent}/")
    };
    let mut out = Vec::new();
    for &d in dirs.keys() {
        if d.is_empty() || d == parent {
            continue;
        }
        let Some(rest) = d.strip_prefix(&prefix) else {
            continue;
        };
        if !rest.contains('/') {
            out.push(d.to_string());
        }
    }
    out
}

fn clean_subdirs(parent: &str, dirs: &BTreeMap<&str, &DirNode>) -> Vec<String> {
    direct_subdirs(parent, dirs)
        .into_iter()
        .filter(|s| {
            let base = s.rsplit('/').next().unwrap_or("");
            !base.starts_with('.') && base != "__pycache__"
        })
        .collect()
}

fn unwrap_dominant_subdir(
    index: &GraphIndex<'_>,
    prod_lines: &BTreeMap<String, u32>,
    total_prod: u32,
) -> Option<(String, Vec<String>)> {
    if total_prod == 0 {
        return None;
    }
    let tops = clean_subdirs("", &index.dirs);
    let dom = tops.iter().find(|t| {
        u64::from(prod_lines.get(*t).copied().unwrap_or(0)) * 100 >= u64::from(total_prod) * 65
    })?;
    let mut cur = dom.clone();
    for _ in 0..2 {
        let subs = clean_subdirs(&cur, &index.dirs);
        if subs.len() >= 2 {
            return Some((dom.clone(), subs));
        }
        if subs.len() == 1 {
            cur.clone_from(&subs[0]);
        } else {
            break;
        }
    }
    None
}

fn select_single_package_clusters(
    index: &GraphIndex<'_>,
    prod_lines: &BTreeMap<String, u32>,
    total_prod: u32,
) -> BTreeSet<String> {
    let mut candidates = BTreeSet::new();
    let src_subs = clean_subdirs("src", &index.dirs);
    let unwrapped_top = if src_subs.len() >= 2 {
        candidates.extend(src_subs);
        Some("src".to_string())
    } else if let Some((dom, subs)) = unwrap_dominant_subdir(index, prod_lines, total_prod) {
        candidates.extend(subs);
        Some(dom)
    } else {
        None
    };
    for top in clean_subdirs("", &index.dirs) {
        if unwrapped_top.as_deref() != Some(top.as_str()) {
            candidates.insert(top);
        }
    }
    if candidates.is_empty() {
        candidates.insert(String::new());
    }
    candidates
}

fn select_clusters(
    index: &GraphIndex<'_>,
    manifests: &[Found],
    max_clusters: usize,
) -> BTreeSet<String> {
    let prod_lines = prod_lines_per_dir(index);
    let all_stats = all_lines_and_files_per_dir(index);
    let total_prod = prod_lines.get("").copied().unwrap_or(0);
    let sig_threshold = 300u32.max(total_prod / 333);

    let non_root_entities: Vec<&Found> = manifests.iter().filter(|m| !m.path.is_empty()).collect();
    let entity_set: BTreeSet<String> = non_root_entities.iter().map(|m| m.path.clone()).collect();
    let mut candidates: BTreeSet<String> = if non_root_entities.len() >= 2 {
        let mut set = BTreeSet::new();
        for m in &non_root_entities {
            let lines = prod_lines.get(&m.path).copied().unwrap_or(0);
            let sig_subs: Vec<String> = clean_subdirs(&m.path, &index.dirs)
                .into_iter()
                .filter(|s| {
                    let base = s.rsplit('/').next().unwrap_or("");
                    base != "src"
                        && (prod_lines.get(s).copied().unwrap_or(0) >= 300
                            || all_stats.get(s).is_some_and(|&(l, _)| l >= sig_threshold))
                })
                .collect();
            let is_umbrella = total_prod > 0
                && u64::from(lines) * 5 >= u64::from(total_prod)
                && sig_subs.len() >= 4;
            if is_umbrella {
                set.extend(sig_subs);
            } else {
                set.insert(m.path.clone());
            }
        }
        set
    } else {
        select_single_package_clusters(index, &prod_lines, total_prod)
    };

    // Preserve significant non-code top-level hubs (`docs`, `tools`, `scripts`).
    for hub in ["docs", "tools", "scripts"] {
        if let Some(&(lines, files)) = all_stats.get(hub)
            && (lines >= 300 || files >= 5)
            && !candidates
                .iter()
                .any(|c| c == hub || c.starts_with(&format!("{hub}/")))
        {
            candidates.insert(hub.to_string());
        }
    }

    // Drop hidden dot-folders with < 400 lines.
    candidates.retain(|c| {
        if !c.starts_with('.') {
            return true;
        }
        all_stats.get(c).is_some_and(|&(lines, _)| lines >= 400)
    });

    // Enforce hard deterministic cluster cap by merging smallest non-entity leaves.
    while candidates.len() > max_clusters {
        let victim = candidates
            .iter()
            .filter(|c| !c.is_empty())
            .min_by(|a, b| {
                let ea = entity_set.contains(*a);
                let eb = entity_set.contains(*b);
                let la = all_stats.get(*a).map_or(0, |&(l, _)| l);
                let lb = all_stats.get(*b).map_or(0, |&(l, _)| l);
                ea.cmp(&eb).then(la.cmp(&lb)).then(a.cmp(b))
            })
            .cloned();
        let Some(v) = victim else { break };
        candidates.remove(&v);
    }

    if candidates.is_empty() {
        candidates.insert(String::new());
    }
    candidates
}

fn assign_cluster(path: &str, clusters: &BTreeSet<String>) -> String {
    let mut best = "";
    for c in clusters {
        if c.is_empty() {
            continue;
        }
        let matches = path == c
            || path
                .strip_prefix(c.as_str())
                .is_some_and(|rest| rest.starts_with('/'));
        if matches && c.len() > best.len() {
            best = c.as_str();
        }
    }
    best.to_string()
}

// ---------------------------------------------------------------------------
// Graph Algorithms: Tarjan SCC & Damped PageRank
// ---------------------------------------------------------------------------

struct Tarjan<'a> {
    adj: &'a [Vec<usize>],
    next_idx: usize,
    index: Vec<Option<usize>>,
    low: Vec<usize>,
    on_stack: Vec<bool>,
    stack: Vec<usize>,
    sccs: Vec<Vec<usize>>,
}

impl<'a> Tarjan<'a> {
    fn run(adj: &'a [Vec<usize>]) -> Vec<Vec<usize>> {
        let n = adj.len();
        let mut t = Self {
            adj,
            next_idx: 0,
            index: vec![None; n],
            low: vec![0; n],
            on_stack: vec![false; n],
            stack: Vec::new(),
            sccs: Vec::new(),
        };
        for v in 0..n {
            if t.index[v].is_none() {
                t.visit(v);
            }
        }
        t.sccs
    }

    fn visit(&mut self, root: usize) {
        // Iterative Tarjan to avoid stack overflow on large graphs.
        let mut call_stack: Vec<(usize, usize)> = vec![(root, 0)];
        while let Some((v, edge_i)) = call_stack.last_mut() {
            let v = *v;
            if *edge_i == 0 && self.index[v].is_none() {
                self.index[v] = Some(self.next_idx);
                self.low[v] = self.next_idx;
                self.next_idx += 1;
                self.stack.push(v);
                self.on_stack[v] = true;
            }
            if *edge_i < self.adj[v].len() {
                let w = self.adj[v][*edge_i];
                *edge_i += 1;
                if self.index[w].is_none() {
                    call_stack.push((w, 0));
                } else if self.on_stack[w]
                    && let Some(idx_w) = self.index[w]
                {
                    self.low[v] = self.low[v].min(idx_w);
                }
            } else {
                call_stack.pop();
                if let Some(&(parent, _)) = call_stack.last() {
                    self.low[parent] = self.low[parent].min(self.low[v]);
                }
                if self.index[v] == Some(self.low[v]) {
                    let mut comp = Vec::new();
                    while let Some(w) = self.stack.pop() {
                        self.on_stack[w] = false;
                        comp.push(w);
                        if w == v {
                            break;
                        }
                    }
                    comp.sort_unstable();
                    self.sccs.push(comp);
                }
            }
        }
    }
}

fn compute_layers(n: usize, out_edges: &[BTreeSet<usize>]) -> Vec<u32> {
    let adj: Vec<Vec<usize>> = out_edges
        .iter()
        .map(|s| s.iter().copied().collect())
        .collect();
    let sccs = Tarjan::run(&adj);
    let mut scc_of = vec![0usize; n];
    for (ci, comp) in sccs.iter().enumerate() {
        for &v in comp {
            scc_of[v] = ci;
        }
    }
    let m = sccs.len();
    let mut dag_out: Vec<BTreeSet<usize>> = vec![BTreeSet::new(); m];
    for (u, outs) in out_edges.iter().enumerate() {
        let su = scc_of[u];
        for &v in outs {
            let sv = scc_of[v];
            if su != sv {
                dag_out[su].insert(sv);
            }
        }
    }
    // Tarjan produces SCCs in reverse topological order: sinks (Ce=0) first.
    let mut scc_layer = vec![0u32; m];
    for (ci, outs) in dag_out.iter().enumerate() {
        let max_child = outs.iter().map(|&c| scc_layer[c]).max();
        scc_layer[ci] = max_child.map_or(0, |l| l.saturating_add(1));
    }
    (0..n).map(|v| scc_layer[scc_of[v]]).collect()
}

fn compute_pagerank(n: usize, out_weights: &[BTreeMap<usize, f64>]) -> Vec<f64> {
    if n == 0 {
        return Vec::new();
    }
    let nf = usize_f64(n);
    let mut pr = vec![1.0 / nf; n];
    let out_sum: Vec<f64> = out_weights
        .iter()
        .map(|m| m.values().copied().sum())
        .collect();

    for _ in 0..PAGERANK_ITERS {
        let mut next = vec![(1.0 - PAGERANK_DAMPING) / nf; n];
        let mut dangling = 0.0;
        for (u, &sum) in out_sum.iter().enumerate() {
            if sum <= 0.0 {
                dangling += pr[u];
            } else {
                for (&v, &w) in &out_weights[u] {
                    next[v] += PAGERANK_DAMPING * pr[u] * (w / sum);
                }
            }
        }
        let share = PAGERANK_DAMPING * dangling / nf;
        for val in &mut next {
            *val += share;
        }
        pr = next;
    }
    let max_pr = pr.iter().copied().fold(0.0_f64, f64::max);
    if max_pr <= 0.0 {
        return vec![0.0; n];
    }
    pr.into_iter().map(|v| round_3(v / max_pr)).collect()
}

// ---------------------------------------------------------------------------
// Edge, Co-change, & Cycle Analysis
// ---------------------------------------------------------------------------

#[derive(Default)]
struct EdgeSummary {
    prod_in: HashMap<String, BTreeSet<String>>,
    prod_out: HashMap<String, BTreeSet<String>>,
    test_in: HashMap<String, BTreeSet<String>>,
    cluster_edge_weights: BTreeMap<(String, String), (f64, u32, u32)>,
    intra_prod_edges: BTreeMap<String, u32>,
}

fn summarize_edges(
    index: &GraphIndex<'_>,
    graph: &CodeGraph,
    cluster_of_file: &HashMap<String, String>,
    local_deps: &[LocalDep],
    clusters: &BTreeSet<String>,
) -> EdgeSummary {
    let mut sum = EdgeSummary::default();
    let mut prod_pair_seen: HashSet<(String, String, &'static str)> = HashSet::new();

    for edge in &graph.edges {
        let (Some(from), Some(to)) = (index.edge_file(&edge.from), index.edge_file(&edge.to))
        else {
            continue;
        };
        if from == to {
            continue;
        }
        let from_test = index.is_test.get(from).copied().unwrap_or(false);
        let to_test = index.is_test.get(to).copied().unwrap_or(false);
        if from_test {
            if !to_test {
                sum.test_in
                    .entry(to.to_string())
                    .or_default()
                    .insert(from.to_string());
            }
            continue;
        }
        if to_test {
            continue;
        }
        let w = match edge.kind {
            "imports" | "implements" => 1.0,
            "calls" => 0.35,
            _ => 0.25,
        };
        if prod_pair_seen.insert((from.to_string(), to.to_string(), edge.kind)) {
            sum.prod_out
                .entry(from.to_string())
                .or_default()
                .insert(to.to_string());
            sum.prod_in
                .entry(to.to_string())
                .or_default()
                .insert(from.to_string());
        }
        let (Some(cf), Some(ct)) = (cluster_of_file.get(from), cluster_of_file.get(to)) else {
            continue;
        };
        if cf == ct {
            *sum.intra_prod_edges.entry(cf.clone()).or_insert(0) += 1;
        } else {
            let entry = sum
                .cluster_edge_weights
                .entry((cf.clone(), ct.clone()))
                .or_insert((0.0, 0, 0));
            entry.0 += w;
            if edge.kind == "imports" || edge.kind == "implements" {
                entry.1 = entry.1.saturating_add(1);
            } else if edge.kind == "calls" {
                entry.2 = entry.2.saturating_add(1);
            }
        }
    }

    // Add local Cargo/workspace manifest deps when no static edge already connects them.
    for dep in local_deps {
        let cf = assign_cluster(&dep.from_dir, clusters);
        let ct = assign_cluster(&dep.to_dir, clusters);
        if cf.is_empty() || ct.is_empty() || cf == ct {
            continue;
        }
        sum.cluster_edge_weights
            .entry((cf, ct))
            .or_insert((4.0, 1, 0));
    }
    sum
}

fn find_file_cycles(
    index: &GraphIndex<'_>,
    prod_out: &HashMap<String, BTreeSet<String>>,
    cluster_of_file: &HashMap<String, String>,
) -> (Vec<CycleBrief>, BTreeMap<String, u32>) {
    let prod_files: Vec<String> = index
        .files
        .keys()
        .filter(|p| index.is_prod_code.get(**p).copied().unwrap_or(false))
        .map(|p| (*p).to_string())
        .collect();
    let idx_of: HashMap<&str, usize> = prod_files
        .iter()
        .enumerate()
        .map(|(i, p)| (p.as_str(), i))
        .collect();
    let mut adj: Vec<Vec<usize>> = vec![Vec::new(); prod_files.len()];
    for (i, path) in prod_files.iter().enumerate() {
        if let Some(outs) = prod_out.get(path) {
            for target in outs {
                if let Some(&j) = idx_of.get(target.as_str()) {
                    adj[i].push(j);
                }
            }
        }
    }
    let mut cycles: Vec<CycleBrief> = Vec::new();
    let mut cycle_files_per_cluster: BTreeMap<String, u32> = BTreeMap::new();
    for comp in Tarjan::run(&adj) {
        if comp.len() < 2 {
            continue;
        }
        let mut names: Vec<String> = comp.iter().map(|&i| prod_files[i].clone()).collect();
        names.sort();
        let mut clus: BTreeSet<String> = BTreeSet::new();
        for f in &names {
            if let Some(c) = cluster_of_file.get(f)
                && !c.is_empty()
            {
                clus.insert(c.clone());
                *cycle_files_per_cluster.entry(c.clone()).or_insert(0) += 1;
            }
        }
        cycles.push(CycleBrief {
            size: sat_u32(names.len()),
            clusters: clus.into_iter().collect(),
            sample_files: names.into_iter().take(6).collect(),
        });
    }
    cycles.sort_by(|a, b| {
        b.size
            .cmp(&a.size)
            .then_with(|| a.sample_files.cmp(&b.sample_files))
    });
    cycles.truncate(MAX_CYCLES);
    (cycles, cycle_files_per_cluster)
}

fn compute_cochange(
    commits: &[Commit],
    cluster_of_file: &HashMap<String, String>,
    cluster_lang: &BTreeMap<String, String>,
) -> Vec<CochangePair> {
    let mut cluster_commits: BTreeMap<String, u32> = BTreeMap::new();
    let mut pair_commits: BTreeMap<(String, String), u32> = BTreeMap::new();
    for commit in commits {
        if commit.files.len() > BULK_COMMIT_FILES {
            continue;
        }
        let touched: Vec<String> = commit
            .files
            .iter()
            .filter_map(|f| cluster_of_file.get(f))
            .filter(|c| !c.is_empty())
            .cloned()
            .collect::<BTreeSet<_>>()
            .into_iter()
            .collect();
        if touched.is_empty() {
            continue;
        }
        for c in &touched {
            *cluster_commits.entry(c.clone()).or_insert(0) += 1;
        }
        for i in 0..touched.len() {
            for j in (i + 1)..touched.len() {
                // `touched` is sorted from BTreeSet, so (a, b) is already canonical a < b.
                *pair_commits
                    .entry((touched[i].clone(), touched[j].clone()))
                    .or_insert(0) += 1;
            }
        }
    }

    let mut pairs: Vec<CochangePair> = Vec::new();
    for ((a, b), co) in pair_commits {
        if co < MIN_BRIDGE_COCOMMITS {
            continue;
        }
        let ca = cluster_commits.get(&a).copied().unwrap_or(0);
        let cb = cluster_commits.get(&b).copied().unwrap_or(0);
        let union = ca.saturating_add(cb).saturating_sub(co);
        if union == 0 {
            continue;
        }
        let jaccard = round_2(f64::from(co) / f64::from(union));
        if jaccard < MIN_BRIDGE_JACCARD {
            continue;
        }
        let la = cluster_lang.get(&a).map_or("other", String::as_str);
        let lb = cluster_lang.get(&b).map_or("other", String::as_str);
        let cross_language = la != lb && la != "other" && lb != "other";
        pairs.push(CochangePair {
            a,
            b,
            co_commits: co,
            jaccard,
            cross_language,
        });
    }
    pairs.sort_by(|x, y| {
        y.co_commits
            .cmp(&x.co_commits)
            .then_with(|| y.jaccard.total_cmp(&x.jaccard))
            .then_with(|| x.a.cmp(&y.a))
            .then_with(|| x.b.cmp(&y.b))
    });
    pairs.truncate(MAX_COCHANGE_PAIRS);
    pairs
}

// ---------------------------------------------------------------------------
// Classification & Geography Hints
// ---------------------------------------------------------------------------

fn primary_language_of(files: &[&FileNode]) -> String {
    let mut by_lang: BTreeMap<&str, u32> = BTreeMap::new();
    for f in files {
        if f.binary {
            continue;
        }
        if let Some(lang) = f.language.as_deref() {
            *by_lang.entry(lang).or_insert(0) += f.measures.lines.max(1);
        }
    }
    by_lang
        .into_iter()
        .max_by(|(la, va), (lb, vb)| va.cmp(vb).then_with(|| lb.cmp(la)))
        .map_or_else(|| "other".to_string(), |(l, _)| l.to_string())
}

fn classify_activity(median_days: f64, recent_share: f64, churn_per_file: f64) -> ActivityState {
    if recent_share >= 0.35 || (median_days <= 3.0 && recent_share > 0.0) {
        ActivityState::ThrivingActive
    } else if median_days <= 14.0 || recent_share > 0.0 {
        ActivityState::SteadyLivedIn
    } else if median_days <= 45.0 || churn_per_file >= 4.0 {
        ActivityState::SettledMature
    } else if median_days <= 120.0 {
        ActivityState::QuietStale
    } else {
        ActivityState::FossilizedNeglected
    }
}

fn activity_of(files: &[&FileNode]) -> Option<ClusterActivity> {
    let dated: Vec<_> = files
        .iter()
        .filter_map(|f| f.measures.history.as_ref())
        .collect();
    if dated.is_empty() {
        return None;
    }
    let mut stale: Vec<f64> = dated
        .iter()
        .filter_map(|h| h.dormancy_days.map(f64::from))
        .collect();
    stale.sort_by(f64::total_cmp);
    let median = round_2(percentile(&stale, 0.5));
    let p90 = round_2(percentile(&stale, 0.9));
    let recent_14d = sat_u32(dated.iter().filter(|h| h.recent > 0).count());
    let total_commits: u64 = dated.iter().map(|h| u64::from(h.commits)).sum();
    let total_commits_f = f64::from(u32::try_from(total_commits).unwrap_or(u32::MAX));
    let churn = round_2(total_commits_f / usize_f64(dated.len()));
    let recent_share = f64::from(recent_14d) / usize_f64(dated.len());
    Some(ClusterActivity {
        state: classify_activity(median, recent_share, churn),
        median_stale_days: median,
        p90_stale_days: p90,
        recent_14d_files: recent_14d,
        churn_per_file: churn,
    })
}

fn test_pairing_of(
    files: &[&FileNode],
    index: &GraphIndex<'_>,
    test_in: &HashMap<String, BTreeSet<String>>,
    inline_tested: &BTreeSet<String>,
) -> ClusterTestPairing {
    let mut test_files = 0u32;
    let mut prod_files = 0u32;
    let mut ext_tested = 0u32;
    let mut inl_tested = 0u32;
    let mut covered = 0u32;
    for f in files {
        let p = f.path.as_str();
        if index.is_test.get(p).copied().unwrap_or(false) {
            test_files = test_files.saturating_add(1);
            continue;
        }
        if !index.is_prod_code.get(p).copied().unwrap_or(false) {
            continue;
        }
        prod_files = prod_files.saturating_add(1);
        let has_ext = test_in.get(p).is_some_and(|s| !s.is_empty());
        let has_inl = inline_tested.contains(p);
        if has_ext {
            ext_tested = ext_tested.saturating_add(1);
        }
        if has_inl {
            inl_tested = inl_tested.saturating_add(1);
        }
        if has_ext || has_inl {
            covered = covered.saturating_add(1);
        }
    }
    let share = if prod_files == 0 {
        0.0
    } else {
        round_2(f64::from(covered) / f64::from(prod_files))
    };
    let state = if prod_files == 0 && test_files > 0 {
        TestPairingState::TestOnly
    } else if prod_files == 0 {
        TestPairingState::NonCode
    } else if share >= 0.55 {
        TestPairingState::WellGuarded
    } else if share >= 0.30 {
        TestPairingState::PartiallyTested
    } else if share > 0.0 || test_files > 0 {
        TestPairingState::LightlyTested
    } else {
        TestPairingState::Untested
    };
    ClusterTestPairing {
        state,
        test_files,
        externally_tested: ext_tested,
        inline_tested: inl_tested,
        covered_share: share,
    }
}

fn ast_profile_of(prod_files: &[&FileNode], index: &GraphIndex<'_>) -> ClusterAstProfile {
    let mut lines = 0u32;
    let mut control = 0u32;
    let mut max_depth = 0u32;
    let mut unsafe_conc = 0u32;
    let mut total_defs = 0u32;
    let mut exported = 0u32;
    let mut doc_exports = 0u32;
    let mut types = 0u32;
    let mut actions = 0u32;
    for f in prod_files {
        lines = lines.saturating_add(f.measures.lines);
        if let Some(a) = index.ast_by_file.get(f.path.as_str()) {
            control = control.saturating_add(a.control_blocks);
            max_depth = max_depth.max(a.max_depth);
            unsafe_conc = unsafe_conc.saturating_add(a.unsafe_or_concurrent);
            total_defs = total_defs.saturating_add(a.total_defs);
            exported = exported.saturating_add(a.exported_defs);
            doc_exports = doc_exports.saturating_add(a.documented_exports);
            types = types.saturating_add(a.type_defs);
            actions = actions.saturating_add(a.action_defs);
        }
    }
    ClusterAstProfile {
        cyclomatic_per_100_loc: if lines == 0 {
            0.0
        } else {
            round_2(f64::from(control) * 100.0 / f64::from(lines))
        },
        max_nesting_depth: max_depth,
        unsafe_or_concurrent_blocks: unsafe_conc,
        export_ratio: if total_defs == 0 {
            0.0
        } else {
            round_2(f64::from(exported) / f64::from(total_defs))
        },
        doc_coverage_on_exports: if exported == 0 {
            0.0
        } else {
            round_2(f64::from(doc_exports) / f64::from(exported))
        },
        type_to_action_ratio: if actions == 0 {
            0.0
        } else {
            round_2(f64::from(types) / f64::from(actions))
        },
    }
}

fn quality_profile_of(files: &[&FileNode]) -> Option<ClusterQualityProfile> {
    let mut qualities: Vec<f64> = Vec::new();
    let mut importances: Vec<f64> = Vec::new();
    let mut concepts: BTreeMap<String, (f64, u32)> = BTreeMap::new();
    for f in files {
        let Some(val) = f.judged.as_ref().and_then(|j| j.get("value")) else {
            continue;
        };
        if let Some(q) = val.get("quality").and_then(serde_json::Value::as_f64) {
            qualities.push(q);
        }
        if let Some(imp) = val.get("importance").and_then(serde_json::Value::as_f64) {
            importances.push(imp);
        }
        if let Some(map) = val.get("concepts").and_then(serde_json::Value::as_object) {
            for (k, v) in map {
                if let Some(score) = v.as_f64() {
                    let e = concepts.entry(k.clone()).or_insert((0.0, 0));
                    e.0 += score;
                    e.1 = e.1.saturating_add(1);
                }
            }
        }
    }
    if qualities.is_empty() {
        return None;
    }
    qualities.sort_by(f64::total_cmp);
    let n = usize_f64(qualities.len());
    let mean_q = qualities.iter().sum::<f64>() / n;
    let variance = qualities
        .iter()
        .map(|&q| {
            let d = q - mean_q;
            d * d
        })
        .sum::<f64>()
        / n;
    let mean_imp = if importances.is_empty() {
        0.0
    } else {
        importances.iter().sum::<f64>() / usize_f64(importances.len())
    };
    let mut means: Vec<(String, f64)> = concepts
        .into_iter()
        .filter(|(_, (_, c))| *c > 0)
        .map(|(k, (s, c))| (k, s / f64::from(c)))
        .collect();
    means.sort_by(|a, b| a.1.total_cmp(&b.1).then_with(|| a.0.cmp(&b.0)));
    let weakest_concept = means.first().map(|(k, _)| k.clone());
    let strongest_concept = means.last().map(|(k, _)| k.clone());
    Some(ClusterQualityProfile {
        judged_files: sat_u32(qualities.len()),
        mean_quality: round_2(mean_q),
        p10_quality: round_2(percentile(&qualities, 0.1)),
        quality_variance: round_3(variance),
        mean_importance: round_2(mean_imp),
        weakest_concept,
        strongest_concept,
    })
}

struct RoleInputs<'a> {
    id: &'a str,
    primary_language: &'a str,
    prod_code_files: u32,
    lines: u32,
    ca: u32,
    eff_ca: u32,
    ce: u32,
    layer: u32,
    max_layer: u32,
    hub: f64,
    instability: f64,
}

fn has_token(text: &str, wanted: &[&str]) -> bool {
    text.split(|c: char| !c.is_ascii_alphanumeric())
        .filter(|s| !s.is_empty())
        .any(|seg| wanted.iter().any(|w| seg.eq_ignore_ascii_case(w)))
}

fn classify_role(r: &RoleInputs<'_>) -> ClusterRole {
    let lower = r.id.to_ascii_lowercase();
    if lower.starts_with("docs") || r.primary_language == "markdown" || r.prod_code_files == 0 {
        return ClusterRole::DocsReference;
    }
    if has_token(
        r.id,
        &[
            "example", "examples", "fixture", "fixtures", "sample", "samples",
        ],
    ) {
        return ClusterRole::ExampleFixture;
    }
    if lower.starts_with("tools")
        || lower.starts_with("scripts")
        || lower.starts_with("bench")
        || lower.starts_with("bin")
    {
        return ClusterRole::UtilityTooling;
    }
    if r.eff_ca == 0 && r.ce == 0 {
        return ClusterRole::IsolatedSubtree;
    }
    if r.layer == 0 && r.eff_ca >= 2 && r.instability <= 0.15 {
        return ClusterRole::FoundationHub;
    }
    if has_token(r.id, &["main", "cli", "renderer", "cmd"]) && r.ce > r.ca {
        return ClusterRole::Entrypoint;
    }
    if r.ce >= 4 && r.eff_ca >= 3 {
        return ClusterRole::Orchestrator;
    }
    if r.max_layer >= 2 && r.layer == r.max_layer && r.ca <= 1 && r.ce >= 2 {
        return ClusterRole::Entrypoint;
    }
    if r.lines >= 3_000 || r.hub >= 0.45 {
        return ClusterRole::CoreEngine;
    }
    if has_token(
        r.id,
        &[
            "adapter", "adapters", "bridge", "bridges", "pieces", "haste",
        ],
    ) || r.lines < 600
    {
        return ClusterRole::AdapterBridge;
    }
    if r.eff_ca >= 2 {
        ClusterRole::DomainLibrary
    } else {
        ClusterRole::LeafFeature
    }
}

fn classify_coupling(eff_ca: u32, ce: u32, cycle_files: u32, prod_files: u32) -> CouplingLevel {
    if eff_ca == 0 && ce == 0 {
        return CouplingLevel::SelfContained;
    }
    if cycle_files >= 4 || (prod_files > 0 && cycle_files * 3 >= prod_files) {
        return CouplingLevel::Entangled;
    }
    let total = eff_ca.saturating_add(ce);
    if total >= 8 {
        CouplingLevel::Tight
    } else if total >= 4 {
        CouplingLevel::Moderate
    } else {
        CouplingLevel::Loose
    }
}

fn geography_hint_of(
    id: &str,
    role: ClusterRole,
    hub: f64,
    eff_ca: u32,
    activity: Option<&ClusterActivity>,
    tests: &ClusterTestPairing,
) -> ClusterGeographyHint {
    let elevation = match role {
        ClusterRole::FoundationHub => ElevationCue::SummitTor,
        ClusterRole::CoreEngine if hub >= 0.5 => ElevationCue::SummitTor,
        ClusterRole::Entrypoint | ClusterRole::Orchestrator => ElevationCue::HighRidge,
        ClusterRole::CoreEngine => ElevationCue::SteppedTerrace,
        ClusterRole::AdapterBridge => ElevationCue::RiverFlat,
        ClusterRole::IsolatedSubtree => ElevationCue::ShelteredHollow,
        ClusterRole::DomainLibrary
        | ClusterRole::LeafFeature
        | ClusterRole::UtilityTooling
        | ClusterRole::DocsReference
        | ClusterRole::ExampleFixture => ElevationCue::RollingMidland,
    };
    let vernacular = match role {
        ClusterRole::FoundationHub => VernacularCue::StoneCitadel,
        ClusterRole::DocsReference => VernacularCue::ScholarlyArchive,
        ClusterRole::UtilityTooling => VernacularCue::WildHeath,
        ClusterRole::AdapterBridge => VernacularCue::CoastalHarbor,
        ClusterRole::IsolatedSubtree => VernacularCue::WeatheredRuin,
        ClusterRole::Entrypoint => {
            if has_token(
                id,
                &[
                    "renderer",
                    "ui",
                    "gui",
                    "web",
                    "webapp",
                    "frontend",
                    "views",
                    "components",
                ],
            ) {
                VernacularCue::GardenVillage
            } else {
                VernacularCue::CoastalHarbor
            }
        }
        ClusterRole::Orchestrator => {
            if has_token(id, &["service", "services", "server", "api"]) {
                VernacularCue::CoastalHarbor
            } else {
                VernacularCue::TimberWorkshop
            }
        }
        ClusterRole::CoreEngine => {
            if hub >= 0.5 && has_token(id, &["engine"]) {
                VernacularCue::WoodlandSanctuary
            } else if has_token(id, &["draw", "net"]) {
                VernacularCue::CoastalHarbor
            } else {
                VernacularCue::TimberWorkshop
            }
        }
        ClusterRole::DomainLibrary | ClusterRole::ExampleFixture | ClusterRole::LeafFeature => {
            VernacularCue::GardenVillage
        }
    };
    let ecology = match activity.map(|a| a.state) {
        Some(ActivityState::FossilizedNeglected | ActivityState::QuietStale) => {
            if eff_ca >= 2 {
                EcologicalCue::AncientMossy
            } else {
                EcologicalCue::OvergrownRuin
            }
        }
        Some(ActivityState::ThrivingActive) => {
            if matches!(
                tests.state,
                TestPairingState::LightlyTested
                    | TestPairingState::Untested
                    | TestPairingState::NonCode
            ) {
                EcologicalCue::SunWornWorking
            } else {
                EcologicalCue::LushThriving
            }
        }
        Some(ActivityState::SteadyLivedIn | ActivityState::SettledMature) | None => {
            if matches!(role, ClusterRole::IsolatedSubtree) {
                EcologicalCue::OvergrownRuin
            } else {
                EcologicalCue::TendedSteady
            }
        }
    };
    ClusterGeographyHint {
        elevation,
        vernacular,
        ecology,
    }
}

fn classify_scale(prod_code_files: u32) -> RepoScale {
    match prod_code_files {
        0..=14 => RepoScale::Tiny,
        15..=59 => RepoScale::Small,
        60..=249 => RepoScale::Medium,
        250..=1_199 => RepoScale::Large,
        _ => RepoScale::Massive,
    }
}

const UI_CLUSTER_TOKENS: &[&str] = &[
    "ui",
    "gui",
    "web",
    "webapp",
    "frontend",
    "renderer",
    "app",
    "apps",
    "client",
    "views",
    "components",
];
const UI_PATH_TOKENS: &[&str] = &["ui", "gui", "frontend", "renderer", "views", "components"];
const UI_STACK_DEPS: &[&str] = &[
    "react",
    "react-dom",
    "electron",
    "vue",
    "svelte",
    "next",
    "nuxt",
    "vite",
    "solid-js",
    "preact",
    "@angular/core",
    "tauri",
];
const ENGINE_TOKENS: &[&str] = &["engine", "core", "kernel", "runtime", "daemon"];
const CLI_TOKENS: &[&str] = &["cmd", "cli", "bin"];
const SERVICE_TOKENS: &[&str] = &["server", "service", "services", "api", "gateway", "broker"];

fn has_ui_extension(path: &str) -> bool {
    Path::new(path)
        .extension()
        .and_then(|e| e.to_str())
        .is_some_and(|ext| {
            ext.eq_ignore_ascii_case("tsx")
                || ext.eq_ignore_ascii_case("jsx")
                || ext.eq_ignore_ascii_case("vue")
                || ext.eq_ignore_ascii_case("svelte")
        })
}

fn has_web_asset_extension(path: &str) -> bool {
    Path::new(path)
        .extension()
        .and_then(|e| e.to_str())
        .is_some_and(|ext| {
            ext.eq_ignore_ascii_case("html")
                || ext.eq_ignore_ascii_case("htm")
                || ext.eq_ignore_ascii_case("css")
                || ext.eq_ignore_ascii_case("scss")
        })
}

fn classify_archetype(
    project_name: &str,
    index: &GraphIndex<'_>,
    clusters: &[ClusterBrief],
    manifests: &[Found],
    installed: &BTreeMap<String, BTreeSet<String>>,
    languages: &[LanguageShare],
    prod_code_files: u32,
) -> ArchitectureArchetype {
    if prod_code_files == 0 {
        return ArchitectureArchetype::DocsOrContent;
    }
    let lower_name = project_name.to_ascii_lowercase();
    let primary_lang = languages.first().map_or("", |l| l.name.as_str());
    let has_rust_crate = manifests.iter().any(|m| m.form == "crate");
    let has_js_pkg = manifests.iter().any(|m| m.form == "package");
    let has_ui_dep = installed
        .values()
        .flatten()
        .any(|dep| UI_STACK_DEPS.iter().any(|u| dep.eq_ignore_ascii_case(u)));
    let has_web_ext = index
        .files
        .keys()
        .any(|p| has_ui_extension(p) || has_web_asset_extension(p));
    let has_lua_plugin_layout = index.dirs.keys().any(|d| {
        *d == "lua" || *d == "plugin" || d.starts_with("lua/") || d.starts_with("plugin/")
    });
    let has_editor_ext = Path::new(project_name)
        .extension()
        .and_then(|e| e.to_str())
        .is_some_and(|ext| ext.eq_ignore_ascii_case("nvim") || ext.eq_ignore_ascii_case("vim"));
    let is_editor_plugin = !has_ui_dep
        && !has_web_ext
        && (has_editor_ext
            || ((primary_lang == "lua" || primary_lang == "vim") && has_lua_plugin_layout));
    let is_static_site = !has_ui_dep && lower_name.ends_with(".github.io");
    let has_ui = !is_editor_plugin
        && (has_ui_dep
            || clusters.iter().any(|c| has_token(&c.id, UI_CLUSTER_TOKENS))
            || index
                .files
                .keys()
                .any(|p| has_token(p, UI_PATH_TOKENS) || has_ui_extension(p)));
    let has_engine = clusters.iter().any(|c| has_token(&c.id, ENGINE_TOKENS));
    let has_cli = is_editor_plugin
        || clusters.iter().any(|c| has_token(&c.id, CLI_TOKENS))
        || index.files.keys().any(|p| {
            let l = p.to_ascii_lowercase();
            has_token(p, &["cmd", "cli"])
                || l.ends_with("/cli.ts")
                || l.ends_with("/cli.rs")
                || l.ends_with("/cli.mjs")
                || l.ends_with("/cli.js")
        });
    let has_service = clusters.iter().any(|c| has_token(&c.id, SERVICE_TOKENS));

    if (has_rust_crate && has_js_pkg) || (has_engine && has_ui && manifests.len() >= 3) {
        return ArchitectureArchetype::EngineAndAppSplit;
    }
    if manifests.len() >= 4 {
        return ArchitectureArchetype::MonorepoPlatform;
    }
    if is_static_site {
        return ArchitectureArchetype::DocsOrContent;
    }
    if has_ui {
        return ArchitectureArchetype::DesktopOrWebApp;
    }
    if has_cli {
        return ArchitectureArchetype::CliTool;
    }
    if has_service {
        return ArchitectureArchetype::ServiceOrApi;
    }
    if languages
        .first()
        .is_some_and(|l| l.name == "markdown" && l.share >= 0.6)
    {
        return ArchitectureArchetype::DocsOrContent;
    }
    ArchitectureArchetype::PureLibrary
}

fn outskirts_hint_of(
    archetype: ArchitectureArchetype,
    scale: RepoScale,
    corridors: &[CorridorBrief],
    clusters: &[ClusterBrief],
) -> OutskirtsHint {
    let bridges = corridors
        .iter()
        .filter(|c| c.class == CorridorClass::BridgeCrossing)
        .count();
    let max_layer = clusters.iter().map(|c| c.layer).max().unwrap_or(0);
    let exposure = match archetype {
        ArchitectureArchetype::EngineAndAppSplit => OutskirtsExposure::TwinBays,
        ArchitectureArchetype::MonorepoPlatform | ArchitectureArchetype::DocsOrContent => {
            OutskirtsExposure::WideBay
        }
        ArchitectureArchetype::DesktopOrWebApp | ArchitectureArchetype::ServiceOrApi => {
            OutskirtsExposure::Headland
        }
        ArchitectureArchetype::CliTool => OutskirtsExposure::Cove,
        ArchitectureArchetype::PureLibrary => OutskirtsExposure::Sheltered,
    };
    let shore = match archetype {
        ArchitectureArchetype::ServiceOrApi => OutskirtsShore::Estuary,
        ArchitectureArchetype::PureLibrary => OutskirtsShore::Cliffs,
        ArchitectureArchetype::DocsOrContent | ArchitectureArchetype::DesktopOrWebApp => {
            OutskirtsShore::Beaches
        }
        ArchitectureArchetype::EngineAndAppSplit
        | ArchitectureArchetype::MonorepoPlatform
        | ArchitectureArchetype::CliTool => OutskirtsShore::Mixed,
    };
    let horizon = if max_layer >= 4 || matches!(scale, RepoScale::Large | RepoScale::Massive) {
        OutskirtsHorizon::Highlands
    } else if matches!(archetype, ArchitectureArchetype::PureLibrary) {
        OutskirtsHorizon::Crags
    } else if max_layer >= 2
        || (matches!(archetype, ArchitectureArchetype::CliTool) && clusters.len() >= 5)
    {
        OutskirtsHorizon::Ranges
    } else {
        OutskirtsHorizon::LowDowns
    };
    let waters = if bridges > 0
        || corridors.len() >= 10
        || matches!(
            archetype,
            ArchitectureArchetype::EngineAndAppSplit | ArchitectureArchetype::ServiceOrApi
        ) {
        OutskirtsWaters::Abundant
    } else if corridors.len() >= 4 {
        OutskirtsWaters::Balanced
    } else {
        OutskirtsWaters::Spare
    };
    let rationale = format!(
        "{:?} architecture ({} clusters, max layer L{}, {} cross-language bridges).",
        archetype,
        clusters.len(),
        max_layer,
        bridges
    );
    OutskirtsHint {
        exposure,
        shore,
        horizon,
        waters,
        rationale,
    }
}

// ---------------------------------------------------------------------------
// Corridors, Hotspots, Stale Pockets, Isolated Subtrees, Hero Candidates
// ---------------------------------------------------------------------------

fn build_corridors(edge_summary: &EdgeSummary, cochange: &[CochangePair]) -> Vec<CorridorBrief> {
    let mut corridors: Vec<CorridorBrief> = Vec::new();
    let max_weight = edge_summary
        .cluster_edge_weights
        .values()
        .map(|&(w, _, _)| w)
        .fold(1.0_f64, f64::max);

    for ((from, to), &(weight, imports, calls)) in &edge_summary.cluster_edge_weights {
        if weight < 1.0 {
            continue;
        }
        let (class, geography_cue) = if weight >= max_weight * 0.20 || imports >= 25 {
            let cue = if calls > imports {
                CorridorGeographyCue::RiverChannel
            } else {
                CorridorGeographyCue::MainRoad
            };
            (CorridorClass::TrunkHighway, cue)
        } else if weight >= max_weight * 0.05 || imports >= 6 {
            (CorridorClass::TradeRoute, CorridorGeographyCue::VillageLane)
        } else {
            (CorridorClass::Footpath, CorridorGeographyCue::Footpath)
        };
        corridors.push(CorridorBrief {
            from: from.clone(),
            to: to.clone(),
            weight: round_2(weight),
            imports,
            calls,
            co_commits: None,
            jaccard: None,
            class,
            geography_cue,
        });
    }

    // Canonicalize undirected cross-language BridgeCrossing endpoints (`from <= to`).
    let mut seen_bridges: BTreeSet<(String, String)> = BTreeSet::new();
    for pair in cochange.iter().filter(|p| p.cross_language) {
        let (from, to) = if pair.a <= pair.b {
            (pair.a.clone(), pair.b.clone())
        } else {
            (pair.b.clone(), pair.a.clone())
        };
        if !seen_bridges.insert((from.clone(), to.clone())) {
            continue;
        }
        corridors.push(CorridorBrief {
            from,
            to,
            weight: round_2(f64::from(pair.co_commits) * pair.jaccard * 4.0),
            imports: 0,
            calls: 0,
            co_commits: Some(pair.co_commits),
            jaccard: Some(pair.jaccard),
            class: CorridorClass::BridgeCrossing,
            geography_cue: CorridorGeographyCue::StoneBridge,
        });
    }

    corridors.sort_by(|a, b| {
        let ba = a.class == CorridorClass::BridgeCrossing;
        let bb = b.class == CorridorClass::BridgeCrossing;
        b.weight
            .total_cmp(&a.weight)
            .then_with(|| bb.cmp(&ba))
            .then_with(|| a.from.cmp(&b.from))
            .then_with(|| a.to.cmp(&b.to))
    });
    corridors.truncate(MAX_CORRIDORS);
    corridors
}

fn build_hotspots(
    index: &GraphIndex<'_>,
    cluster_of_file: &HashMap<String, String>,
    edges: &EdgeSummary,
    inline_tested: &BTreeSet<String>,
) -> (Vec<HotspotBrief>, Vec<HotspotBrief>) {
    let mut all: Vec<HotspotBrief> = Vec::new();
    for (&path, &f) in &index.files {
        if !index.is_prod_code.get(path).copied().unwrap_or(false) {
            continue;
        }
        let fan_in = sat_u32(edges.prod_in.get(path).map_or(0, BTreeSet::len));
        let fan_out = sat_u32(edges.prod_out.get(path).map_or(0, BTreeSet::len));
        let commits = f.measures.history.as_ref().map_or(0, |h| h.commits);
        let recent_14d = f.measures.history.as_ref().map_or(0, |h| h.recent);
        let tested =
            edges.test_in.get(path).is_some_and(|s| !s.is_empty()) || inline_tested.contains(path);
        let score = round_2(
            f64::from(fan_in) * 1.15
                + f64::from(commits) * 0.9
                + f64::from(recent_14d) * 1.5
                + (1.0 + f64::from(f.measures.lines) / 50.0).ln() * 6.0,
        );
        all.push(HotspotBrief {
            path: path.to_string(),
            cluster: cluster_of_file.get(path).cloned().unwrap_or_default(),
            lines: f.measures.lines,
            fan_in,
            fan_out,
            commits,
            recent_14d,
            score,
            tested,
        });
    }
    all.sort_by(|a, b| {
        b.score
            .total_cmp(&a.score)
            .then_with(|| a.path.cmp(&b.path))
    });
    let untested: Vec<HotspotBrief> = all
        .iter()
        .filter(|h| !h.tested)
        .take(MAX_UNTESTED_HOTSPOTS)
        .cloned()
        .collect();
    all.truncate(MAX_HOTSPOTS);
    (all, untested)
}

fn build_stale_pockets(
    index: &GraphIndex<'_>,
    cluster_of_file: &HashMap<String, String>,
) -> Vec<StalePocket> {
    let mut by_dir: BTreeMap<String, Vec<&FileNode>> = BTreeMap::new();
    for (&path, &f) in &index.files {
        let dir = dir_of(path);
        if dir.is_empty() {
            continue;
        }
        // Group at depth <= 2 so pockets are meaningful folders rather than leaf dirs.
        let mut parts = dir.split('/');
        let key = match (parts.next(), parts.next()) {
            (Some(a), Some(b)) => format!("{a}/{b}"),
            (Some(a), None) => a.to_string(),
            _ => continue,
        };
        by_dir.entry(key).or_default().push(f);
    }

    let mut pockets: Vec<StalePocket> = Vec::new();
    for (path, files) in by_dir {
        if files.len() < 2 {
            continue;
        }
        let Some(act) = activity_of(&files) else {
            continue;
        };
        if act.median_stale_days < 30.0 {
            continue;
        }
        let lines: u32 = files.iter().map(|f| f.measures.lines).sum();
        let cluster = files
            .first()
            .and_then(|f| cluster_of_file.get(&f.path))
            .cloned()
            .unwrap_or_default();
        pockets.push(StalePocket {
            path,
            cluster,
            files: sat_u32(files.len()),
            lines,
            median_stale_days: act.median_stale_days,
            state: act.state,
        });
    }
    pockets.sort_by(|a, b| {
        b.median_stale_days
            .total_cmp(&a.median_stale_days)
            .then_with(|| b.lines.cmp(&a.lines))
            .then_with(|| a.path.cmp(&b.path))
    });
    pockets.truncate(MAX_STALE_POCKETS);
    pockets
}

fn build_isolated_subtrees(
    index: &GraphIndex<'_>,
    cluster_of_file: &HashMap<String, String>,
    edges: &EdgeSummary,
) -> (Vec<IsolatedSubtree>, u32) {
    let mut test_helper_files = 0u32;
    let mut orphan_by_dir: BTreeMap<String, Vec<&FileNode>> = BTreeMap::new();

    for (&path, &f) in &index.files {
        if !index.is_prod_code.get(path).copied().unwrap_or(false) {
            continue;
        }
        let prod_in = edges.prod_in.get(path).map_or(0, BTreeSet::len);
        let prod_out = edges.prod_out.get(path).map_or(0, BTreeSet::len);
        let test_in = edges.test_in.get(path).map_or(0, BTreeSet::len);
        if prod_in == 0 && test_in > 0 {
            test_helper_files = test_helper_files.saturating_add(1);
            continue;
        }
        if prod_in == 0 && prod_out == 0 && f.measures.lines >= 20 {
            let dir = dir_of(path);
            let key = if dir.is_empty() {
                path.to_string()
            } else {
                dir.to_string()
            };
            orphan_by_dir.entry(key).or_default().push(f);
        }
    }

    let mut out: Vec<IsolatedSubtree> = Vec::new();
    for (path, files) in orphan_by_dir {
        let lines: u32 = files.iter().map(|f| f.measures.lines).sum();
        let act = activity_of(&files);
        let median_stale = act.as_ref().map(|a| a.median_stale_days);
        let reason = if median_stale.is_some_and(|d| d >= 30.0) {
            IsolationReason::ZeroInboundAndStale
        } else if files.len() >= 2 {
            IsolationReason::OrphanDirectory
        } else {
            IsolationReason::UnreachableCode
        };
        let cluster = files
            .first()
            .and_then(|f| cluster_of_file.get(&f.path))
            .cloned()
            .unwrap_or_default();
        out.push(IsolatedSubtree {
            path,
            cluster,
            files: sat_u32(files.len()),
            lines,
            median_stale_days: median_stale,
            reason,
        });
    }
    out.sort_by(|a, b| b.lines.cmp(&a.lines).then_with(|| a.path.cmp(&b.path)));
    out.truncate(MAX_ISOLATED_SUBTREES);
    (out, test_helper_files)
}

fn build_hero_candidates(clusters: &[ClusterBrief]) -> Vec<HeroCandidate> {
    let mut scored: Vec<(f64, &ClusterBrief)> = clusters
        .iter()
        .filter(|c| {
            let eff_ca = c.afferent.saturating_add(sat_u32(c.bridge_peers.len()));
            c.prod_code_files > 0 && !(c.lines < 400 && eff_ca <= 1)
        })
        .map(|c| {
            let eff_ca = c.afferent.saturating_add(sat_u32(c.bridge_peers.len()));
            let score = c.hub_centrality
                * (1.0 + f64::from(c.lines) / 100.0).log10()
                * (1.0 + 0.35 * f64::from(eff_ca));
            (score, c)
        })
        .collect();
    scored.sort_by(|(sa, a), (sb, b)| sb.total_cmp(sa).then_with(|| a.id.cmp(&b.id)));
    scored
        .into_iter()
        .take(MAX_HERO_CANDIDATES)
        .map(|(_, c)| HeroCandidate {
            cluster_id: c.id.clone(),
            role: c.role,
            hub_centrality: c.hub_centrality,
            lines: c.lines,
            lead_file: c.entry.clone().or_else(|| c.key_files.first().cloned()),
            reason: format!(
                "L{} {:?}, Ca={}{}, centrality={:.2}",
                c.layer,
                c.role,
                c.afferent,
                if c.bridge_peers.is_empty() {
                    String::new()
                } else {
                    format!("+{} bridges", c.bridge_peers.len())
                },
                c.hub_centrality
            ),
        })
        .collect()
}

// ---------------------------------------------------------------------------
// Main Compute Orchestrator
// ---------------------------------------------------------------------------

fn compute_languages(index: &GraphIndex<'_>) -> Vec<LanguageShare> {
    let mut counts: BTreeMap<String, (u32, u32)> = BTreeMap::new();
    let mut total_lines = 0u64;
    for f in index.files.values() {
        if f.binary {
            continue;
        }
        let lang = f.language.as_deref().unwrap_or("other").to_string();
        let e = counts.entry(lang).or_insert((0, 0));
        e.0 = e.0.saturating_add(1);
        e.1 = e.1.saturating_add(f.measures.lines);
        total_lines = total_lines.saturating_add(u64::from(f.measures.lines));
    }
    let denom = f64::from(u32::try_from(total_lines).unwrap_or(u32::MAX)).max(1.0);
    let mut list: Vec<LanguageShare> = counts
        .into_iter()
        .map(|(name, (files, lines))| LanguageShare {
            name,
            files,
            lines,
            share: round_3(f64::from(lines) / denom),
        })
        .collect();
    list.sort_by(|a, b| b.lines.cmp(&a.lines).then_with(|| a.name.cmp(&b.name)));
    list.truncate(12);
    list
}

fn history_totals(commits: &[Commit]) -> (Option<u32>, Option<f64>, Option<u32>) {
    if commits.is_empty() {
        return (None, None, None);
    }
    let min_at = commits.iter().map(|c| c.at).min().unwrap_or(0);
    let max_at = commits.iter().map(|c| c.at).max().unwrap_or(0);
    let authors: BTreeSet<&str> = commits.iter().map(|c| c.author.as_str()).collect();
    let span_secs = max_at.saturating_sub(min_at);
    let span_days = round_2(f64::from(u32::try_from(span_secs).unwrap_or(u32::MAX)) / DAY_SECS);
    (
        Some(sat_u32(commits.len())),
        Some(span_days),
        Some(sat_u32(authors.len())),
    )
}

struct ClusterTopology {
    ordered_ids: Vec<String>,
    out_adj: Vec<BTreeSet<usize>>,
    in_adj: Vec<BTreeSet<usize>>,
    layers: Vec<u32>,
    max_layer: u32,
    hub_scores: Vec<f64>,
    bridge_peers: BTreeMap<String, BTreeSet<String>>,
}

fn build_cluster_topology(
    ordered_ids: Vec<String>,
    edge_summary: &EdgeSummary,
    cochange_pairs: &[CochangePair],
) -> ClusterTopology {
    let id_to_idx: HashMap<&str, usize> = ordered_ids
        .iter()
        .enumerate()
        .map(|(i, id)| (id.as_str(), i))
        .collect();
    let mut bridge_peers: BTreeMap<String, BTreeSet<String>> = BTreeMap::new();
    for p in cochange_pairs.iter().filter(|p| p.cross_language) {
        bridge_peers
            .entry(p.a.clone())
            .or_default()
            .insert(p.b.clone());
        bridge_peers
            .entry(p.b.clone())
            .or_default()
            .insert(p.a.clone());
    }

    let n = ordered_ids.len();
    let mut out_adj: Vec<BTreeSet<usize>> = vec![BTreeSet::new(); n];
    let mut in_adj: Vec<BTreeSet<usize>> = vec![BTreeSet::new(); n];
    let mut pr_weights: Vec<BTreeMap<usize, f64>> = vec![BTreeMap::new(); n];

    for ((from, to), &(w, _, _)) in &edge_summary.cluster_edge_weights {
        if let (Some(&u), Some(&v)) = (id_to_idx.get(from.as_str()), id_to_idx.get(to.as_str()))
            && u != v
        {
            out_adj[u].insert(v);
            in_adj[v].insert(u);
            *pr_weights[u].entry(v).or_insert(0.0) += w;
        }
    }
    for p in cochange_pairs.iter().filter(|p| p.cross_language) {
        if let (Some(&u), Some(&v)) = (id_to_idx.get(p.a.as_str()), id_to_idx.get(p.b.as_str()))
            && u != v
        {
            let bw = f64::from(p.co_commits) * p.jaccard * 2.0;
            *pr_weights[u].entry(v).or_insert(0.0) += bw;
            *pr_weights[v].entry(u).or_insert(0.0) += bw;
        }
    }

    let layers = compute_layers(n, &out_adj);
    let max_layer = layers.iter().copied().max().unwrap_or(0);
    let hub_scores = compute_pagerank(n, &pr_weights);
    ClusterTopology {
        ordered_ids,
        out_adj,
        in_adj,
        layers,
        max_layer,
        hub_scores,
        bridge_peers,
    }
}

struct ClusterBuildCtx<'a> {
    inputs: &'a BriefInputs<'a>,
    index: &'a GraphIndex<'a>,
    edge_summary: &'a EdgeSummary,
    cycle_files_per_cluster: &'a BTreeMap<String, u32>,
    cluster_lang: &'a BTreeMap<String, String>,
    manifest_by_dir: HashMap<&'a str, &'a Found>,
}

fn key_files_of(prod_files: &[&FileNode], edge_summary: &EdgeSummary) -> Vec<String> {
    let mut ranked: Vec<(&FileNode, usize)> = prod_files
        .iter()
        .map(|&f| {
            let fi = edge_summary.prod_in.get(&f.path).map_or(0, BTreeSet::len);
            (f, fi)
        })
        .collect();
    ranked.sort_by(|(fa, ia), (fb, ib)| {
        ib.cmp(ia)
            .then_with(|| fb.measures.lines.cmp(&fa.measures.lines))
            .then_with(|| fa.path.cmp(&fb.path))
    });
    ranked
        .into_iter()
        .take(3)
        .map(|(f, _)| f.path.clone())
        .collect()
}

fn ratio_2(num: u32, den: u32) -> f64 {
    if den == 0 {
        0.0
    } else {
        round_2(f64::from(num) / f64::from(den))
    }
}

fn cluster_label(id: &str, project_name: &str, manifest: Option<&Found>) -> (String, String) {
    let out_id = if id.is_empty() {
        top_segment(project_name).to_string()
    } else {
        id.to_string()
    };
    let name = manifest.map_or_else(
        || {
            if id.is_empty() {
                project_name.to_string()
            } else {
                id.to_string()
            }
        },
        |m| m.name.clone(),
    );
    (out_id, name)
}

fn build_one_cluster(
    ctx: &ClusterBuildCtx<'_>,
    topo: &ClusterTopology,
    idx: usize,
    all_files: &[&FileNode],
) -> ClusterBrief {
    let id = &topo.ordered_ids[idx];
    let prod_files: Vec<&FileNode> = all_files
        .iter()
        .copied()
        .filter(|f| {
            ctx.index
                .is_prod_code
                .get(f.path.as_str())
                .copied()
                .unwrap_or(false)
        })
        .collect();
    let prod_count = sat_u32(prod_files.len());
    let lines: u32 = all_files.iter().map(|f| f.measures.lines).sum();
    let ca = sat_u32(topo.in_adj[idx].len());
    let ce = sat_u32(topo.out_adj[idx].len());
    let peers: Vec<String> = topo
        .bridge_peers
        .get(id)
        .map_or_else(Vec::new, |s| s.iter().cloned().collect());
    let eff_ca = ca.saturating_add(sat_u32(peers.len()));
    let instability = ratio_2(ce, eff_ca.saturating_add(ce));
    let layer = topo.layers[idx];
    let hub = topo.hub_scores[idx];
    let primary_language = ctx
        .cluster_lang
        .get(id)
        .cloned()
        .unwrap_or_else(|| "other".to_string());
    let role = classify_role(&RoleInputs {
        id,
        primary_language: &primary_language,
        prod_code_files: prod_count,
        lines,
        ca,
        eff_ca,
        ce,
        layer,
        max_layer: topo.max_layer,
        hub,
        instability,
    });
    let cycle_file_count = ctx.cycle_files_per_cluster.get(id).copied().unwrap_or(0);
    let intra = ctx
        .edge_summary
        .intra_prod_edges
        .get(id)
        .copied()
        .unwrap_or(0);
    let activity = activity_of(if prod_files.is_empty() {
        all_files
    } else {
        &prod_files
    });
    let tests = test_pairing_of(
        all_files,
        ctx.index,
        &ctx.edge_summary.test_in,
        ctx.inputs.inline_tested,
    );
    let manifest = ctx.manifest_by_dir.get(id.as_str()).copied();
    let (out_id, name) = cluster_label(id, &ctx.inputs.graph.name, manifest);

    ClusterBrief {
        id: out_id,
        name,
        entity_form: manifest.map(|m| entity_form_of(m.form)),
        entry: manifest.and_then(|m| m.entry.clone()),
        primary_language,
        role,
        layer,
        flow_depth: ratio_2(layer, topo.max_layer),
        hub_centrality: hub,
        files: sat_u32(all_files.len()),
        prod_code_files: prod_count,
        lines,
        afferent: ca,
        efferent: ce,
        instability,
        coupling_level: classify_coupling(eff_ca, ce, cycle_file_count, prod_count),
        internal_edge_density: ratio_2(intra, prod_count),
        cycle_file_count,
        bridge_peers: peers,
        geography_hint: geography_hint_of(id, role, hub, eff_ca, activity.as_ref(), &tests),
        activity,
        tests,
        ast_profile: ast_profile_of(&prod_files, ctx.index),
        quality_profile: quality_profile_of(all_files),
        key_files: key_files_of(&prod_files, ctx.edge_summary),
    }
}

fn build_project_overview(
    inputs: &BriefInputs<'_>,
    index: &GraphIndex<'_>,
    clusters: &[ClusterBrief],
    test_helper_files: u32,
) -> ProjectOverview {
    let languages = compute_languages(index);
    let prod_code_files = sat_u32(index.is_prod_code.values().filter(|&&v| v).count());
    let test_files = sat_u32(index.is_test.values().filter(|&&v| v).count());
    let total_lines: u32 = index.files.values().map(|f| f.measures.lines).sum();
    let (commits, history_span_days, authors) = history_totals(inputs.commits);
    let scale = classify_scale(prod_code_files);
    let archetype = classify_archetype(
        &inputs.graph.name,
        index,
        clusters,
        inputs.manifests,
        inputs.installed,
        &languages,
        prod_code_files,
    );
    let external_stack: BTreeMap<String, Vec<String>> = inputs
        .installed
        .iter()
        .filter(|(_, names)| !names.is_empty())
        .map(|(k, names)| (k.clone(), names.iter().take(24).cloned().collect()))
        .collect();
    ProjectOverview {
        project_id: inputs.graph.project_id.clone(),
        name: inputs.graph.name.clone(),
        commit: inputs.graph.commit.clone(),
        readme_summary: inputs.readme.clone(),
        archetype,
        scale,
        languages,
        external_stack,
        totals: RepoTotals {
            dirs: sat_u32(index.dirs.len()),
            files: sat_u32(index.files.len()),
            prod_code_files,
            test_files,
            test_helper_files,
            lines: total_lines,
            defs: index.defs_count,
            resolved_edges: sat_u32(inputs.graph.edges.len()),
            pending_refs: sat_u32(inputs.graph.pending.len()),
            commits,
            history_span_days,
            authors,
        },
    }
}

fn compute(inputs: &BriefInputs<'_>) -> ArchitecturalBrief {
    let index = GraphIndex::build(inputs.graph);
    let cluster_ids = select_clusters(&index, inputs.manifests, inputs.max_clusters);
    let mut cluster_of_file: HashMap<String, String> = HashMap::with_capacity(index.files.len());
    let mut files_in_cluster: BTreeMap<String, Vec<&FileNode>> = BTreeMap::new();
    for (&path, &f) in &index.files {
        let cid = assign_cluster(path, &cluster_ids);
        cluster_of_file.insert(path.to_string(), cid.clone());
        if !cid.is_empty() || cluster_ids.contains("") {
            files_in_cluster.entry(cid).or_default().push(f);
        }
    }

    let ordered_ids: Vec<String> = files_in_cluster.keys().cloned().collect();
    let edge_summary = summarize_edges(
        &index,
        inputs.graph,
        &cluster_of_file,
        inputs.local_deps,
        &cluster_ids,
    );
    let (cycles, cycle_files_per_cluster) =
        find_file_cycles(&index, &edge_summary.prod_out, &cluster_of_file);
    let cluster_lang: BTreeMap<String, String> = ordered_ids
        .iter()
        .map(|id| {
            let fs = files_in_cluster.get(id).map_or(&[][..], Vec::as_slice);
            (id.clone(), primary_language_of(fs))
        })
        .collect();
    let cochange_pairs = compute_cochange(inputs.commits, &cluster_of_file, &cluster_lang);
    let topo = build_cluster_topology(ordered_ids, &edge_summary, &cochange_pairs);

    let ctx = ClusterBuildCtx {
        inputs,
        index: &index,
        edge_summary: &edge_summary,
        cycle_files_per_cluster: &cycle_files_per_cluster,
        cluster_lang: &cluster_lang,
        manifest_by_dir: inputs
            .manifests
            .iter()
            .map(|m| (m.path.as_str(), m))
            .collect(),
    };
    let mut clusters: Vec<ClusterBrief> = (0..topo.ordered_ids.len())
        .map(|idx| {
            let fs = files_in_cluster
                .get(&topo.ordered_ids[idx])
                .map_or(&[][..], Vec::as_slice);
            build_one_cluster(&ctx, &topo, idx, fs)
        })
        .collect();
    clusters.sort_by(|a, b| {
        a.layer
            .cmp(&b.layer)
            .then_with(|| b.hub_centrality.total_cmp(&a.hub_centrality))
            .then_with(|| a.id.cmp(&b.id))
    });

    let corridors = build_corridors(&edge_summary, &cochange_pairs);
    let (hotspots, untested_hotspots) = build_hotspots(
        &index,
        &cluster_of_file,
        &edge_summary,
        inputs.inline_tested,
    );
    let stale_pockets = build_stale_pockets(&index, &cluster_of_file);
    let (isolated_subtrees, test_helper_files) =
        build_isolated_subtrees(&index, &cluster_of_file, &edge_summary);
    let world_hero_candidates = build_hero_candidates(&clusters);
    let project = build_project_overview(inputs, &index, &clusters, test_helper_files);
    let outskirts_hint = outskirts_hint_of(project.archetype, project.scale, &corridors, &clusters);

    ArchitecturalBrief {
        schema_version: BRIEF_SCHEMA_VERSION,
        project,
        outskirts_hint,
        world_hero_candidates,
        clusters,
        corridors,
        hotspots,
        untested_hotspots,
        cycles,
        cochange_pairs,
        stale_pockets,
        isolated_subtrees,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::process::Command;

    fn make_dir(name: &str, files: &[(&str, &str)]) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("gaia-brief-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        for (rel, body) in files {
            let p = dir.join(rel);
            if let Some(parent) = p.parent() {
                std::fs::create_dir_all(parent).ok();
            }
            std::fs::write(&p, body).ok();
        }
        dir
    }

    fn git(dir: &Path, args: &[&str], date: &str) {
        let status = Command::new("git")
            .arg("-C")
            .arg(dir)
            .env("GIT_AUTHOR_NAME", "Tester")
            .env("GIT_AUTHOR_EMAIL", "tester@example.com")
            .env("GIT_COMMITTER_NAME", "Tester")
            .env("GIT_COMMITTER_EMAIL", "tester@example.com")
            .env("GIT_AUTHOR_DATE", date)
            .env("GIT_COMMITTER_DATE", date)
            .args(args)
            .status();
        assert!(status.is_ok_and(|s| s.success()), "git {args:?} failed");
    }

    #[test]
    fn non_git_directory_is_deterministic_and_omits_git_fields() {
        let dir = make_dir(
            "non-git",
            &[
                ("README.md", "# Demo Tool\n\n![badge](https://example.com/b.svg)\n\nBuilds tidy worlds from code.\n"),
                ("package.json", r#"{"name":"demo-cli","dependencies":{"commander":"^12.0.0"}}"#),
                ("src/cli/index.ts", "import { run } from '../core/run.ts';\nexport function main() { return run(); }\n"),
                ("src/core/run.ts", "export function run(): number {\n  if (true) { return 42; }\n  return 0;\n}\n"),
                ("src/helpers/meadow.ts", "export function makeFixture(): string {\n  const a = 1;\n  const b = 2;\n  return `${a}-${b}`;\n}\n".repeat(6).as_str()),
                ("tests/core.test.ts", "import { run } from '../src/core/run.ts';\nimport { makeFixture } from '../src/helpers/meadow.ts';\nexport const ok = [run(), makeFixture()];\n"),
            ],
        );

        let a = build(&dir, false, None).ok();
        let b = build(&dir, false, None).ok();
        assert!(a.is_some() && b.is_some());
        let (Some(a), Some(b)) = (a, b) else { return };

        let ja = serde_json::to_string(&a).ok();
        let jb = serde_json::to_string(&b).ok();
        assert_eq!(ja, jb, "brief JSON must be byte-identical across runs");
        assert!(a.project.commit.is_none());
        assert!(a.project.totals.commits.is_none());
        assert!(a.clusters.iter().all(|c| c.activity.is_none()));
        assert_eq!(
            a.project.readme_summary.as_deref(),
            Some("Builds tidy worlds from code.")
        );
        // Test-only helper must be counted in `test_helper_files` and never flagged as isolated.
        assert_eq!(a.project.totals.test_helper_files, 1);
        assert!(
            !a.isolated_subtrees
                .iter()
                .any(|s| s.path.contains("helpers")),
            "test-only helpers must not appear in isolatedSubtrees"
        );
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn rpc_serializes_kebab_enums_and_enforces_caps() {
        let mut files: Vec<(String, String)> = Vec::new();
        for i in 0..10 {
            files.push((
                format!("packages/p{i}/package.json"),
                format!(r#"{{"name":"@demo/p{i}"}}"#),
            ));
            files.push((
                format!("packages/p{i}/src/index.ts"),
                format!("export function fn{i}() {{ return {i}; }}\n"),
            ));
        }
        let refs: Vec<(&str, &str)> = files
            .iter()
            .map(|(p, c)| (p.as_str(), c.as_str()))
            .collect();
        let dir = make_dir("rpc-cap", &refs);

        let req = serde_json::json!({
            "jsonrpc": "2.0",
            "id": 7,
            "method": "project.brief",
            "params": { "root": dir.to_string_lossy(), "maxClusters": 6 }
        });
        let resp = crate::rpc::handle(&req.to_string(), &mut |_| {});
        let result = &resp["result"];
        assert_eq!(result["schemaVersion"], BRIEF_SCHEMA_VERSION);
        let clusters = result["clusters"].as_array();
        assert!(clusters.is_some_and(|c| c.len() <= 6));
        assert!(result["outskirtsHint"]["exposure"].is_string());
        assert!(result["outskirtsHint"]["waters"].is_string());

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn rust_mod_local_crate_inline_tests_and_canonical_bridges() {
        let dir = make_dir(
            "polyglot-git",
            &[
                (
                    "Cargo.toml",
                    "[workspace]\nmembers = [\"engine\", \"haste\"]\n",
                ),
                (
                    "haste/Cargo.toml",
                    "[package]\nname = \"demo-haste\"\nversion = \"0.1.0\"\n",
                ),
                (
                    "haste/src/lib.rs",
                    "pub fn boost() -> u32 { 1 }\n\n#[cfg(test)]\nmod tests {\n    #[test]\n    fn works() { assert_eq!(super::boost(), 1); }\n}\n",
                ),
                (
                    "engine/Cargo.toml",
                    "[package]\nname = \"demo-engine\"\nversion = \"0.1.0\"\n\n[dependencies]\ndemo-haste = { path = \"../haste\" }\n",
                ),
                (
                    "engine/src/lib.rs",
                    "pub mod core;\nuse demo_haste::boost;\npub fn run() -> u32 { boost() + core::step() }\n",
                ),
                ("engine/src/core.rs", "pub fn step() -> u32 { 2 }\n"),
                ("schema/package.json", r#"{"name":"@demo/schema"}"#),
                (
                    "schema/src/index.ts",
                    "export interface Protocol { readonly v: number; }\n",
                ),
            ],
        );

        git(&dir, &["init", "-q"], "2026-01-01T12:00:00Z");
        git(&dir, &["add", "."], "2026-01-01T12:00:00Z");
        git(
            &dir,
            &["commit", "-q", "-m", "init"],
            "2026-01-01T12:00:00Z",
        );

        // Create 5 co-commits touching `engine` (Rust) and `schema` (TS) to form a bridge.
        for day in 2..=6 {
            let date = format!("2026-01-0{day}T12:00:00Z");
            let _ = std::fs::write(
                dir.join("engine/src/core.rs"),
                format!("pub fn step() -> u32 {{ {day} }}\n"),
            );
            let _ = std::fs::write(
                dir.join("schema/src/index.ts"),
                format!(
                    "export interface Protocol {{ readonly v: number; readonly r{day}?: boolean; }}\n"
                ),
            );
            git(&dir, &["add", "."], &date);
            git(&dir, &["commit", "-q", "-m", &format!("sync {day}")], &date);
        }

        let brief = build(&dir, false, None).ok();
        assert!(brief.is_some());
        let Some(brief) = brief else { return };

        // `haste` inline #[cfg(test)] should credit inline_tested = 1.
        let haste = brief.clusters.iter().find(|c| c.id == "haste");
        assert!(haste.is_some_and(|c| c.tests.inline_tested == 1));

        // `engine -> haste` local Cargo path dep corridor should exist.
        assert!(
            brief
                .corridors
                .iter()
                .any(|c| c.from == "engine" && c.to == "haste"),
            "expected engine -> haste corridor"
        );

        // Cross-language bridge between `engine` and `schema` must be canonicalized (`engine` <= `schema`).
        let bridge = brief
            .corridors
            .iter()
            .find(|c| c.class == CorridorClass::BridgeCrossing);
        assert!(bridge.is_some(), "expected cross-language BridgeCrossing");
        if let Some(b) = bridge {
            assert!(
                b.from <= b.to,
                "BridgeCrossing endpoints must be canonicalized: {} -> {}",
                b.from,
                b.to
            );
            assert_eq!((b.from.as_str(), b.to.as_str()), ("engine", "schema"));
        }

        // Verify `mod core;` resolved into a static import edge in `CodeGraph`.
        let g = crate::graph::build(&dir).ok();
        assert!(g.is_some_and(|g| {
            g.edges.iter().any(|e| {
                (e.from == "file:engine/src/lib.rs" || e.from.starts_with("def:engine/src/lib.rs#"))
                    && e.to == "file:engine/src/core.rs"
                    && e.kind == "imports"
            })
        }));

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn classify_archetype_uses_word_boundaries_not_substrings() {
        // Substrings containing `ui` (`tensorguide`, `build`, `suite`) or `app` (`wrapper`, `mapper`)
        // must never misclassify a Python library as DesktopOrWebApp.
        let lib_dir = make_dir(
            "tensorguide-like",
            &[
                (
                    "README.md",
                    "# TensorGuide\n\nMinimal tensor math library.\n",
                ),
                (
                    "pyproject.toml",
                    "[project]\nname = \"tensorguide\"\ndependencies = [\"numpy\"]\n",
                ),
                (
                    "tensorguide/build/ops.py",
                    "def add(a, b):\n    return a + b\n\ndef mul(a, b):\n    return a * b\n",
                ),
                (
                    "tensorguide/wrapper/mapper.py",
                    "def wrap(x):\n    return [x]\n\ndef unwrap(xs):\n    return xs[0]\n",
                ),
                (
                    "tensorguide/suite/runner.py",
                    "def run(x):\n    return x * 2\n\ndef step(x):\n    return run(x) + 1\n",
                ),
            ],
        );
        let lib_brief = build(&lib_dir, false, None).ok();
        assert_eq!(
            lib_brief.as_ref().map(|b| b.project.archetype),
            Some(ArchitectureArchetype::PureLibrary)
        );
        let _ = std::fs::remove_dir_all(&lib_dir);

        // Real UI app detected via manifest dependency (`react`/`vite`) or segment token (`components`/`ui`).
        let app_dir = make_dir(
            "react-web-app",
            &[
                (
                    "package.json",
                    r#"{"name":"studio","dependencies":{"react":"^19.0.0","vite":"^6.0.0"}}"#,
                ),
                (
                    "src/components/Canvas.tsx",
                    "export function Canvas() { return null; }\n",
                ),
                (
                    "src/index.ts",
                    "import { Canvas } from './components/Canvas';\nexport const root = Canvas;\n",
                ),
            ],
        );
        let app_brief = build(&app_dir, false, None).ok();
        assert_eq!(
            app_brief.as_ref().map(|b| b.project.archetype),
            Some(ArchitectureArchetype::DesktopOrWebApp)
        );
        let _ = std::fs::remove_dir_all(&app_dir);

        // Lua Neovim plugin with terminal `ui/` module classifies as CliTool (not a web/desktop app)
        // and unwraps its nested `lua/review/{core,ui}` subsystems into distinct clusters.
        let plugin_dir = make_dir(
            "code-review.nvim",
            &[
                (
                    "plugin/code-review.lua",
                    "vim.api.nvim_create_user_command('Review', function() end, {})\n",
                ),
                (
                    "lua/review/ui/panel.lua",
                    "local M = {}\nfunction M.open() return true end\nreturn M\n",
                ),
                (
                    "lua/review/core/git.lua",
                    "local M = {}\nfunction M.diff() return '' end\nreturn M\n",
                ),
                (
                    "lua/review/init.lua",
                    "local panel = require('review.ui.panel')\nreturn panel\n",
                ),
            ],
        );
        let plugin_brief = build(&plugin_dir, false, None).ok();
        assert_eq!(
            plugin_brief.as_ref().map(|b| b.project.archetype),
            Some(ArchitectureArchetype::CliTool)
        );
        assert!(
            plugin_brief.as_ref().is_some_and(|b| b
                .clusters
                .iter()
                .any(|c| c.id == "lua/review/ui")
                && b.clusters.iter().any(|c| c.id == "lua/review/core")),
            "expected unwrapped lua/review subclusters"
        );
        let _ = std::fs::remove_dir_all(&plugin_dir);
    }

    #[test]
    fn static_github_io_directory_classifies_as_docs_or_content() {
        let site_parent =
            std::env::temp_dir().join(format!("gaia-brief-site-{}", std::process::id()));
        let site_dir = site_parent.join("demo.github.io");
        let _ = std::fs::remove_dir_all(&site_parent);
        for (rel, body) in [
            (
                "README.md",
                "# Demo Directory\n\nPublishes a static index.\n",
            ),
            ("build_directory.py", "def build():\n    return 'ok'\n"),
            ("directory/crawl.py", "def crawl():\n    return []\n"),
            ("assets/theme.css", "body { color: #111; }\n"),
        ] {
            let p = site_dir.join(rel);
            if let Some(parent) = p.parent() {
                std::fs::create_dir_all(parent).ok();
            }
            std::fs::write(&p, body).ok();
        }
        let site_brief = build(&site_dir, false, None).ok();
        assert_eq!(
            site_brief.as_ref().map(|b| b.project.archetype),
            Some(ArchitectureArchetype::DocsOrContent)
        );
        let _ = std::fs::remove_dir_all(&site_parent);
    }
}
