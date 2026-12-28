//! Handles the engine protocol, newline-delimited JSON-RPC 2.0.
//! `EngineMethods` in `packages/schema/src/engine.ts` defines the same contract
//! in TypeScript. When a GitHub address leads to no repository Gaia can clone,
//! such as no public repository, GitHub unreachable or a repository past a cap,
//! `project.locate` and `project.clone` return an ordinary result that names
//! the reason, not an error.

use crate::graph::walk::Snapshot;
use crate::jev::{Asked, Asks, Terms};
use serde::Deserialize;
use serde_json::{Value, json};
use std::collections::BTreeMap;
use std::path::Path;

#[derive(Deserialize)]
struct Request {
    #[serde(default)]
    id: Value,
    method: String,
    #[serde(default)]
    params: Value,
}

const PARSE_ERROR: i64 = -32700;
const METHOD_NOT_FOUND: i64 = -32601;
const INVALID_PARAMS: i64 = -32602;
/// Error code for a method that ran and failed, such as on a root that is not a directory or with Jev off.
const FAILED: i64 = -32000;

/// The most bytes of text in one answer. The app reads an answer as one string,
/// which holds about 500 MB, and the escapes of JSON can double a text.
const MOST_TEXT: usize = 200 * 1024 * 1024;

/// Turns one request line into one response line. A method that takes long can write lines without an ID with `note`
/// before that, which say how far it is.
pub fn handle(line: &str, note: &mut dyn FnMut(&Value)) -> Value {
    let request: Request = match serde_json::from_str(line) {
        Ok(request) => request,
        Err(error) => {
            return failure(
                &Value::Null,
                PARSE_ERROR,
                &format!("Not a JSON-RPC request: {error}"),
            );
        }
    };
    let id = request.id;
    // Somebody waits for the answer, so it may take the fast cores.
    let is_awaited = request.params["isAwaited"].as_bool() == Some(true);
    let _haste = is_awaited.then(gaia_haste::Haste::begin);
    let outcome = dispatch(request.method.as_str(), &request.params, note);
    match outcome {
        Ok(result) => json!({ "jsonrpc": "2.0", "id": id, "result": result }),
        Err((code, message)) => failure(&id, code, &message),
    }
}

fn dispatch(method: &str, p: &Value, note: &mut dyn FnMut(&Value)) -> Result<Value, (i64, String)> {
    match method {
        "engine.ping" => Ok(json!({ "version": crate::VERSION })),
        "project.graph" | "project.brief" | "project.texts" | "project.commit"
        | "project.commits" | "project.locate" => dispatch_project(method, p),
        "project.clone" => clone(p, note),
        "understanding.plan" | "understanding.next" => dispatch_understanding(method, p),
        "jev.status" | "jev.estimate" | "jev.batch" => dispatch_jev(method, p),
        "store.get" | "store.read" | "store.put" => dispatch_store(method, p),
        other => Err((METHOD_NOT_FOUND, format!("Unknown method {other}"))),
    }
}

fn clone(p: &Value, note: &mut dyn FnMut(&Value)) -> Result<Value, (i64, String)> {
    let address = req_str(p, "address", "project.clone needs an address.")?;
    crate::clone::clone(address, &mut |share| {
        note(&json!({
            "jsonrpc": "2.0",
            "method": "project.cloning",
            "params": { "address": address, "share": share },
        }));
    })
    .map_err(|e| (FAILED, e))
}

fn dispatch_project(method: &str, p: &Value) -> Result<Value, (i64, String)> {
    match method {
        "project.graph" => {
            let root = req_str(p, "root", "project.graph needs a root.")?;
            let graph = if p["judged"].as_bool() == Some(true) {
                crate::jev::runner::judged_graph(Path::new(root))
            } else {
                crate::graph::build(Path::new(root))
            }
            .map_err(|e| (FAILED, e))?;
            serde_json::to_value(graph).map_err(|e| (FAILED, e.to_string()))
        }
        "project.brief" => {
            let root = req_str(p, "root", "project.brief needs a root.")?;
            let judged = p["judged"].as_bool() == Some(true);
            let max_clusters = p["maxClusters"]
                .as_u64()
                .and_then(|n| usize::try_from(n).ok())
                .map(|n| n.clamp(4, 48));
            let brief = crate::graph::brief::build(Path::new(root), judged, max_clusters)
                .map_err(|e| (FAILED, e))?;
            serde_json::to_value(brief).map_err(|e| (FAILED, e.to_string()))
        }
        "project.texts" => {
            let root = req_str(p, "root", "project.texts needs a root.")?;
            if !Path::new(root).is_dir() {
                return Err((FAILED, format!("{root} is not a directory.")));
            }
            let Some(texts) = snapshot_in(root, p).map(|s| s.texts()) else {
                return Ok(json!({ "texts": null }));
            };
            let bytes: usize = texts.values().flatten().map(|text| text.len()).sum();
            if bytes > MOST_TEXT {
                return Err((
                    FAILED,
                    format!("{root} holds more text than can be read at once."),
                ));
            }
            let texts: serde_json::Map<String, Value> = texts
                .iter()
                .map(|(path, text)| (path.clone(), json!(text.as_deref())))
                .collect();
            Ok(json!({ "texts": texts }))
        }
        "project.commit" => {
            // The commit that `project.graph` would read the root at now.
            let root = req_str(p, "root", "project.commit needs a root.")?;
            Ok(json!({ "commit": Snapshot::of(Path::new(root)).commit() }))
        }
        "project.commits" => {
            // How many commits after `from` up to `to` changed a file under the root, or null when `from` is not in `to`'s history.
            let (Some(root), Some(from), Some(to)) =
                (p["root"].as_str(), p["from"].as_str(), p["to"].as_str())
            else {
                return Err((
                    INVALID_PARAMS,
                    "project.commits needs a root, a from and a to.".into(),
                ));
            };
            Ok(json!({ "commits": crate::graph::git::commits_between(Path::new(root), from, to) }))
        }
        "project.locate" => {
            let address = req_str(p, "address", "project.locate needs an address.")?;
            crate::clone::locate(address).map_err(|e| (FAILED, e))
        }
        other => Err((METHOD_NOT_FOUND, format!("Unknown method {other}"))),
    }
}

/// The snapshot that `p` asks for. With `commit`, the commit the world was
/// built from, it is that commit, so a reader sees the code the graph read.
fn snapshot_in(root: &str, p: &Value) -> Option<Snapshot> {
    let root = Path::new(root);
    match p["commit"].as_str() {
        Some(commit) => Snapshot::at(root, commit),
        None => Some(Snapshot::of(root)),
    }
}

fn dispatch_understanding(method: &str, p: &Value) -> Result<Value, (i64, String)> {
    match method {
        "understanding.plan" => {
            let root = req_str(p, "root", "understanding.plan needs a root.")?;
            crate::jev::runner::plan(Path::new(root)).map_err(|e| (FAILED, e))
        }
        "understanding.next" => {
            let root = req_str(p, "root", "understanding.next needs a root.")?;
            let max = p["max"]
                .as_u64()
                .map(|m| usize::try_from(m).unwrap_or(usize::MAX));
            crate::jev::runner::next(Path::new(root), max, terms_in(p)?).map_err(|e| (FAILED, e))
        }
        other => Err((METHOD_NOT_FOUND, format!("Unknown method {other}"))),
    }
}

fn dispatch_jev(method: &str, p: &Value) -> Result<Value, (i64, String)> {
    match method {
        "jev.status" => Ok(json!({ "key": crate::jev::has_key(), "live": crate::jev::live() })),
        "jev.estimate" => {
            let requests = p["requests"]
                .as_array()
                .ok_or_else(|| (INVALID_PARAMS, "jev.estimate needs requests.".into()))?;
            Ok(crate::jev::dry_run(requests))
        }
        "jev.batch" => {
            let requests = p["requests"]
                .as_array()
                .ok_or_else(|| (INVALID_PARAMS, "jev.batch needs requests.".into()))?;
            let Some(terms) = terms_in(p)? else {
                return crate::jev::batch(requests.clone())
                    .map(|responses| json!({ "responses": responses }))
                    .map_err(|e| (FAILED, e));
            };
            let project = req_str(p, "project", "jev.batch needs a project with its terms.")?;
            let concurrency = crate::jev::client::CONCURRENCY;
            let (lot, spent) =
                crate::jev::send_within(project, &asked_in(p, requests)?, concurrency, terms)
                    .map_err(|e| (FAILED, e))?;
            Ok(json!({ "responses": lot.answers, "stopped": lot.stopped, "spentUsd": spent }))
        }
        other => Err((METHOD_NOT_FOUND, format!("Unknown method {other}"))),
    }
}

fn dispatch_store(method: &str, p: &Value) -> Result<Value, (i64, String)> {
    match method {
        "store.get" => {
            let (Some(project), Some(table), Some(key)) = (
                p["project"].as_str(),
                p["table"].as_str(),
                p["key"].as_str(),
            ) else {
                return Err((
                    INVALID_PARAMS,
                    "store.get needs a project, a table and a key.".into(),
                ));
            };
            crate::store::get(project, table, key)
                .map(|v| v.map_or(Value::Null, |value| json!({ "value": value })))
                .map_err(|e| (FAILED, e))
        }
        "store.read" => {
            let (Some(project), Some(table)) = (p["project"].as_str(), p["table"].as_str()) else {
                return Err((
                    INVALID_PARAMS,
                    "store.read needs a project and a table.".into(),
                ));
            };
            crate::store::read(project, table)
                .map(|records| json!({ "records": records }))
                .map_err(|e| (FAILED, e))
        }
        "store.put" => {
            let (Some(project), Some(writes)) = (p["project"].as_str(), p["writes"].as_array())
            else {
                return Err((
                    INVALID_PARAMS,
                    "store.put needs a project and writes.".into(),
                ));
            };
            crate::store::put(project, writes)
                .map(|()| json!({ "ok": true }))
                .map_err(|e| (FAILED, e))
        }
        other => Err((METHOD_NOT_FOUND, format!("Unknown method {other}"))),
    }
}

/// The requests of a batch with the keys of their questions, which `keys` gives in the same order.
fn asked_in(p: &Value, requests: &[Value]) -> Result<Vec<Asked>, (i64, String)> {
    let keys: Vec<BTreeMap<String, String>> = serde_json::from_value(p["keys"].clone())
        .map_err(|e| (INVALID_PARAMS, format!("Not the keys of questions: {e}")))?;
    if keys.len() != requests.len() {
        return Err((INVALID_PARAMS, "Every request needs its keys.".into()));
    }
    let asked = requests.iter().zip(keys).map(|(request, keys)| Asked {
        request: request.clone(),
        asks: Asks::Each(keys),
    });
    Ok(asked.collect())
}

/// What a caller allows Jev to cost and to take, if it says so.
fn terms_in(p: &Value) -> Result<Option<Terms>, (i64, String)> {
    p.get("terms")
        .map(|terms| serde_json::from_value(terms.clone()))
        .transpose()
        .map_err(|e| (INVALID_PARAMS, format!("Not terms for Jev: {e}")))
}

fn req_str<'a>(p: &'a Value, key: &str, missing: &str) -> Result<&'a str, (i64, String)> {
    p[key]
        .as_str()
        .ok_or_else(|| (INVALID_PARAMS, missing.into()))
}

fn failure(id: &Value, code: i64, message: &str) -> Value {
    json!({ "jsonrpc": "2.0", "id": id, "error": { "code": code, "message": message } })
}
