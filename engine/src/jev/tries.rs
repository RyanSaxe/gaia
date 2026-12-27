//! Remembers what Jev was asked in vain, so that nothing is asked forever. An
//! answer that never came or can't be used may have cost as much as a good one.
//! Each try is written down before the question goes out and forgotten when a
//! usable answer is there. So a Gaia that ends in the middle every time stops
//! asking as well.

use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::BTreeMap;

/// How many seconds pass before each further try: one at once, one after an
/// hour, one after a day and one after a month. Then it is over.
const WAITS: [u64; 4] = [0, 3_600, 86_400, 30 * 86_400];

#[derive(Clone, Serialize, Deserialize)]
struct Tried {
    times: usize,
    at: u64,
}

/// The tries of a project by what was asked: a request's hash, or a question's key.
#[derive(Default, Serialize, Deserialize)]
#[serde(transparent)]
pub struct Tries(BTreeMap<String, Tried>);

/// What one request asks: one thing as a whole, or a key for each question by its ID.
pub enum Asks {
    Whole(String),
    Each(BTreeMap<String, String>),
}

/// A request with what it asks.
pub struct Asked {
    pub request: Value,
    pub asks: Asks,
}

/// Whether an answer is one of those that its question offers.
pub fn is_usable(question: &Value, answer: &Value) -> bool {
    if answer["type"] != question["type"] {
        return false;
    }
    match question["type"].as_str() {
        Some("choice") => {
            let offered = question["criteria"].as_object();
            let said = answer["probabilities"].as_object();
            let (Some(offered), Some(said)) = (offered, said) else {
                return false;
            };
            let is_sound = |(option, p): (&String, &Value)| {
                offered.contains_key(option) && p.as_f64().is_some_and(|p| p >= 0.0)
            };
            said.iter().all(is_sound) && said.values().any(|p| p.as_f64() > Some(0.0))
        }
        Some("score") => answer["score"].is_number(),
        _ => true,
    }
}

impl Tries {
    /// Whether something may be asked now.
    pub fn may(&self, key: &str, now: u64) -> bool {
        self.0.get(key).is_none_or(|tried| {
            WAITS
                .get(tried.times - 1)
                .is_some_and(|wait| now >= tried.at + wait)
        })
    }

    /// The request without the questions that may not be asked now, or None when none is left.
    pub fn allowed(&self, asked: &Asked, now: u64) -> Option<Value> {
        let keys = match &asked.asks {
            Asks::Whole(key) => return self.may(key, now).then(|| asked.request.clone()),
            Asks::Each(keys) => keys,
        };
        let mut request = asked.request.clone();
        let questions = request["questions"].as_object_mut()?;
        questions.retain(|id, _| keys.get(id).is_none_or(|key| self.may(key, now)));
        (!questions.is_empty()).then_some(request)
    }

    /// Writes down that a request goes out.
    pub fn begin(&mut self, asked: &Asked, request: &Value, now: u64) {
        for key in keys_in(asked, request) {
            let tried = self
                .0
                .entry(key.clone())
                .or_insert(Tried { times: 0, at: 0 });
            tried.times += 1;
            tried.at = now;
        }
    }

    /// Forgets what has a usable answer. A request that Jev never worked on wasn't a try.
    pub fn end(&mut self, asked: &Asked, request: &Value, answer: &Value) {
        let is_untried = answer.get("unsent").is_some() || answer.get("untried").is_some();
        let has_failed = answer.get("error").is_some();
        for key in keys_in(asked, request) {
            if is_untried {
                self.take_back(key);
            } else if !has_failed && is_answered(asked, key, request, answer) {
                self.0.remove(key);
            }
        }
    }

    fn take_back(&mut self, key: &str) {
        match self.0.get_mut(key) {
            Some(tried) if tried.times > 1 => tried.times -= 1,
            _ => {
                self.0.remove(key);
            }
        }
    }
}

/// Whether what `key` stands for has a usable answer.
fn is_answered(asked: &Asked, key: &str, request: &Value, answer: &Value) -> bool {
    let is_good = |id: &str| is_usable(&request["questions"][id], &answer["answers"][id]);
    let Asks::Each(keys) = &asked.asks else {
        // One good answer is enough. The few others of a file or folder stay open for good.
        let mut ids = request["questions"].as_object().into_iter().flatten();
        return ids.any(|(id, _)| is_good(id));
    };
    keys.iter()
        .filter(|(_, own)| *own == key)
        .all(|(id, _)| is_good(id))
}

/// The keys of what a request really asks.
fn keys_in<'a>(asked: &'a Asked, request: &Value) -> Vec<&'a String> {
    match &asked.asks {
        Asks::Whole(key) => vec![key],
        Asks::Each(keys) => keys
            .iter()
            .filter(|(id, _)| request["questions"].get(id.as_str()).is_some())
            .map(|(_, key)| key)
            .collect(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn what_is_asked_in_vain_is_asked_five_times_over_a_month_and_then_never_again() {
        let mut tries = Tries::default();
        let asked = Asked {
            request: json!({}),
            asks: Asks::Whole("a".into()),
        };
        let failed = json!({ "error": "nothing came" });
        let mut times = Vec::new();
        // A look every minute for two months.
        for now in (0..60 * 86_400).step_by(60) {
            let Some(request) = tries.allowed(&asked, now) else {
                continue;
            };
            tries.begin(&asked, &request, now);
            tries.end(&asked, &request, &failed);
            times.push(now);
        }
        assert_eq!(times.len(), 5);
        assert_eq!(times[1], 60);
        assert!(times[4] > 30 * 86_400);
    }

    #[test]
    fn only_the_questions_without_a_usable_answer_wait() {
        let mut tries = Tries::default();
        let choice =
            json!({ "type": "choice", "instructions": "", "criteria": { "x": "", "y": "" } });
        let asked = Asked {
            request: json!({ "questions": { "q1": choice, "q2": choice, "q3": choice } }),
            asks: Asks::Each(
                [("q1", "k1"), ("q2", "k2"), ("q3", "k3")]
                    .map(|(id, key)| (id.to_string(), key.to_string()))
                    .into(),
            ),
        };
        let answer = json!({ "answers": {
            "q1": { "type": "choice", "probabilities": { "x": 1.0 } },
            "q2": { "type": "choice", "probabilities": { "castle": 1.0 } },
            "q3": { "probabilities": { "x": 1.0 } },
        } });
        for now in [0, 1] {
            let request = tries.allowed(&asked, now).unwrap();
            tries.begin(&asked, &request, now);
            tries.end(&asked, &request, &answer);
        }
        let left = tries.allowed(&asked, 2).unwrap();
        let ids: Vec<&String> = left["questions"].as_object().unwrap().keys().collect();
        assert_eq!(ids, ["q1"]);
    }

    #[test]
    fn a_request_that_jev_never_worked_on_was_no_try() {
        let mut tries = Tries::default();
        let asked = Asked {
            request: json!({}),
            asks: Asks::Whole("a".into()),
        };
        for now in 0..100 {
            let request = tries.allowed(&asked, now).unwrap();
            tries.begin(&asked, &request, now);
            tries.end(
                &asked,
                &request,
                &json!({ "error": "busy", "untried": true }),
            );
        }
    }
}
