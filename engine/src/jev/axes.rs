//! The understanding pass, which scores importance and quality at every level.
//! Each request covers one folder or file and its parts. Folders go top-down
//! and each file goes after its folder, so every request includes the project's
//! description and the answers above it.
//!
//! `values` then combines quality upward by arithmetic. A file's best and worst
//! definitions come from their quality weighted by importance, so a file's
//! request picks none. Every word, level, weight and pick is in
//! `engine/vocab/understanding.toml`.

use super::calls::{Call, Ctx, Question, Unit, version_of, vocab_version};
use super::tokens::tokens;
use crate::graph::model::{CodeGraph, DefNode, DirNode, FileNode, Node};
use serde::Deserialize;
use serde_json::{Map, Value, json};
use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};
use std::sync::OnceLock;

const VOCAB: &str = include_str!("../../vocab/understanding.toml");

#[derive(Deserialize)]
struct Parts {
    skip_roles: Vec<String>,
}

/// Tells a kind of file. The language decides where it is known.
#[derive(Deserialize)]
struct Kind {
    languages: Vec<String>,
    extensions: Vec<String>,
    #[serde(default)]
    names: Vec<String>,
}

#[derive(Deserialize)]
struct LeftOut {
    extensions: Vec<String>,
    names: Vec<String>,
    data_bytes: usize,
}

#[derive(Deserialize)]
struct Scale {
    instructions: String,
    levels: Vec<String>,
}

/// One quality concept, either a scale of levels or a choice whose options map
/// to `values`. An option missing from `values` doesn't count.
#[derive(Deserialize)]
struct Concept {
    /// The kinds of file it is asked about, or none for all.
    #[serde(default)]
    of: Vec<String>,
    weight: f64,
    instructions: String,
    #[serde(default)]
    levels: Vec<String>,
    #[serde(default)]
    options: BTreeMap<String, String>,
    #[serde(default)]
    values: BTreeMap<String, f64>,
}

#[derive(Deserialize)]
struct Pick {
    instructions: String,
    none: String,
}

#[derive(Deserialize)]
struct Gather {
    parts: f64,
    own: f64,
}

#[derive(Deserialize)]
struct More {
    threshold: f64,
    rounds: usize,
    instructions: String,
    options: BTreeMap<String, String>,
}

#[derive(Deserialize)]
struct Vocab {
    parts: Parts,
    kinds: BTreeMap<String, Kind>,
    left_out: LeftOut,
    importance: Scale,
    definition: BTreeMap<String, Concept>,
    file: BTreeMap<String, Concept>,
    folder: BTreeMap<String, Concept>,
    picks: BTreeMap<String, Pick>,
    gather: Gather,
    more: More,
}

fn vocab() -> &'static Vocab {
    static V: OnceLock<Vocab> = OnceLock::new();
    V.get_or_init(|| {
        toml::from_str(VOCAB)
            .unwrap_or_else(|e| panic!("engine/vocab/understanding.toml parses: {e}"))
    })
}

fn version(code: u32) -> String {
    vocab_version(VOCAB, code)
}

/// Names the words of a question (`Question::words`).
fn words_of(name: &str, words: &Value) -> String {
    format!("{name}@{}", version_of(&words.to_string(), 1))
}

impl Concept {
    fn words(&self, level: &str, name: &str) -> String {
        let words = json!([self.instructions, self.levels, self.options]);
        words_of(&format!("{level}.{name}"), &words)
    }
}

fn qualified(id: &str) -> &str {
    id.split_once('#').map_or(id, |(_, q)| q)
}

fn parent_dir(path: &str) -> &str {
    path.rsplit_once('/').map_or("", |(d, _)| d)
}

fn fill(text: &str, words: &[(&str, String)]) -> String {
    words
        .iter()
        .fold(text.to_string(), |t, (k, v)| t.replace(k, v))
}

fn about_def(d: &DefNode) -> [(&'static str, String); 3] {
    [
        ("{name}", qualified(&d.id).to_string()),
        ("{start}", d.span.start.to_string()),
        ("{end}", d.span.end.to_string()),
    ]
}

/// A level's or option's short name, which is its text before the colon. Each
/// request includes every concept's full levels once, in its `rubric`, and
/// each question offers only the short names, so a long file's questions
/// don't repeat the same descriptions for every definition.
fn short(text: &str) -> String {
    text.split_once(':')
        .map_or(text, |(name, _)| name)
        .trim()
        .to_string()
}

fn scale_json(instructions: &str, levels: &[String]) -> Value {
    let names: Vec<String> = levels.iter().map(|l| short(l)).collect();
    json!({ "type": "score", "instructions": instructions, "criteria": names })
}

fn concept_json(c: &Concept, instructions: &str) -> Value {
    if c.options.is_empty() {
        scale_json(instructions, &c.levels)
    } else {
        let names: BTreeMap<&String, String> =
            c.options.iter().map(|(k, v)| (k, short(v))).collect();
        json!({ "type": "choice", "instructions": instructions, "criteria": names })
    }
}

/// A file's name, and its extension or nothing.
fn name_of(file: &FileNode) -> (&str, &str) {
    let name = file.path.rsplit('/').next().unwrap_or(&file.path);
    (name, name.rsplit_once('.').map_or("", |(_, e)| e))
}

/// Whether a file is one that nobody wrote or keeps.
fn is_left_out(file: &FileNode) -> bool {
    let v = &vocab().left_out;
    let (name, extension) = name_of(file);
    v.names.iter().any(|n| n == name)
        || v.extensions.iter().any(|e| e == extension)
        || (kind_of(file) == "data"
            && usize::try_from(file.bytes).unwrap_or(usize::MAX) >= v.data_bytes)
}

/// The kind of a file: "document", "data" or "code".
fn kind_of(file: &FileNode) -> &'static str {
    let (name, extension) = name_of(file);
    let is = |kind: &Kind| {
        file.language.as_ref().map_or_else(
            || {
                kind.names.iter().any(|n| n == name)
                    || kind.extensions.iter().any(|e| e == extension)
            },
            |language| kind.languages.contains(language),
        )
    };
    let found = vocab().kinds.iter().find(|(_, kind)| is(kind));
    found.map_or("code", |(name, _)| name)
}

/// The concepts asked about a file itself.
fn file_concepts(file: &FileNode) -> Concepts<'static> {
    let kind = kind_of(file);
    let all = vocab().file.iter();
    all.filter(|(_, c)| c.of.is_empty() || c.of.iter().any(|k| k == kind))
        .collect()
}

/// Every concept's full levels or options, and importance's, by name. They
/// define the short names in a request's questions.
fn rubric(concepts: &[Concepts]) -> Value {
    let mut out = Map::new();
    out.insert("importance".into(), json!(vocab().importance.levels));
    for set in concepts {
        for (name, c) in set {
            let full = if c.options.is_empty() {
                json!(c.levels)
            } else {
                json!(c.options)
            };
            out.insert((*name).clone(), full);
        }
    }
    Value::Object(out)
}

/// Concepts by name, in the order of their names.
type Concepts<'a> = Vec<(&'a String, &'a Concept)>;

/// A definition that is code rather than data or markup.
fn is_code(d: &DefNode) -> bool {
    !vocab().parts.skip_roles.iter().any(|r| r == &d.role)
}

/// The project's own description, which is the opening of the largest prose
/// file at its root, up to `budget` tokens.
fn project_words(ctx: &Ctx, budget: usize) -> Option<String> {
    prose(ctx, "", budget)
}

/// The opening of a folder's largest prose file, up to `budget` tokens.
fn prose(ctx: &Ctx, dir: &str, budget: usize) -> Option<String> {
    let file = ctx
        .files_in
        .get(dir)
        .into_iter()
        .flatten()
        .filter(|f| f.language.as_deref() == Some("markdown") && !f.binary)
        .max_by_key(|f| f.bytes)?;
    let text = ctx.text(&file.path)?;
    let mut out = String::new();
    for line in text.lines() {
        if tokens(&out) + tokens(line) > budget {
            break;
        }
        out.push_str(line);
        out.push('\n');
    }
    (!out.trim().is_empty()).then_some(out)
}

/// Jev's answers above a folder or file: each enclosing folder's importance
/// and quality concepts, from the root down, as typed answers.
fn above(ctx: &Ctx, dir: &str) -> Vec<Value> {
    let mut chain: Vec<&str> = Vec::new();
    let mut d = dir;
    loop {
        chain.push(d);
        if d.is_empty() {
            break;
        }
        d = parent_dir(d);
    }
    chain
        .into_iter()
        .rev()
        .map(|p| {
            let id = format!("dir:{p}");
            let a = ctx.answers(&id);
            let score = |f: &str| a.and_then(|m| m.get(f)).and_then(|v| v["score"].as_f64());
            let mut found = Map::new();
            found.insert(
                "path".into(),
                json!(if p.is_empty() {
                    "(the repository's root)"
                } else {
                    p
                }),
            );
            found.insert("importance".into(), json!(score("axes.importance")));
            for name in vocab().folder.keys() {
                found.insert(name.clone(), json!(score(&format!("axes.{name}"))));
            }
            Value::Object(found)
        })
        .collect()
}

fn importance_question(id: &str, about: &str, what: &str, line: Option<u32>) -> Question {
    let v = vocab();
    Question {
        id: id.to_string(),
        about: about.to_string(),
        field: "axes.importance".into(),
        json: scale_json(
            &fill(&v.importance.instructions, &[("{what}", what.to_string())]),
            &v.importance.levels,
        ),
        words: words_of(
            "importance",
            &json!([v.importance.instructions, v.importance.levels]),
        ),
        line,
    }
}

fn pick_questions(
    out: &mut Vec<Question>,
    prefix: &str,
    about: &str,
    what: &str,
    options: &BTreeMap<String, String>,
) {
    for (name, pick) in &vocab().picks {
        let mut criteria = options.clone();
        criteria.insert("none".into(), pick.none.clone());
        out.push(Question {
            id: format!("pick-{name}:{prefix}"),
            about: about.to_string(),
            field: format!("picks.{name}"),
            json: json!({
                "type": "choice",
                "instructions": fill(&pick.instructions, &[("{what}", what.to_string())]),
                "criteria": criteria,
            }),
            words: words_of(name, &json!([pick.instructions, pick.none])),
            line: None,
        });
    }
}

/// The readings that actually have non-empty, non-redundant content for `unit`.
/// Folders already receive their own docs in `FolderAxes::part` and have no
/// per-definition callees or file-level tests, so offering empty readings would
/// trigger pointless re-runs for zero new information.
fn available_readings(ctx: &Ctx, unit: Unit) -> BTreeSet<&'static str> {
    let mut avail = BTreeSet::new();
    match unit {
        Unit::File(f) => {
            let defs = ctx
                .defs_of
                .get(f.id.as_str())
                .map_or(&[][..], Vec::as_slice);
            if defs.iter().any(|d| {
                ctx.uses_of
                    .get(d.id.as_str())
                    .is_some_and(|u| !u.is_empty())
            }) {
                avail.insert("usages");
            }
            if defs.iter().any(|d| {
                ctx.calls_out
                    .get(d.id.as_str())
                    .into_iter()
                    .flatten()
                    .any(|c| ctx.defs.contains_key(c))
            }) {
                avail.insert("related");
            }
            if ctx
                .importers
                .get(f.id.as_str())
                .into_iter()
                .flatten()
                .filter_map(|t| ctx.files.get(t))
                .any(|t| t.conventions.iter().any(|c| c.contains("test")))
            {
                avail.insert("tests");
            }
            let dir = parent_dir(&f.path);
            if !dir.is_empty() && prose(ctx, dir, 128).is_some() {
                avail.insert("docs");
            }
        }
        Unit::Dir(d) => {
            let has_external_importers = ctx
                .files_in
                .get(d.path.as_str())
                .into_iter()
                .flatten()
                .any(|f| {
                    ctx.importers
                        .get(f.id.as_str())
                        .into_iter()
                        .flatten()
                        .any(|from| parent_dir(from.trim_start_matches("file:")) != d.path)
                });
            if has_external_importers {
                avail.insert("usages");
            }
        }
    }
    avail
}

fn unit_id(unit: Unit<'_>) -> &str {
    match unit {
        Unit::File(f) => f.id.as_str(),
        Unit::Dir(d) => d.id.as_str(),
    }
}

/// The readings Jev asked for in earlier rounds about a node, and which
/// round's "more" question to send now, if any. A round whose answer was
/// "nothing" goes out again as it was, so the request stays the same and
/// nothing is sent twice. A round that chose readings adds them, and the next
/// round goes out only while rounds remain.
fn more_state(ctx: &Ctx, unit: Unit) -> (Vec<String>, Option<usize>) {
    let m = &vocab().more;
    let avail = available_readings(ctx, unit);
    if avail.is_empty() {
        return (Vec::new(), None);
    }
    let held = ctx.answers(unit_id(unit));
    let chosen = |r: usize| -> Option<Vec<String>> {
        let a = held?.get(&format!("more.{r}"))?;
        Some(
            a["p"]
                .as_object()
                .into_iter()
                .flatten()
                .filter(|(k, p)| {
                    k.as_str() != "nothing"
                        && avail.contains(k.as_str())
                        && p.as_f64().unwrap_or(0.0) >= m.threshold
                })
                .map(|(k, _)| k.clone())
                .collect(),
        )
    };
    let mut readings: Vec<String> = Vec::new();
    let mut round = 1;
    while let Some(r) = chosen(round) {
        if r.is_empty() {
            return (readings, Some(round));
        }
        readings.extend(r);
        round += 1;
    }
    readings.sort();
    readings.dedup();
    (readings, (round <= m.rounds).then_some(round))
}

fn more_question(out: &mut Vec<Question>, ctx: &Ctx, unit: Unit) {
    let m = &vocab().more;
    let avail = available_readings(ctx, unit);
    if avail.is_empty() {
        return;
    }
    if let (_, Some(round)) = more_state(ctx, unit) {
        let criteria: BTreeMap<String, String> = m
            .options
            .iter()
            .filter(|(k, _)| k.as_str() == "nothing" || avail.contains(k.as_str()))
            .map(|(k, v)| (k.clone(), v.clone()))
            .collect();
        out.push(Question {
            id: format!("more:{round}"),
            about: unit_id(unit).to_string(),
            field: format!("more.{round}"),
            json: json!({ "type": "choice", "instructions": m.instructions, "criteria": criteria }),
            words: words_of("more", &json!([m.instructions, criteria])),
            line: None,
        });
    }
}

/// The lines around `line` in a file, numbered, `around` on each side.
fn lines_around(ctx: &Ctx, path: &str, line: u32, around: u32) -> Option<String> {
    let text = ctx.text(path)?;
    let (from, to) = (line.saturating_sub(around).max(1), line + around);
    Some(
        text.lines()
            .enumerate()
            .map(|(i, l)| (u32::try_from(i).unwrap_or(u32::MAX).saturating_add(1), l))
            .filter(|(n, _)| (from..=to).contains(n))
            .map(|(n, l)| format!("{n}: {l}"))
            .collect::<Vec<_>>()
            .join("\n"),
    )
}

/// Adds the readings Jev asked for, each within `budget` tokens.
fn add_readings(out: &mut Map<String, Value>, ctx: &Ctx, unit: Unit, budget: usize) {
    let (id, dir) = match unit {
        Unit::File(f) => (f.id.as_str(), parent_dir(&f.path)),
        Unit::Dir(d) => (d.id.as_str(), d.path.as_str()),
    };
    let (readings, _) = more_state(ctx, unit);
    if readings.is_empty() {
        return;
    }
    let defs: Vec<&DefNode> = match unit {
        Unit::File(f) => ctx.defs_of.get(f.id.as_str()).cloned().unwrap_or_default(),
        Unit::Dir(_) => Vec::new(),
    };
    let fits = |items: Vec<Value>| -> Value {
        let mut used = 0;
        Value::Array(
            items
                .into_iter()
                .take_while(|v| {
                    used += tokens(&v.to_string());
                    used <= budget
                })
                .collect(),
        )
    };
    let mut got = Map::new();
    for r in &readings {
        let value = match r.as_str() {
            "usages" => {
                let mut items = Vec::new();
                for d in &defs {
                    for (from, line) in ctx.uses_of.get(d.id.as_str()).into_iter().flatten() {
                        let path = from.split_once(':').map_or(*from, |(_, p)| p);
                        let path = path.split_once('#').map_or(path, |(f, _)| f);
                        if let Some(text) = lines_around(ctx, path, *line, 2) {
                            items.push(
                                json!({ "uses": qualified(&d.id), "in": path, "lines": text }),
                            );
                        }
                    }
                }
                if let Unit::Dir(d) = unit {
                    for f in ctx.files_in.get(d.path.as_str()).into_iter().flatten() {
                        for from in ctx.importers.get(f.id.as_str()).into_iter().flatten() {
                            if parent_dir(from.trim_start_matches("file:")) != d.path {
                                items.push(json!({ "imports": f.path, "from": from.trim_start_matches("file:") }));
                            }
                        }
                    }
                }
                fits(items)
            }
            "related" => {
                let mut items = Vec::new();
                for d in &defs {
                    for callee in ctx.calls_out.get(d.id.as_str()).into_iter().flatten() {
                        let Some(c) = ctx.defs.get(callee) else {
                            continue;
                        };
                        let path = c.file.trim_start_matches("file:");
                        let Some(text) = ctx.text(path) else {
                            continue;
                        };
                        let body: Vec<&str> = text
                            .lines()
                            .skip(c.span.start as usize - 1)
                            .take((c.span.end - c.span.start + 1) as usize)
                            .collect();
                        items.push(json!({ "called by": qualified(&d.id), "definition": qualified(&c.id), "in": path, "source": body.join("\n") }));
                    }
                }
                fits(items)
            }
            "tests" => {
                let tests: Vec<Value> = ctx
                    .importers
                    .get(id)
                    .into_iter()
                    .flatten()
                    .filter_map(|t| ctx.files.get(t))
                    .filter(|t| t.conventions.iter().any(|c| c.contains("test")))
                    .filter_map(|t| {
                        let text = ctx.text(&t.path)?;
                        Some(json!({ "test": t.path, "source": &*text }))
                    })
                    .collect();
                fits(tests)
            }
            "docs" => prose(ctx, dir, budget).map_or(Value::Null, Value::String),
            _ => continue,
        };
        got.insert(r.clone(), value);
    }
    out.insert("readings".into(), Value::Object(got));
}

/// So many files that a document names and that aren't there are told at most.
const MOST_MISSING: usize = 40;

/// What a document mentions of the repository, the nearest first and within
/// `budget` tokens: files with their source, or their definitions where that is
/// too long, and definitions by their names. Then some of the files it names
/// that aren't there.
fn mentions(ctx: &Ctx, document: &FileNode, budget: usize) -> (Vec<Value>, Vec<String>) {
    let Some(text) = ctx.text(&document.path) else {
        return (Vec::new(), Vec::new());
    };
    let words: BTreeSet<&str> = text
        .split(|c: char| !(c.is_alphanumeric() || "_./-".contains(c)))
        .map(|word| word.trim_start_matches("./").trim_matches(['.', '/', '-']))
        .filter(|word| word.len() > 2)
        .collect();
    let folder = parent_dir(&document.path);
    let near = |path: &str| {
        let shared = folder.split('/').zip(path.split('/'));
        shared.take_while(|(a, b)| a == b).count()
    };
    let mut files: Vec<&FileNode> = ctx.files.values().copied().collect();
    files.sort_by(|a, b| (near(&b.path), &a.path).cmp(&(near(&a.path), &b.path)));
    // A word such as "page" is a name only where it is written like one.
    let is_quoted = |word: &str| text.contains(&format!("`{word}`"));
    let is_name = |word: &str| {
        is_quoted(word)
            || word.contains('_')
            || word.chars().skip(1).any(char::is_uppercase)
            || text.contains(&format!("{word}("))
    };
    let extension = |path: &str| path.rsplit_once('.').map(|(_, e)| e.to_string());
    let known: HashSet<String> = files.iter().filter_map(|f| extension(&f.path)).collect();
    let mut found: Vec<&FileNode> = Vec::new();
    let mut missing = Vec::new();
    for word in &words {
        let is_it = |f: &&FileNode| {
            f.path
                .strip_suffix(word)
                .is_some_and(|rest| rest.is_empty() || rest.ends_with('/'))
        };
        // Beside the document a file may go by its name alone, as in `escape` for escape.ts.
        let is_beside = |f: &&FileNode| {
            let name = f.path.rsplit('/').next().unwrap_or(&f.path);
            parent_dir(&f.path) == folder && name.split('.').next() == Some(word) && is_quoted(word)
        };
        let mut all = files.iter().copied();
        match all.clone().find(is_it).or_else(|| all.find(is_beside)) {
            Some(f) if f.id != document.id && !found.iter().any(|g| g.id == f.id) => found.push(f),
            None if missing.len() < MOST_MISSING
                && extension(word).is_some_and(|e| known.contains(&e)) =>
            {
                missing.push((*word).to_string());
            }
            _ => {}
        }
    }
    found.sort_by_key(|f| files.iter().position(|g| g.id == f.id));
    let mut out = Vec::new();
    let mut used = 0;
    let mut add = |entry: Value| {
        let size = tokens(&entry.to_string());
        let fits = used + size <= budget;
        if fits {
            used += size;
            out.push(entry);
        }
        fits
    };
    for f in &found {
        let source = ctx.text(&f.path).filter(|_| !f.binary);
        if source.is_none_or(|s| !add(json!({ "file": f.path, "source": &*s }))) {
            let outline = ctx.outline(&f.id);
            let signatures: Vec<&Value> = outline.iter().map(|d| &d["signature"]).collect();
            add(json!({ "file": f.path, "definitions": signatures }));
        }
    }
    let mut defs: Vec<&DefNode> = ctx.defs.values().copied().collect();
    defs.retain(|d| is_code(d) && words.contains(d.name.as_str()) && is_name(&d.name));
    defs.sort_by(|a, b| (near(&b.id), &a.id).cmp(&(near(&a.id), &b.id)));
    for d in defs {
        let path = d.file.trim_start_matches("file:");
        if !found.iter().any(|f| f.path == path) {
            add(json!({ "definition": d.signature, "in": path }));
        }
    }
    (out, missing)
}

fn dir_of(unit: Unit<'_>) -> Option<&DirNode> {
    match unit {
        Unit::Dir(d) => Some(d),
        Unit::File(_) => None,
    }
}

fn file_of(unit: Unit<'_>) -> Option<&FileNode> {
    match unit {
        Unit::File(f) => Some(f),
        Unit::Dir(_) => None,
    }
}

/// A folder's request: how much each of its parts matters, and its own
/// quality concepts.
pub struct FolderAxes;

impl Call for FolderAxes {
    fn id(&self) -> &'static str {
        "folder-axes"
    }
    fn version(&self) -> String {
        version(1)
    }
    fn pass(&self) -> &'static str {
        "folders"
    }
    fn applies(&self, _: &Ctx, unit: Unit) -> bool {
        dir_of(unit).is_some()
    }
    fn part(&self, ctx: &Ctx, unit: Unit, budget: usize) -> Option<Value> {
        let dir = dir_of(unit)?;
        let mut parts: Vec<Value> = Vec::new();
        let mut used = 0;
        for f in ctx.files_in.get(dir.path.as_str()).into_iter().flatten() {
            let signatures: Vec<Value> = ctx
                .outline(&f.id)
                .into_iter()
                .map(|d| d["signature"].clone())
                .collect();
            let entry =
                json!({ "part": f.id, "lines": f.measures.lines, "definitions": signatures });
            used += tokens(&entry.to_string());
            if used > budget / 2 {
                parts.push(json!({ "part": f.id, "lines": f.measures.lines }));
                continue;
            }
            parts.push(entry);
        }
        for s in ctx.dirs_in.get(dir.path.as_str()).into_iter().flatten() {
            let names: Vec<&str> = ctx
                .files_in
                .get(s.path.as_str())
                .into_iter()
                .flatten()
                .map(|f| f.path.rsplit('/').next().unwrap_or(&f.path))
                .collect();
            // For a subfolder of thousands of files, the request names as many as fit in an eighth of the budget
            // and counts the rest.
            let mut files: Vec<&str> = Vec::new();
            let mut size = 0;
            for name in &names {
                size += tokens(name) + 3;
                if size > budget / 8 {
                    break;
                }
                files.push(name);
            }
            let mut entry = json!({ "part": s.id, "lines": s.measures.lines, "files": files });
            if files.len() < names.len() {
                entry["more"] = json!(names.len() - files.len());
            }
            parts.push(entry);
        }
        let mut out = Map::new();
        if let Some(words) = project_words(ctx, budget / 6) {
            out.insert("project".into(), json!(words));
        }
        // The folders that contain this one, never itself. The root has none. A request that included its own
        // answers would change once they were held and go out again, and so would every request below it.
        let holders = if dir.path.is_empty() {
            Vec::new()
        } else {
            above(ctx, parent_dir(&dir.path))
        };
        out.insert("above".into(), json!(holders));
        if !dir.path.is_empty()
            && let Some(docs) = prose(ctx, &dir.path, budget / 6)
        {
            out.insert("docs".into(), json!(docs));
        }
        out.insert("parts".into(), json!(parts));
        out.insert("rubric".into(), rubric(&[vocab().folder.iter().collect()]));
        add_readings(&mut out, ctx, Unit::Dir(dir), budget / 4);
        Some(Value::Object(out))
    }
    fn questions(&self, ctx: &Ctx, unit: Unit) -> Vec<Question> {
        let Some(dir) = dir_of(unit) else {
            return Vec::new();
        };
        let mut out = Vec::new();
        let what_dir = if dir.path.is_empty() {
            "the repository's root".to_string()
        } else {
            format!("the folder {}", dir.path)
        };
        for f in ctx.files_in.get(dir.path.as_str()).into_iter().flatten() {
            out.push(importance_question(
                &format!("importance:{}", f.path),
                &f.id,
                &format!("the file {}, in {what_dir}", f.path),
                None,
            ));
        }
        for s in ctx.dirs_in.get(dir.path.as_str()).into_iter().flatten() {
            out.push(importance_question(
                &format!("importance:{}/", s.path),
                &s.id,
                &format!("the folder {}, in {what_dir}", s.path),
                None,
            ));
        }
        for (name, c) in &vocab().folder {
            out.push(Question {
                id: format!("own:{name}"),
                about: dir.id.clone(),
                field: format!("axes.{name}"),
                json: concept_json(c, &c.instructions),
                words: c.words("folder", name),
                line: None,
            });
        }
        more_question(&mut out, ctx, Unit::Dir(dir));
        out
    }
}

/// A file's request: each definition's importance and quality concepts, the
/// notable blocks of each definition that has two or more, and the file's own
/// quality concepts.
pub struct FileAxes;

impl Call for FileAxes {
    fn id(&self) -> &'static str {
        "file-axes"
    }
    fn version(&self) -> String {
        version(1)
    }
    fn pass(&self) -> &'static str {
        "files"
    }
    fn applies(&self, _: &Ctx, unit: Unit) -> bool {
        file_of(unit).is_some_and(|f| !f.binary && !is_left_out(f))
    }
    fn part(&self, ctx: &Ctx, unit: Unit, budget: usize) -> Option<Value> {
        let file = file_of(unit)?;
        let mut neighbours: Vec<Value> = Vec::new();
        let mut used = 0;
        let near = ctx
            .imports
            .get(file.id.as_str())
            .into_iter()
            .flatten()
            .chain(ctx.importers.get(file.id.as_str()).into_iter().flatten());
        for other in near {
            let entry = json!({ "path": other.trim_start_matches("file:"), "definitions": ctx.outline(other).iter().map(|d| d["signature"].clone()).collect::<Vec<_>>() });
            used += tokens(&entry.to_string());
            if used > budget / 2 {
                break;
            }
            neighbours.push(entry);
        }
        let own = ctx
            .answers(&file.id)
            .and_then(|m| m.get("axes.importance"))
            .and_then(|v| v["score"].as_f64());
        let mut out = Map::new();
        if let Some(words) = project_words(ctx, budget / 6) {
            out.insert("project".into(), json!(words));
        }
        out.insert("above".into(), json!(above(ctx, parent_dir(&file.path))));
        out.insert("importance".into(), json!(own));
        out.insert("neighbours".into(), json!(neighbours));
        let kind = kind_of(file);
        let mut concepts = vec![file_concepts(file)];
        if kind == "code" {
            concepts.push(vocab().definition.iter().collect());
        }
        out.insert("rubric".into(), rubric(&concepts));
        if kind == "document" {
            let (mentioned, missing) = mentions(ctx, file, budget);
            out.insert("mentions".into(), json!(mentioned));
            out.insert("mentionsNotInTheRepository".into(), json!(missing));
        }
        add_readings(&mut out, ctx, Unit::File(file), budget / 4);
        Some(Value::Object(out))
    }
    fn questions(&self, ctx: &Ctx, unit: Unit) -> Vec<Question> {
        let Some(file) = file_of(unit) else {
            return Vec::new();
        };
        let v = vocab();
        let defs: Vec<&DefNode> = ctx
            .defs_of
            .get(file.id.as_str())
            .into_iter()
            .flatten()
            .copied()
            .filter(|d| is_code(d))
            .collect();
        let mut out = Vec::new();
        for d in &defs {
            let words = about_def(d);
            let name = qualified(&d.id);
            out.push(importance_question(
                &format!("importance:{name}"),
                &d.id,
                &format!("`{name}`, on lines {} to {}", d.span.start, d.span.end),
                None,
            ));
            for (concept, c) in &v.definition {
                out.push(Question {
                    id: format!("{concept}:{name}"),
                    about: d.id.clone(),
                    field: format!("axes.{concept}"),
                    json: concept_json(c, &fill(&c.instructions, &words)),
                    words: c.words("definition", concept),
                    line: None,
                });
            }
            // A definition with one block has nothing to choose among.
            let blocks: BTreeMap<String, String> = ctx
                .blocks_of
                .get(file.id.as_str())
                .into_iter()
                .flatten()
                .filter(|(_, _, _, _, holder)| *holder == name)
                .map(|(id, shape, s, e, _)| {
                    (id.to_string(), format!("The {shape} on lines {s} to {e}."))
                })
                .collect();
            if blocks.len() >= 2 {
                pick_questions(
                    &mut out,
                    name,
                    &d.id,
                    &format!("`{name}`, on lines {} to {}", d.span.start, d.span.end),
                    &blocks,
                );
            }
        }
        for (name, c) in file_concepts(file) {
            out.push(Question {
                id: format!("own:{name}"),
                about: file.id.clone(),
                field: format!("axes.{name}"),
                json: concept_json(c, &c.instructions),
                words: c.words("file", name),
                line: None,
            });
        }
        more_question(&mut out, ctx, Unit::File(file));
        out
    }
}

/// Share of the two lowest concept scores blended into a node's own quality so
/// severe flaws cannot hide behind several ordinary axes, while a single noisy
/// axis does not penalize otherwise clean code on its own.
const WORST_DRAG: f64 = 0.20;

/// A concept's answer as a value from 0 to 1, or nothing when it doesn't count.
/// When a choice answer names a scored option and carries probabilities (`p`),
/// it uses the probability-weighted expectation over the scored options so a
/// near-tie between adjacent options does not cliff-drop to 0.
fn concept_value(c: &Concept, answer: &Value) -> Option<f64> {
    if let Some(choice) = answer["choice"].as_str() {
        let &fallback = c.values.get(choice)?;
        if let Some(probs) = answer["p"].as_object() {
            let (mut num, mut den) = (0.0, 0.0);
            for (option, value) in &c.values {
                if let Some(p) = probs.get(option).and_then(Value::as_f64)
                    && p > 0.0
                {
                    num += p * value;
                    den += p;
                }
            }
            if den > 1e-6 {
                return Some((num / den).clamp(0.0, 1.0));
            }
        }
        return Some(fallback);
    }
    let score = answer["score"].as_f64()?;
    let max_level = f64::from(u32::try_from(c.levels.len().max(2) - 1).unwrap_or(u32::MAX));
    Some((score / max_level).clamp(0.0, 1.0))
}

/// Combines the concepts answered about a node from its `judged.axes`, blending
/// the weighted mean with the average of the two lowest answered concepts.
fn own_quality(concepts: &Concepts, axes: &Value) -> Option<f64> {
    let (mut sum, mut weight) = (0.0, 0.0);
    let mut values = Vec::new();
    for (name, c) in concepts {
        if let Some(v) = concept_value(c, &axes[name.as_str()]) {
            sum += v * c.weight;
            weight += c.weight;
            values.push(v);
        }
    }
    if weight <= 0.0 {
        return None;
    }
    let mean = sum / weight;
    if values.len() < 2 {
        return Some(mean);
    }
    values.sort_by(f64::total_cmp);
    let worst_two = f64::midpoint(values[0], values[1]);
    Some(((1.0 - WORST_DRAG) * mean + WORST_DRAG * worst_two).clamp(0.0, 1.0))
}

fn blend(parts: Option<f64>, own: Option<f64>) -> Option<f64> {
    let g = &vocab().gather;
    match (parts, own) {
        (Some(p), Some(o)) => Some((p * g.parts + o * g.own) / (g.parts + g.own)),
        (p, o) => p.or(o),
    }
}

struct NodeScores {
    own: HashMap<String, Option<f64>>,
    each: HashMap<String, Map<String, Value>>,
    importance: HashMap<String, f64>,
    parent: HashMap<String, String>,
    depth: HashMap<String, usize>,
    lines: HashMap<String, u32>,
}

impl NodeScores {
    fn collect(graph: &CodeGraph, v: &Vocab) -> Self {
        let importance_top =
            f64::from(u32::try_from(v.importance.levels.len().max(2) - 1).unwrap_or(u32::MAX));
        let mut own: HashMap<String, Option<f64>> = HashMap::new();
        let mut each: HashMap<String, Map<String, Value>> = HashMap::new();
        let mut importance: HashMap<String, f64> = HashMap::new();
        let mut parent: HashMap<String, String> = HashMap::new();
        let mut depth: HashMap<String, usize> = HashMap::new();
        let mut lines: HashMap<String, u32> = HashMap::new();
        for n in &graph.nodes {
            let Some(entry) = node_entry(n, v) else {
                continue;
            };
            let axes = entry.judged.as_ref().map_or(&Value::Null, |j| &j["axes"]);
            if let Some(s) = axes["importance"]["score"].as_f64() {
                importance.insert(entry.id.to_string(), (s / importance_top).clamp(0.0, 1.0));
            }
            own.insert(entry.id.to_string(), own_quality(&entry.concepts, axes));
            let answered: Map<String, Value> = entry
                .concepts
                .iter()
                .filter(|(name, _)| !axes[name.as_str()].is_null())
                .map(|(name, c)| {
                    (
                        (*name).clone(),
                        json!(concept_value(c, &axes[name.as_str()])),
                    )
                })
                .collect();
            if !answered.is_empty() {
                each.insert(entry.id.to_string(), answered);
            }
            if !entry.parent.is_empty() {
                parent.insert(entry.id.to_string(), entry.parent);
            }
            lines.insert(entry.id.to_string(), entry.size.max(1));
            depth.insert(entry.id.to_string(), node_depth(entry.id));
        }
        importance.insert("dir:".into(), 1.0);
        Self {
            own,
            each,
            importance,
            parent,
            depth,
            lines,
        }
    }

    fn propagate_quality(&self) -> HashMap<String, (f64, u32)> {
        let mut order: Vec<&String> = self.own.keys().collect();
        order.sort_by(|a, b| self.depth[*b].cmp(&self.depth[*a]).then_with(|| a.cmp(b)));
        let mut quality: HashMap<String, (f64, u32)> = HashMap::new();
        let mut gathered: HashMap<String, (f64, f64)> = HashMap::new();
        for id in order {
            let parts = gathered.get(id).map(|(sum, w)| sum / w);
            let q = if id.starts_with("def:") {
                self.own[id]
            } else {
                blend(parts, self.own[id])
            };
            if let Some(q) = q {
                quality.insert(id.clone(), (q, self.lines[id]));
                if let Some(up) = self.parent.get(id) {
                    let e = gathered.entry(up.clone()).or_insert((0.0, 0.0));
                    e.0 += q * f64::from(self.lines[id]);
                    e.1 += f64::from(self.lines[id]);
                }
            }
        }
        quality
    }
}

struct NodeEntry<'a> {
    id: &'a str,
    judged: &'a Option<Value>,
    concepts: Concepts<'a>,
    parent: String,
    size: u32,
}

fn node_entry<'a>(n: &'a Node, v: &'a Vocab) -> Option<NodeEntry<'a>> {
    match n {
        Node::Def(d) if is_code(d) => Some(NodeEntry {
            id: &d.id,
            judged: &d.judged,
            concepts: v.definition.iter().collect(),
            parent: if d.parent.is_none() {
                d.file.clone()
            } else {
                String::new()
            },
            size: d.span.end.saturating_sub(d.span.start) + 1,
        }),
        Node::File(f) => Some(NodeEntry {
            id: &f.id,
            judged: &f.judged,
            concepts: file_concepts(f),
            parent: format!("dir:{}", parent_dir(&f.path)),
            size: f.measures.lines,
        }),
        Node::Dir(d) => Some(NodeEntry {
            id: &d.id,
            judged: &d.judged,
            concepts: v.folder.iter().collect(),
            parent: if d.path.is_empty() {
                String::new()
            } else {
                format!("dir:{}", parent_dir(&d.path))
            },
            size: d.measures.lines,
        }),
        _ => None,
    }
}

fn node_depth(id: &str) -> usize {
    if id.starts_with("def:") {
        return usize::MAX;
    }
    let path = id.split_once(':').map_or("", |(_, p)| p);
    if path.is_empty() {
        0
    } else {
        path.matches('/').count() + 1
    }
}

/// Fills each node's `judged.value` with its importance and quality from 0
/// to 1. Importance is Jev's score for it in its container's request, and 1
/// for the root. Quality combines upward: each container blends its parts'
/// quality, weighted by their lines, with its own.
pub fn values(graph: &mut CodeGraph) {
    let mut scores = NodeScores::collect(graph, vocab());
    let quality = scores.propagate_quality();
    for n in &mut graph.nodes {
        let (id, judged) = match n {
            Node::Def(d) => (&d.id, &mut d.judged),
            Node::File(f) => (&f.id, &mut f.judged),
            Node::Dir(d) => (&d.id, &mut d.judged),
            Node::Block(_) => continue,
        };
        let (i, q) = (scores.importance.get(id), quality.get(id).map(|(q, _)| *q));
        let concepts = scores.each.remove(id.as_str()).unwrap_or_default();
        if i.is_none() && q.is_none() && concepts.is_empty() {
            continue;
        }
        let j = judged.get_or_insert_with(|| json!({}));
        j["value"] = json!({ "importance": i, "quality": q, "concepts": concepts });
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn set(graph: &mut CodeGraph, id: &str, judged: &Value) {
        for n in &mut graph.nodes {
            match n {
                Node::Def(d) if d.id == id => d.judged = Some(judged.clone()),
                Node::File(f) if f.id == id => f.judged = Some(judged.clone()),
                Node::Dir(d) if d.id == id => d.judged = Some(judged.clone()),
                _ => {}
            }
        }
    }

    fn value(graph: &CodeGraph, id: &str) -> Value {
        graph
            .nodes
            .iter()
            .find_map(|n| match n {
                Node::Def(d) if d.id == id => d.judged.clone(),
                Node::File(f) if f.id == id => f.judged.clone(),
                Node::Dir(d) if d.id == id => d.judged.clone(),
                _ => None,
            })
            .map_or(Value::Null, |j| j["value"].clone())
    }

    /// A small repository, and its graph.
    fn repository(name: &str, files: &[(&str, &str)]) -> (std::path::PathBuf, CodeGraph) {
        let root = std::env::temp_dir().join(format!("gaia-axes-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        for (path, text) in files {
            let at = root.join(path);
            std::fs::create_dir_all(at.parent().unwrap()).unwrap();
            std::fs::write(at, text).unwrap();
        }
        let graph = crate::graph::build(&root).unwrap();
        (root, graph)
    }

    #[test]
    fn only_code_is_asked_how_testable_it_is_and_only_a_document_whether_it_is_right() {
        let recorded = format!("[{}0]\n", "1, ".repeat(70_000));
        let long = "export const x = 1;\n".repeat(11_000);
        let (root, graph) = repository(
            "kinds",
            &[
                ("pnpm-lock.yaml", "lockfileVersion: 9\n"),
                ("uv.lock", "version = 1\n"),
                ("recorded.json", &recorded),
                ("lib/long.ts", &long),
                (
                    "README.md",
                    "# Shop\n\nCall `sellAll()` in lib/till.ts. Settings are in old.json.\n",
                ),
                ("LICENSE", "Do what you like.\n"),
                ("package.json", "{ \"name\": \"shop\" }\n"),
                ("lib/till.ts", "export function open() {}\n"),
                ("lib/sell.ts", "export function sellAll() {}\n"),
            ],
        );
        let ctx = Ctx::new(&graph, &root, &Value::Null);
        let asked = |path: &str| -> Vec<String> {
            let file = Unit::File(ctx.files[format!("file:{path}").as_str()]);
            let own = FileAxes.questions(&ctx, file).into_iter();
            own.filter_map(|q| q.id.strip_prefix("own:").map(str::to_string))
                .collect()
        };
        let any = ["cohesion", "consistency", "readability", "simplicity"];
        assert_eq!(asked("LICENSE"), any);
        assert_eq!(asked("package.json"), any);
        assert_eq!(asked("README.md"), [&["accuracy"], &any[..]].concat());
        let code = [
            "cohesion",
            "consistency",
            "coupling",
            "readability",
            "simplicity",
            "testability",
        ];
        assert_eq!(asked("lib/till.ts"), code);

        // What no person wrote or keeps is left out, however long code may be.
        let applies = |path: &str| {
            FileAxes.applies(&ctx, Unit::File(ctx.files[format!("file:{path}").as_str()]))
        };
        assert!(!applies("pnpm-lock.yaml"));
        assert!(!applies("uv.lock"));
        assert!(!applies("recorded.json"));
        assert!(applies("package.json"));
        assert!(applies("lib/long.ts"));

        // It is told of the code the document mentions, and of what isn't there.
        let readme = Unit::File(ctx.files["file:README.md"]);
        let part = FileAxes.part(&ctx, readme, 4000).unwrap();
        assert_eq!(part["mentions"][0]["file"], "lib/till.ts");
        assert_eq!(part["mentions"][1]["in"], "lib/sell.ts");
        assert_eq!(part["mentionsNotInTheRepository"], json!(["old.json"]));
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn an_answer_to_a_question_that_is_no_longer_asked_of_a_file_counts_for_nothing() {
        let (root, mut graph) = repository("former", &[("LICENSE", "Do what you like.\n")]);
        let axes =
            json!({ "axes": { "readability": { "score": 3.0 }, "testability": { "score": 0.0 } } });
        set(&mut graph, "file:LICENSE", &axes);
        values(&mut graph);
        let told = value(&graph, "file:LICENSE");
        assert_eq!(told["quality"], json!(1.0));
        assert_eq!(told["concepts"], json!({ "readability": 1.0 }));
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn severe_weak_axes_drag_down_quality_while_clean_and_choice_probabilities_stay_smooth() {
        let (root, mut graph) = repository(
            "drag",
            &[(
                "src/a.ts",
                "export function f(x: number): number { return x + 1; }\n",
            )],
        );
        // Two weak axes (0.0 and 0.25) amid four strong axes (1.0) should pull quality clearly below the plain mean (0.708).
        set(
            &mut graph,
            "file:src/a.ts",
            &json!({
                "axes": {
                    "cohesion": { "score": 3.0 },
                    "consistency": { "score": 3.0 },
                    "simplicity": { "score": 3.0 },
                    "testability": { "score": 3.0 },
                    "coupling": { "score": 0.75 },
                    "readability": { "score": 0.0 }
                }
            }),
        );
        // A choice answer with probabilities uses the expectation over scored options, ignoring unscored options like "nothing can fail".
        set(
            &mut graph,
            "def:src/a.ts#f",
            &json!({
                "axes": {
                    "robustness": {
                        "choice": "fragile",
                        "p": { "fragile": 0.4, "brittle": 0.4, "nothing can fail": 0.2 }
                    }
                }
            }),
        );
        values(&mut graph);
        let def_q = value(&graph, "def:src/a.ts#f")["quality"].as_f64().unwrap();
        // (0.4 * 0.0 + 0.4 * 0.35) / 0.8 = 0.175
        assert!((def_q - 0.175).abs() < 1e-9, "expected 0.175, got {def_q}");

        // File own quality: mean = 4.25/6, worst_two = 0.125 => 0.8 * (4.25/6) + 0.2 * 0.125 = 0.591666...
        // Combined with def (75% parts, 25% own): 0.75 * 0.175 + 0.25 * 0.591666... = 0.279166...
        let file_q = value(&graph, "file:src/a.ts")["quality"].as_f64().unwrap();
        let expected_own = 0.8 * (4.25 / 6.0) + 0.2 * 0.125;
        let expected_file = 0.75 * 0.175 + 0.25 * expected_own;
        assert!(
            (file_q - expected_file).abs() < 1e-9,
            "expected {expected_file}, got {file_q}"
        );
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn the_same_answers_always_give_the_same_values_to_the_last_bit() {
        let root = std::env::temp_dir().join(format!("gaia-axes-bits-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(root.join("src")).unwrap();
        // Many files side by side, of different lengths and qualities, so a sum added in another order would differ.
        for i in 0..40 {
            let body = "  x += 1;\n".repeat(i % 7);
            std::fs::write(
                root.join(format!("src/f{i}.ts")),
                format!("export function f{i}(x: number): number {{\n{body}  return x;\n}}\n"),
            )
            .unwrap();
        }
        let gathered = || {
            let mut graph = crate::graph::build(&root).unwrap();
            for i in 0..40 {
                let score = f64::from(i % 4) * 0.7 + 0.1;
                set(
                    &mut graph,
                    &format!("file:src/f{i}.ts"),
                    &json!({ "axes": { "readability": { "score": score }, "importance": { "score": 2.0 } } }),
                );
            }
            values(&mut graph);
            value(&graph, "dir:")["quality"].clone()
        };
        let first = gathered();
        for _ in 0..8 {
            assert_eq!(gathered(), first);
        }
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn more_question_only_offers_non_empty_available_readings() {
        let (root, graph) = repository(
            "more-avail",
            &[
                (
                    "src/isolated.ts",
                    "export function solo(x: number) { return x + 1; }\n",
                ),
                (
                    "src/core.ts",
                    "export function helper(x: number) { return x * 2; }\n",
                ),
                (
                    "src/caller.ts",
                    "import { helper } from './core';\nexport function run(n: number) { return helper(n); }\n",
                ),
                (
                    "src/core.test.ts",
                    "import { helper } from './core';\nexport const ok = helper(2) === 4;\n",
                ),
            ],
        );
        let ctx = Ctx::new(&graph, &root, &Value::Null);
        let more_opts = |unit: Unit| -> Option<BTreeSet<String>> {
            let qs = match unit {
                Unit::File(_) => FileAxes.questions(&ctx, unit),
                Unit::Dir(_) => FolderAxes.questions(&ctx, unit),
            };
            qs.into_iter().find(|q| q.id.starts_with("more:")).map(|q| {
                q.json["criteria"]
                    .as_object()
                    .unwrap()
                    .keys()
                    .cloned()
                    .collect()
            })
        };

        // Isolated file with no callers, callees, tests, or folder docs omits `more` entirely.
        assert_eq!(
            more_opts(Unit::File(ctx.files["file:src/isolated.ts"])),
            None
        );

        // `core.ts` has usages and tests, but no callees or folder docs.
        let core_opts = more_opts(Unit::File(ctx.files["file:src/core.ts"])).unwrap();
        assert!(core_opts.contains("nothing"));
        assert!(core_opts.contains("usages"));
        assert!(core_opts.contains("tests"));
        assert!(!core_opts.contains("related"));
        assert!(!core_opts.contains("docs"));

        // `caller.ts` calls `helper`, so it offers `related` + `nothing`, never `tests`/`docs`.
        let caller_opts = more_opts(Unit::File(ctx.files["file:src/caller.ts"])).unwrap();
        assert!(caller_opts.contains("nothing"));
        assert!(caller_opts.contains("related"));
        assert!(!caller_opts.contains("tests"));
        assert!(!caller_opts.contains("docs"));

        // Folders never offer `related`, `tests`, or `docs` (docs are already in FolderAxes::part).
        let root_dir = graph
            .nodes
            .iter()
            .find_map(|n| match n {
                Node::Dir(d) if d.path.is_empty() => Some(d),
                _ => None,
            })
            .unwrap();
        let root_opts = more_opts(Unit::Dir(root_dir));
        assert!(root_opts.is_none_or(|o| {
            !o.contains("related") && !o.contains("tests") && !o.contains("docs")
        }));

        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn more_state_triggers_when_reading_meets_threshold_even_if_nothing_leads() {
        let (root, graph) = repository(
            "more-threshold",
            &[
                (
                    "src/core.ts",
                    "export function helper(x: number) { return x * 2; }\n",
                ),
                (
                    "src/caller.ts",
                    "import { helper } from './core';\nexport function run(n: number) { return helper(n); }\n",
                ),
            ],
        );
        let caller_lineage = graph
            .nodes
            .iter()
            .find_map(|n| match n {
                Node::File(f) if f.id == "file:src/caller.ts" => Some(f.lineage.clone()),
                _ => None,
            })
            .unwrap();
        let more_key = format!("{caller_lineage}|file-axes|more.1");
        let held_above = json!({
            more_key.clone(): {
                "answer": { "choice": "nothing", "p": { "nothing": 0.62, "related": 0.38 } }
            }
        });
        let ctx_above = Ctx::new(&graph, &root, &held_above);
        let (readings, next_round) = more_state(
            &ctx_above,
            Unit::File(ctx_above.files["file:src/caller.ts"]),
        );
        assert_eq!(readings, vec!["related".to_string()]);
        assert_eq!(next_round, None);

        let held_below = json!({
            more_key: {
                "answer": { "choice": "nothing", "p": { "nothing": 0.85, "related": 0.15 } }
            }
        });
        let ctx_below = Ctx::new(&graph, &root, &held_below);
        let (readings_below, next_below) = more_state(
            &ctx_below,
            Unit::File(ctx_below.files["file:src/caller.ts"]),
        );
        assert_eq!(readings_below, Vec::<String>::new());
        assert_eq!(next_below, Some(1));

        std::fs::remove_dir_all(root).unwrap();
    }
}
