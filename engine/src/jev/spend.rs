//! Keeps what Jev costs a project within a limit. A project's `Ledger` is a
//! small file of its own beside its store, with one entry for each lot of
//! requests. The most that a lot can cost is written down before it is sent,
//! and replaced by what it really cost once it is answered. A crash in between
//! leaves the sum too high, never too low.

use super::client::{self, Limits, Lot, Stop, USD_PER_MILLION_INPUT, unsent};
use super::now;
use super::tokens::tokens;
use crate::store;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::fs::File;
use std::time::{Duration, Instant};

/// Jev bills at most 1.03 tokens for each estimated one (`runner::BUDGET`).
const MARGIN: f64 = 1.05;

/// What a caller allows Jev to cost and to take. `JevTerms` in `packages/schema/src/engine.ts` says the same.
#[derive(Clone, Deserialize)]
pub struct Terms {
    usd: f64,
    /// Only what was sent from this moment on counts, in seconds since 1970.
    since: u64,
    /// It has to be over after so many milliseconds.
    ms: u64,
}

#[derive(Serialize, Deserialize)]
struct Entry {
    at: u64,
    usd: f64,
}

#[derive(Serialize, Deserialize)]
struct Ledger {
    /// How many times more than expected the dearest request cost, at least 1, so a higher price is reckoned with from the second lot on.
    dearer: f64,
    lots: Vec<Entry>,
}

/// A project's ledger, and the most it may come to.
struct Purse {
    /// Held until the purse is dropped, so two Gaias never spend the same dollar.
    _lock: File,
    project: String,
    terms: Terms,
    ledger: Ledger,
}

impl Purse {
    fn open(project: &str, terms: Terms) -> Result<Purse, String> {
        let lock = store::lock_ledger(project)?;
        let ledger = match store::read_ledger(project)? {
            Some(value) => serde_json::from_value(value)
                .map_err(|e| format!("What {project} has spent can't be read: {e}"))?,
            None => Ledger {
                dearer: 1.0,
                lots: Vec::new(),
            },
        };
        Ok(Purse {
            _lock: lock,
            project: project.to_string(),
            terms,
            ledger,
        })
    }

    /// What counts toward the limit so far.
    fn spent(&self) -> f64 {
        let lots = self.ledger.lots.iter();
        lots.filter(|lot| lot.at >= self.terms.since)
            .map(|lot| lot.usd)
            .sum()
    }

    /// Sets aside the most that `requests` can cost, from the first one on as
    /// far as the limit goes, and returns that for each request it allows.
    fn reserve(&mut self, requests: &[Value]) -> Result<Vec<f64>, String> {
        let mut sum = self.spent();
        let each: Vec<f64> = requests
            .iter()
            .map(|request| most_for(request) * self.ledger.dearer)
            .take_while(|usd| {
                sum += usd;
                sum <= self.terms.usd
            })
            .collect();
        if !each.is_empty() {
            self.ledger.lots.push(Entry {
                at: now(),
                usd: each.iter().sum(),
            });
            self.keep()?;
        }
        Ok(each)
    }

    /// Replaces what `reserve` set aside last by what the answers cost. A request
    /// that failed cost nothing, unless nobody knows what became of it.
    fn settle(&mut self, reserved: &[f64], answers: &[Value]) -> Result<(), String> {
        if reserved.is_empty() {
            return Ok(());
        }
        let dearer = self.ledger.dearer;
        let mut billed = 0.0;
        for (answer, most) in answers.iter().zip(reserved) {
            if answer.get("unknownCost").is_some() {
                billed += most;
            }
            if answer.get("error").is_some() {
                continue;
            }
            // An answer that names no price is taken to have cost the most.
            let usd = answer["costUsd"]
                .as_f64()
                .filter(|usd| *usd > 0.0)
                .unwrap_or(*most);
            billed += usd;
            self.ledger.dearer = self.ledger.dearer.max(usd / most * dearer);
        }
        if let Some(lot) = self.ledger.lots.last_mut() {
            lot.usd = billed;
        }
        self.keep()
    }

    fn keep(&self) -> Result<(), String> {
        let value = serde_json::to_value(&self.ledger).map_err(|e| e.to_string())?;
        store::write_ledger(&self.project, &value)
    }
}

/// Sends as many of `requests` as the terms allow, from the first one on, and
/// returns them with what the project has spent. It fails when nothing can be
/// sent or written down.
pub fn send_within(
    project: &str,
    mut requests: Vec<Value>,
    concurrency: usize,
    terms: Terms,
) -> Result<(Lot, f64), String> {
    let until = Instant::now() + Duration::from_millis(terms.ms);
    let mut purse = Purse::open(project, terms)?;
    if requests.is_empty() {
        return Ok((Lot::default(), purse.spent()));
    }
    let access = client::access()?;
    let reserved = purse.reserve(&requests)?;
    let over = requests.split_off(reserved.len());
    let limits = Limits {
        until,
        spare: purse.terms.usd - purse.spent(),
        most: reserved.clone(),
    };
    let mut lot = client::send_all(access, requests, concurrency, Some(limits))?;
    purse.settle(&reserved, &lot.answers)?;
    if !over.is_empty() {
        lot.stopped = lot.stopped.or(Some(Stop::Cost));
        lot.answers.extend(over.iter().map(|_| unsent()));
    }
    Ok((lot, purse.spent()))
}

/// The most a request can cost, in US dollars.
pub fn most_for(request: &Value) -> f64 {
    let text = request.to_string();
    // `tokens` takes four letters for a token, but one letter of Chinese or Japanese can be a token of its own.
    let wide = text.chars().filter(|c| !c.is_ascii() && c.is_alphabetic());
    let estimated = u32::try_from(tokens(&text) + wide.count()).unwrap_or(u32::MAX);
    f64::from(estimated) * MARGIN * USD_PER_MILLION_INPUT / 1e6
}
