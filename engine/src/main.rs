//! The gaia-engine binary. `--version` prints its version. `rpc` serves the
//! engine protocol over stdin and stdout until stdin closes.

mod clone;
mod graph;
mod jev;
mod rpc;
mod store;

use std::io::{self, BufRead, Write};
use std::process::ExitCode;

pub const VERSION: &str = env!("CARGO_PKG_VERSION");

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match args.first().map(String::as_str) {
        Some("--version") => {
            println!("gaia-engine {VERSION}");
            ExitCode::SUCCESS
        }
        Some("rpc") => match serve(io::stdin().lock(), io::stdout().lock()) {
            Ok(()) => ExitCode::SUCCESS,
            Err(error) => {
                eprintln!("gaia-engine: {error}");
                ExitCode::FAILURE
            }
        },
        _ => {
            eprintln!("usage: gaia-engine --version | gaia-engine rpc");
            ExitCode::from(2)
        }
    }
}

/// A response as one line for every reader. JSON may hold the separators
/// U+2028 and U+2029 as they are, but the app reads lines with Node's
/// `readline`, which ends a line at each of them.
fn on_one_line(response: &serde_json::Value) -> String {
    response
        .to_string()
        .replace('\u{2028}', "\\u2028")
        .replace('\u{2029}', "\\u2029")
}

/// Reads one JSON-RPC request per input line and writes one response per
/// output line, after the notes that a method may write while it works.
fn serve(input: impl BufRead, mut output: impl Write) -> io::Result<()> {
    for line in input.lines() {
        let line = line?;
        if line.trim().is_empty() {
            continue;
        }
        let mut write = |message: &serde_json::Value| {
            writeln!(output, "{}", on_one_line(message)).and_then(|()| output.flush())
        };
        // Nobody misses a note. If the reader is gone, writing the response fails too.
        let response = rpc::handle(&line, &mut |note| drop(write(note)));
        write(&response)?;
    }
    Ok(())
}
