//! Sends typed requests through `OpenRouter`'s Decisions API when
//! `GAIA_JEV=live`. The key comes from `OPENROUTER_API_KEY` and reaches curl
//! only through stdin, never through command-line arguments or the engine's
//! JSON-RPC protocol. `endpoint` keeps the key from going anywhere but
//! `OpenRouter`.

use serde::Serialize;
use serde_json::{Value, json};
use std::io::Write;
use std::process::{Command, Stdio};
use std::sync::Mutex;
use std::time::{Duration, Instant};

pub const ENDPOINT: &str = "https://openrouter.ai/api/alpha/decisions";
/// USD per million input tokens for typesafe/jev-1.13. Output tokens are free.
/// From `OpenRouter`'s model page on 2026-10-06.
pub const USD_PER_MILLION_INPUT: f64 = 0.042;
/// Maximum concurrent requests. The runner reduces concurrency on overload.
pub const CONCURRENCY: usize = 64;
/// `OpenRouter`'s own example request is 858 bytes of JSON billed as 476 input
/// tokens, so Jev bills about 1.8 (9/5) bytes per token. `price` uses it as an
/// estimate until a live run reports `usage.input_tokens`.
const BYTES_PER_TOKEN_NUM: u64 = 9;
const BYTES_PER_TOKEN_DEN: u64 = 5;
/// The key a local stand-in for `OpenRouter` receives in place of the person's.
pub const LOCAL_KEY: &str = "local-stand-in";

/// True when the person turned live Jev calls on for this engine.
pub fn live() -> bool {
    std::env::var("GAIA_JEV").is_ok_and(|v| v == "live")
}

/// Where requests go: `OpenRouter`, or a local stand-in for it that only tests use.
enum Endpoint {
    OpenRouter,
    Local(String),
}

impl Endpoint {
    fn url(&self) -> &str {
        match self {
            Endpoint::OpenRouter => ENDPOINT,
            Endpoint::Local(url) => url,
        }
    }
}

/// `OpenRouter`, unless `GAIA_JEV_ENDPOINT` names a loopback address, which tests
/// set for a local stand-in. Any other address is an error. A local endpoint
/// gets `LOCAL_KEY` and the configured key is never read, so the person's key
/// only goes to `OpenRouter`.
fn endpoint() -> Result<Endpoint, String> {
    match std::env::var("GAIA_JEV_ENDPOINT") {
        Err(_) => Ok(Endpoint::OpenRouter),
        Ok(url) if is_loopback(&url) => Ok(Endpoint::Local(url)),
        Ok(url) => Err(format!(
            "GAIA_JEV_ENDPOINT is only for a local stand-in of OpenRouter, at http://127.0.0.1:<port>/…; {url} is not one."
        )),
    }
}

fn is_loopback(url: &str) -> bool {
    ["http://127.0.0.1:", "http://localhost:", "http://[::1]:"]
        .iter()
        .any(|prefix| url.starts_with(prefix))
}

/// Whether a nonempty `OpenRouter` key is configured. A local stand-in needs no key.
pub fn has_key() -> bool {
    match endpoint() {
        Ok(Endpoint::Local(_)) => true,
        Ok(Endpoint::OpenRouter) => {
            std::env::var("OPENROUTER_API_KEY").is_ok_and(|key| !key.trim().is_empty())
        }
        Err(_) => false,
    }
}

/// One request's body exactly as it would be posted, and its estimated cost.
pub fn price(request: &Value) -> (String, u64, f64) {
    let body = request.to_string();
    let bytes = u64::try_from(body.len()).unwrap_or(u64::MAX);
    let tokens = bytes
        .saturating_mul(BYTES_PER_TOKEN_DEN)
        .div_ceil(BYTES_PER_TOKEN_NUM);
    let tokens_f64 = f64::from(u32::try_from(tokens).unwrap_or(u32::MAX));
    (body, tokens, tokens_f64 * USD_PER_MILLION_INPUT / 1e6)
}

/// What a batch would send: its endpoint, each body's size and tokens, and the totals.
/// It needs no network or key.
pub fn dry_run(requests: &[Value]) -> Value {
    let priced: Vec<(String, u64, f64)> = requests.iter().map(price).collect();
    json!({
        "endpoint": endpoint().map_or(ENDPOINT.to_string(), |e| e.url().to_string()),
        "requests": requests.len(),
        "questions": requests.iter().map(|r| r["questions"].as_object().map_or(0, serde_json::Map::len)).sum::<usize>(),
        "bytes": priced.iter().map(|p| p.0.len()).sum::<usize>(),
        "estimatedTokens": priced.iter().map(|p| p.1).sum::<u64>(),
        "estimatedUsd": priced.iter().map(|p| p.2).sum::<f64>(),
        "mostUsd": requests.iter().map(super::spend::most_for).sum::<f64>(),
        "usdPerMillionInputTokens": USD_PER_MILLION_INPUT,
        "concurrency": CONCURRENCY,
        "live": live(),
    })
}

fn key(endpoint: &Endpoint) -> Result<String, String> {
    if let Endpoint::Local(_) = endpoint {
        return Ok(LOCAL_KEY.to_string());
    }
    std::env::var("OPENROUTER_API_KEY")
        .map(|key| key.trim().to_string())
        .map_err(|_| "Set OPENROUTER_API_KEY before starting Gaia.".into())
        .and_then(|key| {
            if key.is_empty() {
                Err("OPENROUTER_API_KEY is empty.".into())
            } else {
                Ok(key)
            }
        })
}

/// Why one request failed, after curl's own retries.
enum Why {
    /// Jev returned 429 or 503.
    Overloaded,
    /// No answer came at all.
    Offline,
    /// `OpenRouter` takes no request with this key.
    Refused,
    /// There is no credit left at `OpenRouter`.
    Credit,
    Other,
}

struct Failure {
    why: Why,
    message: String,
    /// Whether the request went out and nothing is known of it since, so it may have been billed.
    unknown_cost: bool,
}

impl Failure {
    fn other(message: String) -> Failure {
        Failure {
            why: Why::Other,
            message,
            unknown_cost: false,
        }
    }

    fn into_answer(self) -> Value {
        let mut answer = json!({ "error": self.message });
        if self.unknown_cost {
            answer["unknownCost"] = json!(true);
        } else if !matches!(self.why, Why::Other) {
            answer["untried"] = json!(true);
        }
        answer
    }
}

/// Where requests go, and the key they go with.
pub struct Access {
    url: String,
    key: String,
}

/// Fails when nothing can be sent.
pub fn access() -> Result<Access, String> {
    if !live() {
        return Err(
            "Jev is off: the engine sends nothing until it runs with GAIA_JEV=live.".into(),
        );
    }
    let endpoint = endpoint()?;
    Ok(Access {
        key: key(&endpoint)?,
        url: endpoint.url().to_string(),
    })
}

/// How long curl gives one try, and how often it tries again.
struct Patience {
    time: Duration,
    retries: u32,
}

impl Patience {
    const PATIENT: Patience = Patience {
        time: Duration::from_secs(90),
        retries: 2,
    };

    /// For a person who waits until a moment, or None when it is too late to
    /// send anything. 99 of 100 answers come within a second. curl would also
    /// send again what timed out, and both could be billed.
    fn until(moment: Instant) -> Option<Patience> {
        let left = moment.saturating_duration_since(Instant::now());
        (left > Duration::from_secs(1)).then(|| Patience {
            time: left.min(Duration::from_secs(20)),
            retries: 0,
        })
    }
}

/// How long a person's request waits before it goes to an overloaded Jev again.
const BREATH: Duration = Duration::from_secs(1);

/// Posts one request with curl, passing credentials and body on stdin to
/// avoid exposing them in arguments or exceeding command-line limits. curl
/// retries a timeout, 429 or 5xx.
fn send(
    Access { url, key }: &Access,
    patience: &Patience,
    request: &Value,
) -> Result<Value, Failure> {
    let started = Instant::now();
    let mut child = Command::new("curl")
        .env_remove("OPENROUTER_API_KEY")
        .args([
            "-sS",
            "--fail-with-body",
            "--connect-timeout",
            "10",
            "--max-time",
            &format!("{:.3}", patience.time.as_secs_f64()),
            "--retry",
            &patience.retries.to_string(),
            "--write-out",
            "\n%{size_upload} %{http_code}",
            "-X",
            "POST",
            url,
            "-H",
            "Content-Type: application/json",
            "--config",
            "-",
        ])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| Failure::other(format!("Could not start curl: {e}")))?;
    // Quote config values so curl preserves the JSON body's quotes and backslashes.
    let config = format!(
        "header = {}\ndata-binary = {}\n",
        json!(format!("Authorization: Bearer {key}")),
        json!(request.to_string())
    );
    child
        .stdin
        .take()
        .ok_or_else(|| Failure::other("curl has no stdin".into()))?
        .write_all(config.as_bytes())
        .map_err(|e| Failure::other(format!("Could not hand curl the request: {e}")))?;
    let out = child
        .wait_with_output()
        .map_err(|e| Failure::other(format!("curl failed: {e}")))?;
    let text = String::from_utf8_lossy(&out.stdout);
    let (body_text, end) = text.rsplit_once('\n').unwrap_or((&text, ""));
    let (uploaded, status) = end.trim().rsplit_once(' ').unwrap_or(("0", end.trim()));
    let is_error = matches!(status.as_bytes().first(), Some(b'4' | b'5'));
    let failure = |message: String| Failure {
        why: match status {
            "429" | "503" => Why::Overloaded,
            "401" | "403" => Why::Refused,
            "402" => Why::Credit,
            "" | "000" => Why::Offline,
            _ => Why::Other,
        },
        // Only a server that reports an error is known to have done nothing for the request.
        unknown_cost: !is_error && uploaded != "0",
        // Whatever curl or a server says back, the key is not repeated.
        message: message.replace(key, "(the key)"),
    };
    let body: Value = serde_json::from_str(body_text).map_err(|_| {
        failure(format!(
            "Jev answered with no JSON: {}",
            String::from_utf8_lossy(&out.stderr)
        ))
    })?;
    if !out.status.success() {
        return Err(failure(format!("Jev refused the request: {body}")));
    }
    if !body["answers"].is_object() {
        return Err(failure(format!("Jev answered without answers: {body}")));
    }
    // The shape of `JevResponse` in packages/schema/src/jev.ts.
    Ok(json!({
        "answers": body["answers"],
        "model": body["model"],
        "costUsd": body["usage"]["cost"].as_f64().unwrap_or(0.0),
        "inputTokens": body["usage"]["input_tokens"].as_u64().unwrap_or(0),
        "ms": u64::try_from(started.elapsed().as_millis()).unwrap_or(u64::MAX),
    }))
}

/// Why a lot ended before all of it was sent.
#[derive(Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Stop {
    /// More would have passed the limit on what the project may cost.
    Cost,
    /// More would have taken longer than the caller waits.
    Time,
    Offline,
    Refused,
    Credit,
}

/// What became of a lot of requests.
#[derive(Default)]
pub struct Lot {
    /// A `JevResponse` for each request, in their order, or `{ "error": … }` for
    /// one that failed on its own, with `unsent` when it was never sent and
    /// `unknownCost` when it went out and nothing came back, and `untried` when
    /// Jev never worked on it, because he was busy, out of reach, refused the key or had no credit left.
    pub answers: Vec<Value>,
    /// Whether Jev reported overload for any of them.
    pub overloaded: bool,
    pub stopped: Option<Stop>,
}

/// The answer to a request that was not sent.
pub fn unsent() -> Value {
    json!({ "error": "Not sent.", "unsent": true })
}

/// What bounds a lot that a person waits for.
pub struct Limits {
    /// When it has to be over.
    pub until: Instant,
    /// The most that each request was expected to cost, in US dollars.
    pub most: Vec<f64>,
    /// How much more than all of that the lot may cost.
    pub spare: f64,
}

/// What the workers of a lot share.
struct Sending {
    access: Access,
    limits: Option<Limits>,
    /// The requests still to send, the first one last.
    jobs: Mutex<Vec<(usize, Value)>>,
    answers: Mutex<Vec<Value>>,
    tally: Mutex<Tally>,
}

#[derive(Default)]
struct Tally {
    answered: usize,
    /// What the answers cost beyond what was expected of them, in US dollars.
    excess: f64,
    overloaded: bool,
    /// Set by a failure that every other request will meet as well.
    hopeless: Option<Stop>,
    stopped: Option<Stop>,
}

impl Tally {
    /// Why no other request will be answered either. One lost connection says little, so a lot goes on once anything
    /// was answered. But credit that is used up in the middle doesn't come back.
    fn hopeless(&self) -> Option<Stop> {
        self.hopeless
            .filter(|why| self.answered == 0 || matches!(why, Stop::Credit))
    }
}

impl Sending {
    /// How long the next request may take, or why nothing more is sent.
    fn patience(&self, limits: &Limits) -> Result<Patience, Stop> {
        if let Ok(tally) = self.tally.lock() {
            if let Some(why) = tally.hopeless() {
                return Err(why);
            }
            if tally.excess > limits.spare {
                return Err(Stop::Cost);
            }
        }
        Patience::until(limits.until).ok_or(Stop::Time)
    }

    /// The next request with how long it may take, unless there is none or it is time to stop.
    fn next(&self) -> Option<(usize, Value, Patience)> {
        let mut jobs = self.jobs.lock().ok()?;
        let patience = match &self.limits {
            Some(limits) if !jobs.is_empty() => match self.patience(limits) {
                Ok(patience) => patience,
                Err(why) => {
                    self.tally.lock().ok()?.stopped = Some(why);
                    return None;
                }
            },
            _ => Patience::PATIENT,
        };
        let (i, request) = jobs.pop()?;
        Some((i, request, patience))
    }

    /// Sends a request. When a person waits, curl doesn't try again, so an overloaded Jev is asked once more here.
    fn ask(&self, request: &Value, patience: &Patience) -> Result<Value, Failure> {
        let answer = send(&self.access, patience, request);
        let is_overloaded = matches!(&answer, Err(f) if matches!(f.why, Why::Overloaded));
        let Some(limits) = self.limits.as_ref().filter(|_| is_overloaded) else {
            return answer;
        };
        std::thread::sleep(BREATH);
        match Patience::until(limits.until) {
            Some(patience) => send(&self.access, &patience, request),
            None => answer,
        }
    }

    fn work(&self) {
        while let Some((i, request, patience)) = self.next() {
            let answer = self.ask(&request, &patience);
            if let Ok(mut tally) = self.tally.lock() {
                match &answer {
                    Ok(answer) => {
                        tally.answered += 1;
                        if let Some(limits) = &self.limits {
                            let usd = answer["costUsd"].as_f64().unwrap_or(0.0);
                            tally.excess += (usd - limits.most[i]).max(0.0);
                        }
                    }
                    Err(failure) => match failure.why {
                        Why::Overloaded => tally.overloaded = true,
                        Why::Offline => tally.hopeless = Some(Stop::Offline),
                        Why::Refused => tally.hopeless = Some(Stop::Refused),
                        Why::Credit => tally.hopeless = Some(Stop::Credit),
                        Why::Other => {}
                    },
                }
            }
            if let Ok(mut answers) = self.answers.lock() {
                answers[i] = answer.unwrap_or_else(Failure::into_answer);
            }
        }
    }
}

/// Sends every request, `CONCURRENCY` at a time, and returns their answers
/// (`Lot::answers`). The whole batch fails only when nothing can be sent.
pub fn batch(requests: Vec<Value>) -> Result<Vec<Value>, String> {
    send_all(access()?, requests, CONCURRENCY, None).map(|lot| lot.answers)
}

/// Sends every request in their order, `concurrency` at a time. With limits, a
/// person is waiting: it is over by the moment they name, and also stops when
/// it costs more than expected or Jev can't be reached at all.
pub fn send_all(
    access: Access,
    requests: Vec<Value>,
    concurrency: usize,
    limits: Option<Limits>,
) -> Result<Lot, String> {
    let sending = Sending {
        access,
        limits,
        answers: Mutex::new(vec![unsent(); requests.len()]),
        jobs: Mutex::new(requests.into_iter().enumerate().rev().collect()),
        tally: Mutex::default(),
    };
    std::thread::scope(|threads| {
        for _ in 0..concurrency.max(1) {
            threads.spawn(|| sending.work());
        }
    });
    let answers = sending.answers.into_inner().map_err(|e| e.to_string())?;
    let tally = sending.tally.into_inner().map_err(|e| e.to_string())?;
    let nobody = tally.hopeless();
    Ok(Lot {
        answers,
        overloaded: tally.overloaded,
        stopped: tally.stopped.or(nobody),
    })
}
