# Development

Start with the [README](../../README.md) and
[Jev setup](../getting-started/connect-jev.md). The project uses Node 26, pnpm
10, Git and stable Rust from rustup. Install `curl` as well. The engine uses it
for OpenRouter requests and grammar downloads. `pnpm engine` selects rustup's
cargo through `tools/cargo-env.ts`.

## Run the app

`pnpm dev` builds the engine and starts Electron. Set `GAIA_JEV=live` and
`OPENROUTER_API_KEY` in your environment to judge a new codebase. Without live
access, Gaia can open bundled worlds or reuse a complete set of saved answers.

Set `GAIA_PROJECT` to a local project path to skip the start page, or to
`proving`, `showcase` or `showcase-fixed` for a bundled test world. Set
`GAIA_ENGINE` to use an engine binary at a different path.

Set `GAIA_WORLD=painted` to open a folder as the
[painted world](../concepts/architecture.md#the-painted-world), which is still
being made: one can walk through it, click to go somewhere, and read and search
the code, and it has no map yet. Name the folder in `GAIA_PROJECT` or choose it
with File > Open Folder. `GAIA_PROJECT=example` opens
[the example](../reference/showcase.md#the-example-of-the-painted-world), whose
world is built on the first visit. Without live access Gaia guesses what Jev has
not judged yet.

To test requests without spending money or sending code to OpenRouter, use the
local stand-in described in
[Jev setup](../getting-started/connect-jev.md#local-development).

## The standalone lab

```sh
pnpm lab:html
```

Open `dist/lab.html` in a browser. It bundles the renderer, fonts and world
fixtures into one offline page. It has no engine connection and opens the
[showcase](../reference/showcase.md) unless a query names another world. The
showcase opens from its saved Jev answers. If an answer is missing, the page
fails and names the request.

| Query | Use |
| --- | --- |
| `?world=proving` | Every supported visual feature, including ruin |
| `?world=showcase` | A small codebase with healthy and poor code, and the page's world when no query names one |
| `?world=showcase-fixed` | The same showcase with its broken module repaired |
| `?hour=22` | Pin the lighting to an hour |
| `?start` | Show the start page |
| `?sound=record` | Play nothing aloud, and keep what the person hears for `__lab.sound.render()` |

Queries can be combined, for example `?world=proving&hour=22`.

`pnpm lab:serve` rebuilds and serves the page on the machine's Tailscale IPv4
address. It listens on port 5180 by default. Set `LAB_PORT` to choose another
free port. Check for an existing server before starting one.

For scripted inspection, the page exposes `window.__lab`:

```js
__lab.hour(22)
__lab.terrain.tour()
__lab.terrain.tour("ruined bridge")
__lab.terrain.walk(0, 0, 90, 0)
__lab.terrain.calls()
__lab.sound.level()       // dBFS leaving the page, also in a muted window
__lab.sound.decoded()     // MB of decoded sound the page holds now
__lab.sound.record(true)  // with ?sound=record: keep a walk, then
__lab.sound.render({ music: "layers" })  // its sound as base64 WAV
```

[main.ts](../../app/renderer/main.ts) defines `window.__lab` and its top-level
hooks, such as `hour`. The `terrain`, `immersive` and `sound` hooks are defined
in [terrain/hooks.ts](../../app/renderer/terrain/hooks.ts),
[immersive/view.ts](../../app/renderer/immersive/view.ts) and
[sound/index.ts](../../app/renderer/sound/index.ts). Scripted Electron windows
call `webContents.setAudioMuted(true)`, so a run never plays through the
machine's speakers. [shots.ts](../../tools/shots.ts) is an example of driving
the page.

## Visual verification

Use the [proving ground](../reference/proving-ground.md) to inspect every
affected form at vitality 1, 0.65 and 0.3, by day and at night. Also open Gaia's
own checkout in the app to catch changes that only appear in a large
composition. After the first live open, the app keeps Jev's answers for it in
its own store.

| Command | Result |
| --- | --- |
| `pnpm shots` | Captures all proving-ground stops into `shots/` |
| `pnpm shots willow` | Captures stops matching the supplied word |
| `pnpm shots sky` | Captures the first stop under each of the sweep's skies |
| `pnpm brand` | Regenerates the app's brand images and macOS icon |

For changes to frame cost or walking detail, compare before and after on a quiet
machine with `pnpm probe`. Its Electron window stays hidden except during the
hitch walk. Leave the window uncovered while it shows.

| Probe | Measures |
| --- | --- |
| `pnpm probe drawn` | Frame time, draw calls and triangles by kind and pass |
| `pnpm probe steps` | Changes during walking with the wind frozen, failing on a pop |
| `pnpm probe hitch` | Frame times and stutters during a walk |
| `pnpm probe swap` | Transitions between full geometry and baked far forms, failing on a pop |
| `pnpm probe stress` | The proving ground with five times as many code trees |
| `pnpm probe paint` | Journal painting capture and rendering |

`--world showcase` or `--world proving` selects a world. Unless one is named,
the swap test runs in the showcase. `--spot` limits the stops, and `--dpr` sets
the pixel ratio. A probe fails on any WebGL error. A timing from a busy machine
is not a reliable baseline.

A pop is a step that changes more than the wind does in half a second, and
enough to see. The walk test steps the detail toward the woods with the wind's
clock frozen and compares each step's worst block with the wind's change along
the walk. The swap test draws one copy of each plant alone against the sky as it
changes form, and compares each step with the wind's change over the plant.
Either test fails the run on any pop. A change below its floor in
[`probe.ts`](../../tools/probe.ts) (`POP_FLOOR`, `SWAP_FLOOR`) is too small to
see and never counts.

## Components and fixtures

To add a primitive:

1. Declare it in `packages/primitives/src/` with pure geometry in `geometry/`.
   Fill every vitality channel and describe its closed parameters for Jev.
2. Add it to its family's list, such as `FLORA_PRIMITIVES` in `flora.ts`, which
   `library.ts` collects into `PRIMITIVES`. Shared contract tests cover
   determinism, parameter ranges, channel ranges, triangle budgets and vitality
   response.
3. The [proving ground](../reference/proving-ground.md) picks it up without
   extra work. The lab, the app and the tests build the proving ground from the
   plan in `tools/proving.ts`. Its sky, lands, buildings, landmarks, trails,
   trees, bushes, stones and flowers are sweeps of the parts Jev composes them
   from (`sweep` in [`@gaia/world`](../../packages/world/src/sweep.ts)). A new
   part therefore appears there with each of its options, at high, middle and
   low vitality. If the plan has no place the part needs, such as an area with
   running water, the build fails and names what is missing. Add a directory to
   the plan for it. A new part for trees, bushes, stones or flower drifts also
   needs words that give every option a feel, which `looks.test.ts` checks.
   Inspect the result in the app and in screenshots.
4. Add how the map draws the primitive, in `app/renderer/immersive/marks.ts` for
   a part of a building or landmark, or in
   `app/renderer/immersive/plant-marks.ts` for a part of a tree, bush, stone or
   flower drift. Their contract tests check every primitive in those roles.

The lab's fixture bundles live in `app/renderer/terrain/fixtures/`:

| Bundle | Source and regeneration |
| --- | --- |
| `proving*` | The made-up codebase planned in `tools/proving.ts`, with its sweeps. These files are not committed. The lab, the app and the tests generate its facts and judgments when they build ([`proving-ground.ts`](../../tools/proving-ground.ts)), and `pnpm proving` writes the same files. |
| `showcase*` | Source bundles, judged graphs and saved Jev answers for the [showcase](../reference/showcase.md). |

The repository keeps Jev's answers for the showcase only. To count the requests
and cost of composing another project's world, such as Gaia's own, use three
tools. `GAIA_DATA_DIR=dir pnpm graph-snapshot [root]` writes the project's
judged graph from the answers in an app store. `pnpm jev-world` judges and
composes its world from that graph. `pnpm print-world-requests` prints the
requests without sending them. The tools keep their files in
`~/.cache/gaia-snapshot/` unless their arguments name other paths
([`snapshot-paths.ts`](../../tools/snapshot-paths.ts)).

If a new primitive or schema change invalidates the showcase's bundled answers,
use the proving ground for visual coverage. For integration, open a checkout in
the app against the local stand-in, with a temporary store. Re-ask Jev for the
showcase ([showcase.md](../reference/showcase.md#update-the-bundled-worlds))
before submitting changes that invalidate its answers.

Gaia keys saved Jev answers by request hash. Changing request state, wording or
options can invalidate them. Never relabel a saved answer as the answer to a new
request. Rejudge affected requests with approval before replacing a live fixture
bundle. Keep a snapshot's graph, judgments and design answers together.

## Sound files

The scripts in [`tools/sound/`](../../tools/sound/README.md) make the files in
`app/renderer/sound/assets/`. `pnpm sound` rebuilds all of them,
`pnpm sound world` rebuilds the field recordings, and `pnpm sound music`
rebuilds the music. The scripts need [uv](https://docs.astral.sh/uv/), `curl`,
and `ffmpeg` with libopus. The first music build also compiles sfizz with CMake
and Ninja. The recordings, sample libraries and sfizz's source, about 3.5 GB,
are downloaded once into `~/.cache/gaia-sound/` and checked against the sums in
`tools/sound/sources.json`. Set `GAIA_SOUND_CACHE` to use another directory.

## Checks

```sh
prek run --all-files
pnpm check
pnpm exec tsx tools/cargo.ts test
pnpm exec tsx tools/cargo.ts clippy --all-targets -- -D warnings
```

`pnpm check` runs TypeScript, `oxlint` (with type-aware checks) and Vitest.
`prek run --all-files` runs formatting, Markdown (`rumdl`), project `ast-grep`
rules, Python (`ruff`, `ty`, `uv.lock`), Web (`oxfmt`, `oxlint`) and Rust
(`rustfmt`, `clippy`, `Cargo.lock`) checks. CI runs `prek` on Linux and the
TypeScript and Rust checks on Linux, Windows and macOS. On macOS it also opens
the showcase in the app with `pnpm app-opens`, and runs the probe's draw and
walk tests in the showcase and the proving ground
([`check.yml`](../../.github/workflows/check.yml)).

`pnpm app-opens` opens the showcase in the real app, as a person starts Gaia:
Electron's main process, the world service and the engine binary, with Jev off.
It fails unless the world opens, the engine connects, and nothing reports an
error ([`app-opens.ts`](../../tools/app-opens.ts)). With `--painted` it opens
the folder `v1` of the showcase's code as the painted world instead, and fails
unless the app builds the world's files and the page opens them. Then it walks
through that world ([`walk.ts`](../../tools/painted-walk/walk.ts)): it fails
when a picture is empty or black, when something vanishes or jumps from one
small step to the next, and when keys, a click, the search, the code or the map
do nothing. It compares the pictures of a run only with each other, because
every graphics chip paints a little otherwise. With `--keep FOLDER` a run leaves
its log there, and pictures of what is wrong. CI does that on macOS when a
change touches the painted world, and keeps the folder with the run. On Linux
and Windows, whose runners have no graphics chip, it runs with `--software`: a
program draws in the chip's place, and instead of a walk the window is looked at
once.

`pnpm painted-checksum` plans the showcase as a painted world, builds its sky
and the land of its folder `v1`, all in the app's Electron, and prints a
checksum of every piece
([`painted-checksum.ts`](../../tools/painted-checksum.ts)). When a change
touches the plan, the land, the forms, their packing, the sky or the builder, CI
runs it on Linux, Windows and macOS and fails unless all three agree. With
`--kept` it builds the land on top of the kept pieces of a smaller one, which
has to give the same.

Install the git hook with `prek install`. The pre-commit hook runs only fast
formatting and lint checks, never tests. Run relevant tests during development
and all checks before submitting a broad change. Fix failures without bypassing
the hook.
