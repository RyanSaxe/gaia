//! Tests the gaia-engine binary through its command line and `rpc` protocol, as
//! the app and a terminal use it.

use std::io::Write;
use std::process::{Command, Stdio};
#[cfg(unix)]
use std::sync::atomic::{AtomicUsize, Ordering};

const BIN: &str = env!("CARGO_BIN_EXE_gaia-engine");

#[test]
fn rpc_answers_each_line_and_exits_when_stdin_closes() {
    let mut child = Command::new(BIN)
        .arg("rpc")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("spawn gaia-engine rpc");
    let mut stdin = child.stdin.take().expect("stdin");
    // A line that is not JSON and an unknown method get errors, and the engine keeps answering.
    for line in [
        r#"{"jsonrpc":"2.0","id":1,"method":"engine.ping","params":{}}"#,
        "not json",
        r#"{"jsonrpc":"2.0","id":3,"method":"nope","params":{}}"#,
        r#"{"jsonrpc":"2.0","id":4,"method":"engine.ping","params":{}}"#,
    ] {
        writeln!(stdin, "{line}").unwrap();
    }
    drop(stdin);
    let out = child.wait_with_output().expect("wait");
    assert!(out.status.success());
    let lines: Vec<serde_json::Value> = String::from_utf8_lossy(&out.stdout)
        .lines()
        .map(|l| serde_json::from_str(l).unwrap())
        .collect();
    assert_eq!(lines.len(), 4);
    assert_eq!(lines[0]["result"]["version"], env!("CARGO_PKG_VERSION"));
    assert!(lines[1]["error"].is_object());
    assert_eq!(lines[2]["id"], 3);
    assert!(lines[2]["error"].is_object());
    assert_eq!(lines[3]["id"], 4);
    assert_eq!(lines[3]["result"]["version"], env!("CARGO_PKG_VERSION"));
}

/// Runs `gaia-engine rpc` with extra environment, sends each request, and returns each response.
fn rpc(env: &[(&str, &str)], requests: &[serde_json::Value]) -> Vec<serde_json::Value> {
    let mut child = Command::new(BIN)
        .arg("rpc")
        .env_remove("GAIA_JEV")
        .env_remove("GAIA_JEV_ENDPOINT")
        .envs(env.iter().copied())
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .unwrap_or_else(|e| panic!("spawn gaia-engine rpc: {e}"));
    let mut stdin = child.stdin.take().unwrap_or_else(|| panic!("stdin"));
    for r in requests {
        writeln!(stdin, "{r}").unwrap_or_else(|e| panic!("write request: {e}"));
    }
    drop(stdin);
    let out = child
        .wait_with_output()
        .unwrap_or_else(|e| panic!("wait: {e}"));
    String::from_utf8_lossy(&out.stdout)
        .lines()
        .map(|l| serde_json::from_str(l).unwrap_or_else(|e| panic!("parse rpc output: {e}")))
        .collect()
}

/// A fresh folder holding a `curl` that runs `script` in place of the real one, and the `PATH` that puts it first.
/// It needs a Unix shell, so the tests that use it run only on Unix.
#[cfg(unix)]
fn stand_in_curl(name: &str, script: &str) -> (std::path::PathBuf, String) {
    use std::os::unix::fs::PermissionsExt;
    let dir = std::env::temp_dir().join(format!("gaia-curl-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap_or_else(|e| panic!("create stand-in dir: {e}"));
    let curl = dir.join("curl");
    std::fs::write(&curl, format!("#!/bin/sh\n{script}"))
        .unwrap_or_else(|e| panic!("write stand-in curl: {e}"));
    std::fs::set_permissions(&curl, std::fs::Permissions::from_mode(0o755))
        .unwrap_or_else(|e| panic!("chmod stand-in curl: {e}"));
    let path = format!(
        "{}:{}",
        dir.display(),
        std::env::var("PATH").unwrap_or_default()
    );
    (dir, path)
}

#[test]
fn the_store_keeps_each_project_s_records_across_runs() {
    let dir = std::env::temp_dir().join(format!("gaia-store-test-{}", std::process::id()));
    let data = dir.to_str().unwrap();
    let call = |id: u32, method: &str, params: serde_json::Value| serde_json::json!({ "jsonrpc": "2.0", "id": id, "method": method, "params": params });
    let wrote = rpc(
        &[("GAIA_DATA_DIR", data)],
        &[call(
            1,
            "store.put",
            serde_json::json!({ "project": "abc123", "writes": [
            { "table": "answers", "key": "k1", "value": { "model": "jev" } },
            { "table": "settings", "key": "jev", "value": { "approved": true } },
        ] }),
        )],
    );
    assert_eq!(wrote[0]["result"]["ok"], true);
    let read = rpc(
        &[("GAIA_DATA_DIR", data)],
        &[
            call(
                2,
                "store.read",
                serde_json::json!({ "project": "abc123", "table": "answers" }),
            ),
            call(
                3,
                "store.get",
                serde_json::json!({ "project": "abc123", "table": "settings", "key": "jev" }),
            ),
            call(
                4,
                "store.get",
                serde_json::json!({ "project": "other", "table": "settings", "key": "jev" }),
            ),
            call(
                5,
                "store.get",
                serde_json::json!({ "project": "../escape", "table": "settings", "key": "jev" }),
            ),
        ],
    );
    assert_eq!(read[0]["result"]["records"]["k1"]["model"], "jev");
    assert_eq!(read[1]["result"]["value"]["approved"], true);
    assert!(read[2]["result"].is_null(), "another project sees nothing");
    assert!(
        read[3]["error"]["message"]
            .as_str()
            .unwrap()
            .contains("Not a project ID")
    );
    std::fs::remove_dir_all(dir).ok();
}

#[test]
fn an_endpoint_override_must_be_local_so_the_key_only_goes_to_openrouter() {
    let request = serde_json::json!({ "model": "typesafe/jev-1.13", "state": {}, "questions": {} });
    let call = serde_json::json!({ "jsonrpc": "2.0", "id": 1, "method": "jev.batch", "params": { "requests": [request] } });
    let refused = rpc(
        &[
            ("GAIA_JEV", "live"),
            (
                "GAIA_JEV_ENDPOINT",
                "https://example.com/api/alpha/decisions",
            ),
        ],
        std::slice::from_ref(&call),
    );
    assert!(
        refused[0]["error"]["message"]
            .as_str()
            .unwrap()
            .contains("only for a local stand-in")
    );
    let status = rpc(
        &[(
            "GAIA_JEV_ENDPOINT",
            "http://127.0.0.1:9/api/alpha/decisions",
        )],
        &[serde_json::json!({ "jsonrpc": "2.0", "id": 2, "method": "jev.status", "params": {} })],
    );
    assert_eq!(
        status[0]["result"],
        serde_json::json!({ "key": true, "live": false })
    );
}

#[test]
fn nothing_is_sent_while_jev_is_off() {
    // The endpoint is a closed local port, so even an engine that tried to send would reach nothing.
    let request = serde_json::json!({ "model": "typesafe/jev-1.13", "state": {}, "questions": {} });
    let refused = rpc(
        &[(
            "GAIA_JEV_ENDPOINT",
            "http://127.0.0.1:9/api/alpha/decisions",
        )],
        &[
            serde_json::json!({ "jsonrpc": "2.0", "id": 1, "method": "jev.batch", "params": { "requests": [request] } }),
        ],
    );
    assert!(
        refused[0]["result"].is_null(),
        "the batch is refused whole, not sent and failed"
    );
    assert!(
        refused[0]["error"]["message"]
            .as_str()
            .unwrap()
            .contains("GAIA_JEV=live")
    );
}

#[cfg(unix)]
#[test]
fn the_openrouter_key_reaches_curl_only_through_its_input_and_never_comes_back_over_rpc() {
    const KEY: &str = "sk-or-v1-gaia-test-key-5f0c2a";
    // The stand-in keeps what curl would be given, then answers as OpenRouter does, so nothing leaves the machine.
    let (dir, path) = stand_in_curl(
        "key",
        r#"here=$(dirname "$0")
printf '%s\n' "$@" > "$here/args"
env > "$here/env"
cat > "$here/input"
printf '%s\n200' '{"answers":{},"model":"typesafe/jev-1.13","usage":{"cost":0,"input_tokens":1}}'
"#,
    );
    let request = serde_json::json!({ "model": "typesafe/jev-1.13", "state": {}, "questions": {} });
    let call = |id: u32, method: &str, params: serde_json::Value| serde_json::json!({ "jsonrpc": "2.0", "id": id, "method": method, "params": params });
    let answers = rpc(
        &[
            ("GAIA_JEV", "live"),
            ("OPENROUTER_API_KEY", KEY),
            ("PATH", &path),
        ],
        &[
            call(1, "jev.status", serde_json::json!({})),
            call(
                2,
                "jev.estimate",
                serde_json::json!({ "requests": [request] }),
            ),
            call(3, "jev.batch", serde_json::json!({ "requests": [request] })),
        ],
    );
    assert_eq!(
        answers[2]["result"]["responses"][0]["model"], "typesafe/jev-1.13",
        "the batch went through the stand-in"
    );
    let seen = |file: &str| std::fs::read_to_string(dir.join(file)).unwrap();
    let (args, env) = (seen("args"), seen("env"));
    assert!(
        seen("input").contains(KEY),
        "curl gets the key on its input"
    );
    assert!(
        args.contains("https://openrouter.ai/") && !args.contains(KEY),
        "curl's arguments, which any process can list, never hold the key: {args}"
    );
    assert!(
        env.contains("GAIA_JEV=live") && !env.contains(KEY),
        "nor does curl's environment"
    );
    for answer in &answers {
        assert!(
            !answer.to_string().contains(KEY),
            "an answer over RPC carries the key: {answer}"
        );
    }
    std::fs::remove_dir_all(dir).unwrap();
}

/// Has `names` asked about project "p" within `terms`, a request for each, and returns the answers over RPC.
#[cfg(unix)]
fn ask_for(
    env: &[(&str, &str)],
    names: &[String],
    terms: &serde_json::Value,
) -> Vec<serde_json::Value> {
    let question = serde_json::json!({ "type": "score", "criteria": ["bad", "good"] });
    let request = serde_json::json!({ "model": "typesafe/jev-1.13", "state": { "text": "a ".repeat(1000) }, "questions": { "q": question } });
    let keys: Vec<serde_json::Value> = names
        .iter()
        .map(|name| serde_json::json!({ "q": name }))
        .collect();
    rpc(
        env,
        &[
            serde_json::json!({ "id": 1, "method": "jev.batch", "params": { "requests": vec![request; names.len()], "keys": keys, "project": "p", "terms": terms } }),
        ],
    )
}

/// Asks for `count` things that were never asked before, and returns the result.
#[cfg(unix)]
fn batch_within(
    env: &[(&str, &str)],
    count: usize,
    terms: &serde_json::Value,
) -> serde_json::Value {
    static ASKED: AtomicUsize = AtomicUsize::new(0);
    let first = ASKED.fetch_add(count, Ordering::Relaxed);
    let names: Vec<String> = (first..first + count).map(|n| format!("k{n}")).collect();
    ask_for(env, &names, terms)[0]["result"].clone()
}

#[cfg(unix)]
fn sent_in(result: &serde_json::Value) -> usize {
    let responses = result["responses"].as_array().into_iter().flatten();
    responses.filter(|r| r.get("unsent").is_none()).count()
}

#[cfg(unix)]
#[test]
fn a_project_never_costs_more_than_its_limit_over_any_number_of_runs() {
    // Every answer costs 4 cents, far more than the engine can expect.
    let (dir, path) = stand_in_curl(
        "limit",
        r#"cat > /dev/null
printf '%s\n200' '{"answers":{},"model":"m","usage":{"cost":0.04,"input_tokens":9}}'
"#,
    );
    let env = [
        ("GAIA_JEV", "live"),
        ("OPENROUTER_API_KEY", "k"),
        ("PATH", path.as_str()),
        ("GAIA_DATA_DIR", dir.to_str().unwrap()),
    ];
    let terms =
        |usd: f64, since: u64| serde_json::json!({ "usd": usd, "since": since, "ms": 60_000 });
    let spent = |result: &serde_json::Value| result["spentUsd"].as_f64().unwrap();
    let nothing = batch_within(&env, 3, &terms(0.0, 0));
    assert_eq!((sent_in(&nothing), spent(&nothing)), (0, 0.0));
    assert_eq!(nothing["stopped"], "cost");
    let first = batch_within(&env, 1, &terms(0.1, 0));
    assert_eq!((sent_in(&first), first["stopped"].is_null()), (1, true));
    // The first answer showed the price, so the engine knows that one more fits and a second doesn't.
    let second = batch_within(&env, 3, &terms(0.1, 0));
    assert_eq!(sent_in(&second), 1);
    assert_eq!(second["stopped"], "cost");
    assert!((spent(&second) - 0.08).abs() < 1e-9);
    let third = batch_within(&env, 1, &terms(0.1, 0));
    assert_eq!(sent_in(&third), 0);
    // Nothing of it counts in a span that begins later, such as the next month.
    let later = batch_within(&env, 0, &terms(1.0, 32_503_680_000));
    assert!(spent(&later).abs() < f64::EPSILON);
    std::fs::remove_dir_all(dir).unwrap();
}

#[cfg(unix)]
#[test]
fn a_request_that_went_out_and_was_never_answered_counts_as_paid() {
    let (dir, path) = stand_in_curl(
        "silent",
        r#"cat > /dev/null
echo "curl: (28) Operation timed out" >&2
printf '\n2100 000'
exit 28
"#,
    );
    let env = [
        ("GAIA_JEV", "live"),
        ("OPENROUTER_API_KEY", "k"),
        ("PATH", path.as_str()),
        ("GAIA_DATA_DIR", dir.to_str().unwrap()),
    ];
    let terms = serde_json::json!({ "usd": 1.0, "since": 0, "ms": 60_000 });
    let silent = batch_within(&env, 1, &terms);
    assert_eq!(silent["stopped"], "offline");
    let spent = silent["spentUsd"].as_f64().unwrap();
    assert!(spent > 0.0);
    // An answer that breaks off in the middle was paid for as well.
    std::fs::write(
        dir.join("curl"),
        "#!/bin/sh\ncat > /dev/null\nprintf '{\"answers\": {\"a\"\n2100 200'\nexit 28\n",
    )
    .unwrap();
    let cut = batch_within(&env, 1, &terms);
    assert!(cut["spentUsd"].as_f64().unwrap() > spent);
    std::fs::remove_dir_all(dir).unwrap();
}

#[cfg(unix)]
#[test]
fn a_key_that_is_refused_ends_the_lot_at_once_and_is_never_repeated() {
    const KEY: &str = "sk-or-v1-gaia-test-key-77aa";
    let (dir, path) = stand_in_curl(
        "refused",
        r#"cat > /dev/null
echo x >> "$(dirname "$0")/tries"
printf '%s\n401' '{"error":{"message":"No user has the key sk-or-v1-gaia-test-key-77aa"}}'
exit 22
"#,
    );
    let env = [
        ("GAIA_JEV", "live"),
        ("OPENROUTER_API_KEY", KEY),
        ("PATH", path.as_str()),
        ("GAIA_DATA_DIR", dir.to_str().unwrap()),
    ];
    let terms = serde_json::json!({ "usd": 1.0, "since": 0, "ms": 60_000 });
    let result = batch_within(&env, 500, &terms);
    assert_eq!(result["stopped"], "refused");
    assert!(result["spentUsd"].as_f64().unwrap().abs() < f64::EPSILON);
    let tries = std::fs::read_to_string(dir.join("tries")).unwrap();
    assert!(tries.lines().count() < 200, "the rest was not tried");
    assert!(!result.to_string().contains(KEY));
    std::fs::remove_dir_all(dir).unwrap();
}

#[cfg(unix)]
#[test]
fn credit_that_runs_out_in_the_middle_ends_the_lot_and_what_is_left_is_asked_again() {
    let (dir, path) = stand_in_curl(
        "credit",
        r#"cat > /dev/null
here="$(dirname "$0")"
echo x >> "$here/tries"
if [ -e "$here/paid" ] || [ "$(wc -l < "$here/tries")" -le 100 ]; then
  printf '%s\n200' '{"answers":{"q":{"type":"score","value":1}},"usage":{"cost":0.0001,"input_tokens":9}}'
  exit 0
fi
printf '%s\n402' '{"error":{"code":402,"message":"Insufficient credits"}}'
exit 22
"#,
    );
    let env = [
        ("GAIA_JEV", "live"),
        ("OPENROUTER_API_KEY", "k"),
        ("PATH", path.as_str()),
        ("GAIA_DATA_DIR", dir.to_str().unwrap()),
    ];
    let terms = serde_json::json!({ "usd": null, "since": 0, "ms": 60_000 });
    let names: Vec<String> = (0..1000).map(|n| format!("credit{n}")).collect();
    let tries = || {
        let tries = std::fs::read_to_string(dir.join("tries")).unwrap();
        tries.lines().count()
    };
    let result = ask_for(&env, &names, &terms)[0]["result"].clone();
    assert_eq!(result["stopped"], "credit");
    let first = tries();
    assert!(first < 400, "the rest was not tried, only {first}");
    std::fs::write(dir.join("paid"), "").unwrap();
    let result = ask_for(&env, &names[500..501], &terms)[0]["result"].clone();
    assert!(result["stopped"].is_null());
    assert_eq!(tries(), first + 1);
    std::fs::remove_dir_all(dir).unwrap();
}

/// Starts the engine six times without a limit, asks each time for the same two things, and returns how often curl ran.
#[cfg(unix)]
fn runs_of_curl(name: &str, script: &str) -> usize {
    let script = format!("cat > /dev/null\necho x >> \"$(dirname \"$0\")/tries\"\n{script}");
    let (dir, path) = stand_in_curl(name, &script);
    let env = [
        ("GAIA_JEV", "live"),
        ("OPENROUTER_API_KEY", "k"),
        ("PATH", path.as_str()),
        (
            "GAIA_DATA_DIR",
            dir.to_str().unwrap_or_else(|| panic!("a path of text")),
        ),
    ];
    let terms = serde_json::json!({ "usd": null, "since": 0, "ms": 60_000 });
    for _ in 0..6 {
        ask_for(&env, &["one".into(), "two".into()], &terms);
    }
    let tries = std::fs::read_to_string(dir.join("tries"))
        .unwrap_or_else(|e| panic!("read the tries: {e}"));
    std::fs::remove_dir_all(dir).unwrap_or_else(|e| panic!("remove the stand-in: {e}"));
    tries.lines().count()
}

#[cfg(unix)]
#[test]
fn nothing_is_asked_in_vain_more_than_twice_in_a_row() {
    // Each of the two is asked twice, and then rests for an hour.
    let nonsense = r#"printf '%s\n200' '{"answers":{"q":{"choice":"castle"}},"usage":{"cost":0.01,"input_tokens":9}}'"#;
    assert_eq!(runs_of_curl("nonsense", nonsense), 4);
    let refused = r#"printf '%s\n400' '{"error":{"message":"Invalid"}}'
exit 22"#;
    assert_eq!(runs_of_curl("invalid", refused), 4);
}

#[cfg(unix)]
#[test]
fn an_engine_that_ends_while_it_asks_doesn_t_ask_forever() {
    // Not even curl's answer is there when the engine is gone, so only what was written down before can end it.
    let runs = runs_of_curl("killed", "kill -9 $PPID");
    assert!((2..=4).contains(&runs), "curl ran {runs} times");
}

/// A fresh git repository in a scratch folder, and a function that runs git in it.
fn repository(name: &str) -> (std::path::PathBuf, impl Fn(&[&str]) -> String) {
    let root = std::env::temp_dir().join(format!("gaia-cli-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    std::fs::create_dir_all(&root).unwrap_or_else(|e| panic!("create the repository: {e}"));
    let at = root.clone();
    let git = move |args: &[&str]| {
        let out = Command::new("git")
            .arg("-C")
            .arg(&at)
            .args(["-c", "user.name=Gaia", "-c", "user.email=gaia@example.com"])
            .args(args)
            .output()
            .unwrap_or_else(|e| panic!("run git: {e}"));
        assert!(out.status.success(), "git {args:?}");
        String::from_utf8_lossy(&out.stdout).trim().to_string()
    };
    git(&["init", "-q"]);
    (root, git)
}

#[test]
fn every_text_of_a_commit_comes_at_once_for_the_files_of_its_graph() {
    let (root, git) = repository("texts");
    std::fs::create_dir_all(root.join("src")).unwrap();
    std::fs::write(root.join("src/a.ts"), "export const a = 1;\n").unwrap();
    std::fs::write(root.join("logo.png"), [137, 80, 78, 71, 0, 1]).unwrap();
    // Too large for a person to have written, so the engine leaves it unread.
    std::fs::write(root.join("dump.txt"), vec![b'x'; 2 * 1024 * 1024 + 1]).unwrap();
    git(&["add", "."]);
    git(&["commit", "-q", "-m", "one"]);
    let built = git(&["rev-parse", "HEAD"]);
    std::fs::write(root.join("src/a.ts"), "export const a = 2;\n").unwrap();
    git(&["commit", "-q", "-am", "two"]);
    std::fs::write(root.join("src/a.ts"), "not committed\n").unwrap();
    let data = root.join(".git/gaia-data");
    let r = root.to_str().unwrap();
    let texts = |id: u32, commit: Option<&str>| serde_json::json!({ "id": id, "method": "project.texts", "params": { "root": r, "commit": commit } });
    let answers = rpc(
        &[("GAIA_DATA_DIR", data.to_str().unwrap())],
        &[
            texts(1, Some(&built)),
            texts(2, None),
            texts(3, Some("0000000000000000000000000000000000000000")),
            serde_json::json!({ "id": 4, "method": "project.graph", "params": { "root": r } }),
        ],
    );
    assert_eq!(
        answers[0]["result"]["texts"],
        serde_json::json!({ "src/a.ts": "export const a = 1;\n", "logo.png": null })
    );
    let now = answers[1]["result"]["texts"].as_object().unwrap();
    assert_eq!(now["src/a.ts"], "export const a = 2;\n");
    assert_eq!(answers[2]["result"]["texts"], serde_json::json!(null));
    let mut in_graph: Vec<&str> = answers[3]["result"]["nodes"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|n| n["kind"] == "file")
        .map(|n| n["path"].as_str().unwrap())
        .collect();
    in_graph.sort_unstable();
    let mut read: Vec<&str> = now.keys().map(String::as_str).collect();
    read.sort_unstable();
    assert_eq!(read, in_graph);
    std::fs::remove_dir_all(&root).unwrap();
}

#[test]
fn the_texts_of_a_folder_without_git_leave_out_what_it_ignores_and_what_is_no_text() {
    let root = std::env::temp_dir().join(format!("gaia-cli-disk-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    std::fs::create_dir_all(&root).unwrap();
    std::fs::write(root.join(".gitignore"), "secret.txt\n").unwrap();
    std::fs::write(root.join("secret.txt"), "not for the world\n").unwrap();
    std::fs::write(root.join("a.bin"), [1, 2, 0, 3]).unwrap();
    std::fs::write(root.join("a.txt"), "one\n").unwrap();
    let ask = |id: u32, root: &std::path::Path| serde_json::json!({ "id": id, "method": "project.texts", "params": { "root": root.to_str().unwrap() } });
    let answers = rpc(&[], &[ask(1, &root), ask(2, &root.join("missing"))]);
    assert_eq!(
        answers[0]["result"]["texts"],
        serde_json::json!({ ".gitignore": "secret.txt\n", "a.bin": null, "a.txt": "one\n" })
    );
    assert!(answers[1]["error"]["message"].is_string());
    std::fs::remove_dir_all(&root).unwrap();
}

/// The app reads the engine's lines with Node's `readline`, which ends one at
/// U+2028 and U+2029 too, so either would cut an answer in two.
#[test]
fn an_answer_is_one_line_whatever_line_ends_a_file_holds() {
    let root = std::env::temp_dir().join(format!("gaia-cli-one-line-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    std::fs::create_dir_all(&root).unwrap();
    let text = "one\u{2028}two\u{2029}three";
    std::fs::write(root.join("a.txt"), text).unwrap();
    let mut child = Command::new(BIN)
        .arg("rpc")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .unwrap();
    let ask = serde_json::json!({ "id": 1, "method": "project.source", "params": { "root": root.to_str().unwrap(), "path": "a.txt" } });
    writeln!(child.stdin.take().unwrap(), "{ask}").unwrap();
    let out = child.wait_with_output().unwrap();
    let said = String::from_utf8(out.stdout).unwrap();
    assert!(!said.contains(['\u{2028}', '\u{2029}']));
    let answer: serde_json::Value = serde_json::from_str(&said).unwrap();
    assert_eq!(answer["result"]["lines"], serde_json::json!([text]));
    std::fs::remove_dir_all(&root).unwrap();
}

#[test]
fn the_journal_reads_a_file_as_the_world_s_commit_holds_it() {
    let (root, git) = repository("source");
    std::fs::write(root.join("a.ts"), "one\ntwo\n").unwrap();
    git(&["add", "."]);
    git(&["commit", "-q", "-m", "one"]);
    let built = git(&["rev-parse", "HEAD"]);
    // A commit after the world was built, and an edit not yet committed.
    std::fs::write(root.join("a.ts"), "three\n").unwrap();
    git(&["commit", "-q", "-am", "two"]);
    std::fs::write(root.join("a.ts"), "four\n").unwrap();
    let r = root.to_str().unwrap();
    let answers = rpc(
        &[],
        &[
            serde_json::json!({ "id": 1, "method": "project.source", "params": { "root": r, "path": "a.ts", "commit": built } }),
            serde_json::json!({ "id": 2, "method": "project.source", "params": { "root": r, "path": "a.ts" } }),
            serde_json::json!({ "id": 3, "method": "project.source", "params": { "root": r, "path": "../a.ts" } }),
        ],
    );
    assert_eq!(
        answers[0]["result"]["lines"],
        serde_json::json!(["one", "two", ""])
    );
    assert_eq!(
        answers[1]["result"]["lines"],
        serde_json::json!(["three", ""])
    );
    assert_eq!(answers[2]["result"]["lines"], serde_json::json!(null));
    std::fs::remove_dir_all(&root).unwrap();
}

#[cfg(unix)]
#[test]
fn a_downloaded_grammar_whose_bytes_differ_from_its_pinned_hash_is_refused() {
    let fixtures = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/wasm");
    let pinned = std::fs::read(fixtures.join("tree-sitter-lua.wasm")).unwrap();
    // An empty custom section appended: a grammar that still loads and parses, but not the bytes the table pins.
    let mut altered = pinned.clone();
    altered.extend_from_slice(&[0, 5, 4, b'g', b'a', b'i', b'a']);
    // The stand-in downloads the grammar from `served` and the tags query from the fixture, so nothing leaves the machine.
    let (dir, path) = stand_in_curl(
        "grammar",
        &format!(
            r#"while [ $# -gt 1 ]; do
  [ "$1" = --output ] && out=$2
  shift
done
case "$1" in
  *.wasm) cp "$(dirname "$0")/served" "$out" ;;
  *) cp '{}' "$out" ;;
esac
"#,
            fixtures.join("lua-tags.scm").display()
        ),
    );
    let data = dir.join("data");
    let root = dir.join("project");
    std::fs::create_dir_all(&root).unwrap();
    std::fs::write(
        root.join("walk.lua"),
        "local function walk(root)\n  return root\nend\n\nreturn walk\n",
    )
    .unwrap();
    let graph = || {
        let call = serde_json::json!({ "jsonrpc": "2.0", "id": 1, "method": "project.graph", "params": { "root": root } });
        rpc(
            &[("GAIA_DATA_DIR", data.to_str().unwrap()), ("PATH", &path)],
            &[call],
        )
        .remove(0)
    };
    let definitions = |graph: &serde_json::Value| {
        graph["result"]["nodes"]
            .as_array()
            .unwrap()
            .iter()
            .filter(|n| n["kind"] == "def")
            .count()
    };
    let kept = || std::fs::read_dir(data.join("grammars")).map_or(0, std::iter::Iterator::count);

    std::fs::write(dir.join("served"), &altered).unwrap();
    assert_eq!(
        definitions(&graph()),
        0,
        "a grammar that does not match its hash never parses"
    );
    assert_eq!(kept(), 0, "and is never kept for a later run");
    // The pinned bytes, served the same way, are accepted, kept and parse.
    std::fs::write(dir.join("served"), &pinned).unwrap();
    assert!(definitions(&graph()) > 0);
    assert!(kept() > 0);
    std::fs::remove_dir_all(dir).unwrap();
}

/// GitHub's part is taken by a folder, to which git's own settings lead.
#[test]
fn a_clone_tells_how_far_it_is_is_updated_later_and_is_there_when_github_is_not() {
    use serde_json::json;
    use std::path::Path;
    let dir = std::env::temp_dir().join(format!("gaia-clone-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    let hub = dir.join("hub");
    let thing = hub.join("someone").join("thing.git");
    std::fs::create_dir_all(&thing).unwrap();
    let git = |args: &[&str]| {
        let out = Command::new("git")
            .arg("-C")
            .arg(&thing)
            .args(["-c", "user.name=A", "-c", "user.email=a@example.com"])
            .args(args)
            .env("GIT_CONFIG_NOSYSTEM", "1")
            .env("GIT_CONFIG_GLOBAL", dir.join("no-settings"))
            .output()
            .unwrap();
        assert!(out.status.success(), "{args:?}: {out:?}");
    };
    let commit = |text: &str| {
        std::fs::write(thing.join("a.txt"), text).unwrap();
        git(&["add", "."]);
        git(&["commit", "-qm", text]);
    };
    git(&["init", "-q"]);
    git(&["config", "uploadpack.allowFilter", "true"]);
    git(&["config", "uploadpack.allowAnySHA1InWant", "true"]);
    commit("one");

    let data = dir.join("data");
    let ask = |method: &str, github: &str| {
        let params = json!({ "address": "github.com/someone/thing" });
        let request = json!({ "jsonrpc": "2.0", "id": 1, "method": method, "params": params });
        let leads = format!("url.{github}.insteadOf");
        let env = [
            ("GAIA_DATA_DIR", data.to_str().unwrap()),
            ("GIT_CONFIG_COUNT", "2"),
            ("GIT_CONFIG_KEY_0", "protocol.file.allow"),
            ("GIT_CONFIG_VALUE_0", "always"),
            ("GIT_CONFIG_KEY_1", &leads),
            ("GIT_CONFIG_VALUE_1", "https://github.com/"),
        ];
        let mut lines = rpc(&env, &[request]);
        let answer = lines.pop().unwrap()["result"].clone();
        let shares: Vec<f64> = lines
            .iter()
            .inspect(|line| assert_eq!(line["method"], "project.cloning"))
            .map(|line| line["params"]["share"].as_f64().unwrap())
            .collect();
        (answer, shares)
    };
    // A path on Windows begins with a letter and not with a slash.
    let path = hub.to_str().unwrap().replace('\\', "/");
    let here = format!("file:///{}/", path.trim_start_matches('/'));

    let left = data.join("clones/someone/thing.partial-1");
    std::fs::create_dir_all(&left).unwrap();
    let (answer, shares) = ask("project.clone", &here);
    assert!(!left.exists());
    assert_eq!(answer["cloned"], true, "{answer}");
    assert_eq!(answer["fetched"], false);
    let file = Path::new(answer["root"].as_str().unwrap()).join("a.txt");
    assert_eq!(std::fs::read_to_string(&file).unwrap(), "one");
    assert!(
        shares.is_sorted() && shares.last() > Some(&0.9),
        "{shares:?}"
    );

    commit("two");
    assert_eq!(ask("project.clone", &here).0["fetched"], true);
    assert_eq!(std::fs::read_to_string(&file).unwrap(), "two");

    // Nobody listens there.
    let (away, _) = ask("project.locate", "https://127.0.0.1:9/");
    assert_eq!(away["found"], false);
    assert_eq!(away["why"], "offline");
    assert_eq!(away["copy"]["root"], answer["root"]);
    std::fs::remove_dir_all(&dir).unwrap();
}
