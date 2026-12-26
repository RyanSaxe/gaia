//! Clones public GitHub repositories into Gaia's app-data folder, so their
//! worlds open like any local folder's. `parse_address` accepts only
//! `https://github.com/OWNER/REPO` or `github.com/OWNER/REPO`, with an optional
//! `.git`. `url_of` builds the URL that git receives from the owner and
//! repository name, never from the text.

use serde_json::{Value, json};
use std::io::{ErrorKind, Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::thread;
use std::time::{Duration, Instant};

/// Time limit in seconds for a clone or an update, with all their steps.
pub const CLONE_SECONDS: u64 = 240;
/// Disk limit in bytes for a clone, its history and checkout together.
pub const CLONE_BYTES: u64 = 500 * 1024 * 1024;
/// Time limit in seconds for `locate`'s `git ls-remote`.
pub const LOCATE_SECONDS: u64 = 20;

/// The shares of a clone or an update that its two downloads take, first the history and then the files. Writing the
/// files is the rest.
const HISTORY: f64 = 0.3;
const FILES: f64 = 0.65;
/// The share of a download that is over once everything is received. Git then puts the objects together.
const RECEIVED: f64 = 0.9;

/// The owner and repository an address names, or None when it is not exactly a GitHub repository's address.
pub fn parse_address(text: &str) -> Option<(String, String)> {
    let t = text.trim();
    let rest = t
        .strip_prefix("https://github.com/")
        .or_else(|| t.strip_prefix("github.com/"))?;
    let rest = rest.strip_suffix('/').unwrap_or(rest);
    let (owner, repo) = rest.split_once('/')?;
    let repo = repo.strip_suffix(".git").unwrap_or(repo);
    let owner_ok = (1..=39).contains(&owner.len())
        && owner.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
        && !owner.starts_with('-')
        && !owner.ends_with('-')
        && !owner.contains("--");
    let repo_ok = (1..=100).contains(&repo.len())
        && repo
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
        && !repo.starts_with('.');
    (owner_ok && repo_ok).then(|| (owner.to_string(), repo.to_string()))
}

/// The folder of Gaia's copy of a repository, `<data>/clones/<owner>/<repo>` in lower case. GitHub's names ignore case, so the folder names do too.
pub fn folder_in(data: &Path, owner: &str, repo: &str) -> PathBuf {
    data.join("clones")
        .join(owner.to_ascii_lowercase())
        .join(repo.to_ascii_lowercase())
}

fn url_of(owner: &str, repo: &str) -> String {
    format!("https://github.com/{owner}/{repo}.git")
}

/// A git command that uses only https, never prompts, reads no system or global config and no credentials, runs no hooks,
/// skips LFS content and checks symlinks out as plain files. It also clears inherited variables such as `GIT_DIR`, and
/// speaks English whatever the computer's language is, because its messages are read here.
fn git() -> Command {
    let mut c = Command::new("git");
    for inherited in [
        "GIT_DIR",
        "GIT_WORK_TREE",
        "GIT_INDEX_FILE",
        "GIT_OBJECT_DIRECTORY",
        "GIT_ALTERNATE_OBJECT_DIRECTORIES",
        "GIT_COMMON_DIR",
        "GIT_NAMESPACE",
    ] {
        c.env_remove(inherited);
    }
    c.env("GIT_TERMINAL_PROMPT", "0")
        .env("LC_ALL", "C")
        .env("GIT_LFS_SKIP_SMUDGE", "1")
        .env("GIT_CONFIG_NOSYSTEM", "1")
        .env("GIT_CONFIG_GLOBAL", git_null_device())
        .env("GCM_INTERACTIVE", "never")
        .args([
            "-c",
            "protocol.allow=never",
            "-c",
            "protocol.https.allow=always",
            "-c",
            "credential.helper=",
            "-c",
            "core.symlinks=false",
            "-c",
            if cfg!(windows) {
                "core.hooksPath=NUL"
            } else {
                "core.hooksPath=/dev/null"
            },
        ])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    // A process group of its own lets `run` stop git and any helpers git started.
    isolate_process(&mut c);
    c
}

#[cfg(windows)]
fn git_null_device() -> &'static str {
    "NUL"
}

#[cfg(not(windows))]
fn git_null_device() -> &'static str {
    "/dev/null"
}

#[cfg(unix)]
fn isolate_process(command: &mut Command) {
    use std::os::unix::process::CommandExt;
    command.process_group(0);
}

#[cfg(windows)]
fn isolate_process(_command: &mut Command) {}

/// How a capped git call ended.
enum Ran {
    Done {
        ok: bool,
        stdout: String,
        stderr: String,
    },
    /// There is no git on this computer.
    NoGit,
    Slow,
    Large,
}

/// What a git call may take, what it reads, and who hears how far it is.
struct Limits<'a> {
    until: Instant,
    /// A folder that may hold no more than `CLONE_BYTES`.
    watch: Option<&'a Path>,
    input: Option<String>,
    /// Called a few times a second with all that git wrote to stderr so far.
    heard: &'a mut dyn FnMut(&str),
}

fn after(seconds: u64) -> Instant {
    Instant::now() + Duration::from_secs(seconds)
}

/// The bytes under `dir`, never following a link.
fn size_of(dir: &Path) -> u64 {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return 0;
    };
    entries
        .flatten()
        .map(|e| match e.path().symlink_metadata() {
            Ok(m) if m.is_dir() => size_of(&e.path()),
            Ok(m) => m.len(),
            Err(_) => 0,
        })
        .sum()
}

/// The text read so far. A reader that failed leaves what it had.
fn held(text: &Mutex<String>) -> MutexGuard<'_, String> {
    text.lock().unwrap_or_else(PoisonError::into_inner)
}

/// Reads a pipe to its end in a thread of its own. What came so far can be read meanwhile.
fn drain(pipe: Option<impl Read + Send + 'static>) -> (Arc<Mutex<String>>, thread::JoinHandle<()>) {
    let text = Arc::new(Mutex::new(String::new()));
    let filled = Arc::clone(&text);
    let reading = thread::spawn(move || {
        let Some(mut pipe) = pipe else { return };
        let mut bytes = [0; 8192];
        let mut whole = Vec::new();
        while let Ok(count @ 1..) = pipe.read(&mut bytes) {
            // A letter can be cut in two between two reads.
            whole.extend_from_slice(&bytes[..count]);
            let end = match std::str::from_utf8(&whole) {
                Err(error) if error.error_len().is_none() => error.valid_up_to(),
                _ => whole.len(),
            };
            let said = String::from_utf8_lossy(&whole[..end]).into_owned();
            held(&filled).push_str(&said);
            whole.drain(..end);
        }
    });
    (text, reading)
}

/// Runs `cmd` within its limits, and stops it and everything it started when it goes past one.
fn run(mut cmd: Command, limits: Limits) -> Ran {
    let Limits {
        until,
        watch,
        input,
        heard,
    } = limits;
    if input.is_some() {
        cmd.stdin(Stdio::piped());
    }
    let mut child = match cmd.spawn() {
        Ok(child) => child,
        Err(e) if e.kind() == ErrorKind::NotFound => return Ran::NoGit,
        Err(e) => {
            return Ran::Done {
                ok: false,
                stdout: String::new(),
                stderr: e.to_string(),
            };
        }
    };
    if let (Some(mut pipe), Some(text)) = (child.stdin.take(), input) {
        // Git may end before it has read everything.
        thread::spawn(move || drop(pipe.write_all(text.as_bytes())));
    }
    let (out, out_read) = drain(child.stdout.take());
    let (err, err_read) = drain(child.stderr.take());
    let stop = |child: &mut std::process::Child| {
        #[cfg(unix)]
        {
            let _ = Command::new("kill")
                .args(["-KILL", &format!("-{}", child.id())])
                .status();
        }
        #[cfg(windows)]
        {
            let _ = Command::new("taskkill")
                .args(["/PID", &child.id().to_string(), "/T", "/F"])
                .status();
        }
        let _ = child.kill();
        let _ = child.wait();
    };
    let mut polls: u64 = 0;
    loop {
        match child.try_wait() {
            Ok(Some(status)) => {
                let _ = (out_read.join(), err_read.join());
                return Ran::Done {
                    ok: status.success(),
                    stdout: std::mem::take(&mut *held(&out)),
                    stderr: std::mem::take(&mut *held(&err)),
                };
            }
            Ok(None) => {}
            Err(e) => {
                stop(&mut child);
                return Ran::Done {
                    ok: false,
                    stdout: String::new(),
                    stderr: e.to_string(),
                };
            }
        }
        if Instant::now() > until {
            stop(&mut child);
            return Ran::Slow;
        }
        // The loop checks for exit every 250 ms and sums `watch`'s size every fourth check, once a second.
        heard(&held(&err));
        polls += 1;
        if polls.is_multiple_of(4)
            && let Some(dir) = watch
            && size_of(dir) > CLONE_BYTES
        {
            stop(&mut child);
            return Ran::Large;
        }
        thread::sleep(Duration::from_millis(250));
    }
}

/// Classifies git's error output as `git`, for a Mac whose git is only a stand-in until Apple's tools are installed,
/// `room`, for a full disk, `missing`, for no public repository, or `offline`, for no way to reach GitHub.
/// Unrecognized output counts as `missing`.
fn why_failed(stderr: &str) -> &'static str {
    const REASONS: [(&str, &[&str]); 4] = [
        (
            "git",
            &[
                "no developer tools were found",
                "xcode-select:",
                "xcrun: error",
            ],
        ),
        (
            "room",
            &[
                "no space left on device",
                "not enough space on the disk",
                "disk quota exceeded",
            ],
        ),
        (
            "missing",
            &[
                "repository not found",
                "could not read username",
                "terminal prompts disabled",
                "not found",
                "authentication failed",
            ],
        ),
        (
            "offline",
            &[
                "could not resolve host",
                "unable to access",
                "failed to connect",
                "couldn't connect",
                "timed out",
                "network is unreachable",
            ],
        ),
    ];
    let s = stderr.to_ascii_lowercase();
    REASONS
        .iter()
        .find(|(_, signs)| signs.iter().any(|sign| s.contains(sign)))
        .map_or("missing", |(why, _)| *why)
}

/// The share from 0 to 1 that git's last line about `what` gives, such as `Receiving objects:  45% (9/20)`.
fn share_of(said: &str, what: &str) -> f64 {
    let Some(at) = said.rfind(what) else {
        return 0.0;
    };
    let digits: String = said[at + what.len()..]
        .trim_start_matches([':', ' '])
        .chars()
        .take_while(char::is_ascii_digit)
        .collect();
    digits.parse::<f64>().unwrap_or(0.0).min(100.0) / 100.0
}

/// How much of a download is over, by what git said of it with `--progress`.
fn downloaded(said: &str) -> f64 {
    share_of(said, "Receiving objects") * RECEIVED
        + share_of(said, "Resolving deltas") * (1.0 - RECEIVED)
}

/// Gets the files of `rev` that a copy without file contents lacks, and writes them all to its folder. Git would get
/// them by itself while it writes them, but would not say how far it is. If that fails here, git still does it.
fn check_out(root: &Path, rev: &str, until: Instant, tell: &mut dyn FnMut(f64)) -> Ran {
    let ask = |args: &[&str], input: Option<String>, heard: &mut dyn FnMut(&str)| {
        let mut c = git();
        c.arg("-C").arg(root).args(args);
        run(
            c,
            Limits {
                until,
                watch: Some(root),
                input,
                heard,
            },
        )
    };
    let list = ["rev-list", "--objects", "--no-walk", "--missing=print", rev];
    let missing: String = match ask(&list, None, &mut |_| {}) {
        Ran::Done { stdout, .. } => stdout
            .lines()
            .filter_map(|line| line.strip_prefix('?'))
            .flat_map(|id| [id, "\n"])
            .collect(),
        ended => return ended,
    };
    if !missing.is_empty() {
        let get = [
            "-c",
            "fetch.negotiationAlgorithm=noop",
            "fetch",
            "--filter=blob:none",
            "--no-tags",
            "--no-write-fetch-head",
            "--progress",
            "--stdin",
            "origin",
        ];
        let got = ask(&get, Some(missing), &mut |said| {
            tell(HISTORY + downloaded(said) * FILES);
        });
        if matches!(got, Ran::Slow | Ran::Large) {
            return got;
        }
    }
    tell(HISTORY + FILES);
    ask(&["reset", "--hard", "--quiet", rev], None, &mut |_| {})
}

/// Handles `project.locate`. It checks that an address names a public repository GitHub serves, and returns the folder
/// for Gaia's copy. When GitHub can't be reached, it names the copy that is already here, if there is one.
pub fn locate(address: &str) -> Result<Value, String> {
    let Some((owner, repo)) = parse_address(address) else {
        return Ok(json!({ "found": false, "why": "address" }));
    };
    let root = folder_in(&crate::store::data_dir()?, &owner, &repo);
    let mut cmd = git();
    cmd.args(["ls-remote", "--symref", &url_of(&owner, &repo), "HEAD"]);
    let limits = Limits {
        until: after(LOCATE_SECONDS),
        watch: None,
        input: None,
        heard: &mut |_| {},
    };
    let kept = root.join(".git").is_dir();
    let failed = |why: &str| {
        if why == "offline" && kept {
            let copy = json!({ "owner": owner, "repo": repo, "root": root.to_string_lossy() });
            return json!({ "found": false, "why": why, "copy": copy });
        }
        json!({ "found": false, "why": why })
    };
    Ok(match run(cmd, limits) {
        // An empty `ls-remote` means a repository with no commits, which counts as missing.
        Ran::Done {
            ok: true, stdout, ..
        } if !stdout.trim().is_empty() => json!({
            "found": true,
            "owner": owner,
            "repo": repo,
            "root": root.to_string_lossy(),
            "kept": kept,
        }),
        Ran::Done { ok: true, .. } => failed("missing"),
        Ran::Done { stderr, .. } => failed(why_failed(&stderr)),
        Ran::NoGit => failed("git"),
        Ran::Slow | Ran::Large => failed("offline"),
    })
}

/// Removes what clones left that never came to their end, such as when the app was closed meanwhile.
fn clear_partial(parent: &Path, mark: &str) {
    for entry in std::fs::read_dir(parent).into_iter().flatten().flatten() {
        if entry.file_name().to_string_lossy().starts_with(mark) {
            let _ = std::fs::remove_dir_all(entry.path());
        }
    }
}

/// Handles `project.clone`. It clones the repository into Gaia's data folder, or updates the copy already there, and
/// tells how far it is with a share from 0 to 1 that never falls.
///
/// A clone keeps every commit and tree but fetches file contents only for what it checks out (`--filter=blob:none`).
/// It is never shallow. The project ID is the root commit and the history's facts need the first commit, so a shallow
/// copy's root commit would change on every fetch, which changes the project ID and loses Jev's held answers.
pub fn clone(address: &str, tell: &mut dyn FnMut(f64)) -> Result<Value, String> {
    let Some((owner, repo)) = parse_address(address) else {
        return Ok(json!({ "cloned": false, "why": "address" }));
    };
    let root = folder_in(&crate::store::data_dir()?, &owner, &repo);
    let url = url_of(&owner, &repo);
    let cloned = |fetched: bool| {
        json!({
            "cloned": true,
            "owner": owner,
            "repo": repo,
            "root": root.to_string_lossy(),
            "fetched": fetched,
        })
    };

    let until = after(CLONE_SECONDS);
    let mut most = 0.0;
    let mut tell = |share: f64| {
        if share > most {
            most = share;
            tell(share);
        }
    };

    // Updates a copy that is already here. If the fetch or the reset fails, the copy opens as it was.
    if root.join(".git").is_dir() {
        let mut fetch = git();
        fetch.arg("-C").arg(&root).args([
            "fetch",
            "--filter=blob:none",
            "--no-tags",
            "--progress",
            "origin",
            "HEAD",
        ]);
        let limits = Limits {
            until,
            watch: Some(&root),
            input: None,
            heard: &mut |said| tell(downloaded(said) * HISTORY),
        };
        if let Ran::Done { ok: true, .. } = run(fetch, limits)
            && let Ran::Done { ok: true, .. } = check_out(&root, "FETCH_HEAD", until, &mut tell)
        {
            return Ok(cloned(true));
        }
        return Ok(cloned(false));
    }

    // A fresh clone goes to a `.partial-<pid>` folder beside its folder and is renamed into place once it completes.
    let parent = root.parent().ok_or("A clone's folder has no parent.")?;
    std::fs::create_dir_all(parent)
        .map_err(|e| format!("Could not make {}: {e}", parent.display()))?;
    let name = root
        .file_name()
        .map_or_else(String::new, |n| n.to_string_lossy().into_owned());
    let mark = format!("{name}.partial-");
    clear_partial(parent, &mark);
    let partial = parent.join(format!("{mark}{}", std::process::id()));
    let mut cmd = git();
    cmd.args([
        "clone",
        "--filter=blob:none",
        "--no-tags",
        "--single-branch",
        "--no-recurse-submodules",
        "--template=",
        "--no-checkout",
        "--progress",
        "-c",
        "core.symlinks=false",
    ])
    .arg(&url)
    .arg(&partial);
    let limits = Limits {
        until,
        watch: Some(&partial),
        input: None,
        heard: &mut |said| tell(downloaded(said) * HISTORY),
    };
    let ran = match run(cmd, limits) {
        Ran::Done { ok: true, .. } => check_out(&partial, "HEAD", until, &mut tell),
        ended => ended,
    };
    let why = match ran {
        Ran::Done { ok: true, .. } => {
            if root.exists() {
                std::fs::remove_dir_all(&root)
                    .map_err(|e| format!("Could not clear {}: {e}", root.display()))?;
            }
            std::fs::rename(&partial, &root).map_err(|e| {
                let _ = std::fs::remove_dir_all(&partial);
                format!("Could not move the clone into {}: {e}", root.display())
            })?;
            return Ok(cloned(false));
        }
        Ran::Done { stderr, .. } => why_failed(&stderr),
        Ran::NoGit => "git",
        Ran::Slow => "slow",
        Ran::Large => "large",
    };
    let _ = std::fs::remove_dir_all(&partial);
    // `remove_dir` removes the owner's folder only when it is empty.
    let _ = std::fs::remove_dir(parent);
    Ok(json!({ "cloned": false, "why": why }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_failure_is_told_by_what_git_said() {
        for (said, why) in [
            (
                "xcode-select: note: No developer tools were found, requesting install.",
                "git",
            ),
            ("fatal: write error: No space left on device", "room"),
            (
                "remote: Repository not found.\nfatal: repository 'x' not found",
                "missing",
            ),
            (
                "fatal: unable to access 'x': Could not resolve host: github.com",
                "offline",
            ),
        ] {
            assert_eq!(why_failed(said), why, "{said}");
        }
    }

    #[test]
    fn only_github_repository_addresses_are_accepted() {
        assert_eq!(
            parse_address("https://github.com/rust-lang/rust.git"),
            Some(("rust-lang".to_string(), "rust".to_string()))
        );
        // Another host, another protocol, credentials or a path that could leave the clones folder.
        let hostile = [
            "http://github.com/a/b",
            "https://gitlab.com/a/b",
            "https://github.com.evil.example/a/b",
            "https://github.com@evil.example/a/b",
            "https://user:pw@github.com/a/b",
            "https://github.com:443/a/b",
            "git@github.com:a/b.git",
            "ssh://git@github.com/a/b",
            "git://github.com/a/b",
            "file:///etc/passwd",
            "https://github.com/a/..",
            "https://github.com/../b",
            "https://github.com/a/b%2Fc",
            "https://github.com/a\\b/c",
            "https://github.com/a/b\nhttps://github.com/c/d",
            "https://github.com/-a/b",
        ];
        for text in hostile {
            assert_eq!(parse_address(text), None, "{text:?} should be refused");
        }
        // Both methods that reach GitHub refuse an address before they run git.
        assert_eq!(
            locate("https://gitlab.com/a/b").unwrap(),
            json!({ "found": false, "why": "address" })
        );
        assert_eq!(
            clone("git@github.com:a/b.git", &mut |_| {}).unwrap(),
            json!({ "cloned": false, "why": "address" })
        );
    }
}
