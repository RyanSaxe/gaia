//! Jev, the model that answers Gaia's questions about code. `client.rs` sends
//! requests to `OpenRouter`. `runner.rs` chooses which questions to send about the
//! code graph, and when, using the calls in `calls.rs` and the understanding
//! pass's calls in `axes.rs`.

mod axes;
mod calls;
pub mod client;
mod hold;
pub mod runner;
mod spend;
pub mod tokens;
mod tries;

pub use client::{batch, dry_run, has_key, live};
pub use spend::{Terms, send_within, tries_of};
pub use tries::{Asked, Asks};

/// The time in seconds since 1970.
fn now() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_secs())
}
