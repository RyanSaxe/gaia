# Connecting Jev

Jev judges code and chooses the world's components through OpenRouter. A new
world needs your OpenRouter key. The showcase uses bundled answers and opens
without one.

## Configure the key

### In the desktop app

Choose **File > OpenRouter Key…** (`Cmd+,` on macOS, `Ctrl+,` on Windows and
Linux) and paste your OpenRouter key. Gaia encrypts it with Electron's
`safeStorage`, writes it to `<userData>/jev-key.enc` (mode `0600`), restarts the
engine with `GAIA_JEV=live`, and never returns the plaintext key to the page.
Choose **Clear key** in the same dialog to remove it.

### From the environment

You can also set `OPENROUTER_API_KEY` in the environment before starting Gaia;
an explicit environment variable always takes precedence over a saved key. In
Bash, read it without putting it in shell history:

```sh
read -rs -p "OpenRouter key: " OPENROUTER_API_KEY
export OPENROUTER_API_KEY
```

In Zsh, use `read -rs "OPENROUTER_API_KEY?OpenRouter key: "` in place of the
first line. In PowerShell:

```powershell
$secure = Read-Host "OpenRouter key" -AsSecureString
$pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
$env:OPENROUTER_API_KEY = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
```

Set `GAIA_JEV` to `live`, then run `pnpm dev`. In PowerShell, set it with
`$env:GAIA_JEV = "live"`. In Bash or Zsh, use `export GAIA_JEV=live`.

The Rust engine reads the key and passes it to curl on stdin. The key never
crosses the engine's JSON-RPC protocol and never appears in request logs or
command-line arguments. Clearing the variable removes it from that shell's
environment.

## Cost and consent

The [README](../../README.md#get-started) gives rough costs for first openings
and updates. Gaia estimates request cost before sending, prints usage in the
terminal and reuses saved answers when requests are unchanged. Composing the
world's things depends on Jev's first answers, so the estimate prices it at
about two requests for each thing in the world. Estimates are approximate. The
connector's rate and token estimate are defined in
[`engine/src/jev/client.rs`](../../engine/src/jev/client.rs).

There is no default spend limit. To set one, close Gaia and set the
`settings.jev-spend-limit` entry in `<userData>/projects/app/store.json`:

```json
{"settings":{"jev-spend-limit":{"usd":0.25}}}
```

Preserve other entries when editing an existing store. If a world's estimate
exceeds the limit, the waiting screen asks **Go ahead** or **Not now**.
**Not now** leaves the world unopened, and opening it again asks again.

The painted world (`GAIA_WORLD=painted`) doesn't use this limit and never stops
to ask. The first visit costs about 20 cents for a project of 100 files and
about a dollar for one of 500. Choose **File > OpenRouter Key…** while a project
is open to read what it has cost and to set a limit for it. With a limit, Gaia
spends no more than that on the project in a calendar month and builds the world
with what is answered by then. A new limit holds at once.

When your OpenRouter credit runs out, Gaia stops asking and keeps every answer.
The same dialog tells you so. Add credit at
[openrouter.ai/settings/credits](https://openrouter.ai/settings/credits), and
Gaia goes on by itself within an hour, or at once when you open the project
again.

After the first visit, Jev is asked about a file again only when that file
changes, and about a folder only when what it holds changes. A new README or an
edit somewhere else has nothing judged again. While you are in a world, Gaia
asks about your commits as they come, and waits longer between two askings the
more it has asked within a day. What Jev doesn't answer is tried again at once,
after an hour, a day and a month, and then no more.

The engine's understanding requests include source code and neighboring
signatures. World design requests use derived facts and descriptions. See
[the two Jev paths](../concepts/architecture.md#the-two-jev-paths) for their
boundaries.

## Saved answers

The app uses Electron's per-user data folder:

| Platform | `userData` |
| --- | --- |
| Linux | `${XDG_CONFIG_HOME:-~/.config}/Gaia` |
| Windows | `%APPDATA%\Gaia` |
| macOS | `~/Library/Application Support/Gaia` |

`GAIA_DATA_DIR` overrides the store directory. Each project's answers live in
`projects/<project>/store.json`. A Git project's ID comes from its root commit.
On Linux, the engine's command-line fallback directory can differ from
Electron's, so set `GAIA_DATA_DIR` when tools and the app share a store.

To forget a project's answers, remove only that project's directory. The `app`
project holds application settings and recent worlds. Bundled fixture answers
are separate from these stores.

Without live access or a key, Gaia can open a world if all its answers are
already saved. If an answer is missing, failed or invalid, the world stays
unopened, and Gaia explains why and offers a retry. Gaia never substitutes
invented judgments.

## Local development

To exercise the connector without sending code to OpenRouter, use the local
stand-in for OpenRouter's Decisions API. Start it in one terminal:

```sh
pnpm openrouter-stand-in --port 8787
```

In another terminal, set `GAIA_JEV=live`,
`GAIA_JEV_ENDPOINT=http://127.0.0.1:8787/api/alpha/decisions`, and
`GAIA_DATA_DIR` to a temporary directory, then run `pnpm dev`.

`GAIA_JEV_ENDPOINT` accepts loopback addresses only. The engine sends a
placeholder key to the stand-in and does not read `OPENROUTER_API_KEY` for it.
Keep the trial store apart from real saved answers.
