# Development

Start with the [README](../../README.md) and
[Jev setup](../getting-started/connect-jev.md). The project uses Node 26, pnpm
10, Git and stable Rust from rustup. Install `curl` and CMake as well. The
engine uses `curl` for OpenRouter requests and grammar downloads, and one of its
dependencies builds with CMake. `pnpm engine` selects rustup's cargo through
`tools/cargo-env.ts`.

## Run the app

`pnpm dev` builds the engine and starts Electron. Set `GAIA_JEV=live` and
`OPENROUTER_API_KEY` in your environment to have a codebase judged. Without live
access, Gaia guesses what Jev has not judged yet.

Set `GAIA_PROJECT` to a local project path to skip the start page.
`GAIA_PROJECT=example` opens
[the example](../reference/showcase.md#the-example-of-the-painted-world), whose
world is built on the first visit when Gaia runs from source. Set `GAIA_ENGINE`
to use an engine binary at a different path.

To test requests without spending money or sending code to OpenRouter, use the
local stand-in described in
[Jev setup](../getting-started/connect-jev.md#local-development).

## Visual verification

Open Gaia's own checkout and a small codebase in the app, and look at every form
that a change touches, healthy and ruined, by day and at night. After the first
live open, the app keeps Jev's answers in its own store. A timing from a busy
machine is not a reliable baseline.

## Components and fixtures

To add a primitive:

1. Declare it in `packages/primitives/src/` with pure geometry in `geometry/`.
   Fill every vitality channel and describe its closed parameters for Jev.
2. Add it to its family's list, such as `FLORA_PRIMITIVES` in `flora.ts`, which
   `library.ts` collects into `PRIMITIVES`. Shared contract tests cover
   determinism, parameter ranges, channel ranges, triangle budgets and vitality
   response.
3. The [proving ground](../reference/proving-ground.md) picks it up without
   extra work. The app and the tests build the proving ground from the plan in
   `tools/proving.ts`. Its sky, lands, buildings, landmarks, trails, trees,
   bushes, stones and flowers are sweeps of the parts Jev composes them from
   (`sweep` in [`@gaia/world`](../../packages/world/src/sweep.ts)). A new part
   therefore appears there with each of its options, at high, middle and low
   vitality. If the plan has no place the part needs, such as an area with
   running water, the build fails and names what is missing. Add a directory to
   the plan for it. A new part for trees, bushes, stones or flower drifts also
   needs words that give every option a feel, which `looks.test.ts` checks.
4. Add how the map draws the primitive, in `app/renderer/immersive/marks.ts` for
   a part of a building or landmark, or in
   `app/renderer/immersive/plant-marks.ts` for a part of a tree, bush, stone or
   flower drift. Their contract tests check every primitive in those roles.

The fixture bundles live in `app/renderer/terrain/fixtures/`:

| Bundle | Source and regeneration |
| --- | --- |
| `proving*` | The made-up codebase planned in `tools/proving.ts`, with its sweeps. These files are not committed. The app and the tests generate its facts and judgments when they build ([`proving-ground.ts`](../../tools/proving-ground.ts)), and `pnpm proving` writes the same files. |
| `showcase*` | Source bundles, judged graphs and saved Jev answers for the [showcase](../reference/showcase.md). |

The repository keeps Jev's answers for the showcase only.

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
TypeScript and Rust checks on Linux, Windows and macOS
([`check.yml`](../../.github/workflows/check.yml)).

`pnpm app-opens` opens the folder `v1` of the showcase's code in the real app,
as a person starts Gaia: Electron's main process, the world service, the builder
and the engine binary, with Jev off. It fails unless the app builds the world's
files, the page opens them, and nothing reports an error
([`app-opens.ts`](../../tools/app-opens.ts)). Then it walks through that world
([`walk.ts`](../../tools/painted-walk/walk.ts)): it fails when a picture is
empty or black, when something vanishes or jumps from one small step to the
next, and when keys, a click, the search, the code or the map do nothing. It
compares the pictures of a run only with each other, because every graphics chip
paints a little otherwise. With `--keep FOLDER` a run leaves its log there, and
pictures of what is wrong. CI does that on macOS when a change touches the app
or the painted world, and keeps the folder with the run. On Linux and Windows,
whose runners have no graphics chip, it runs with `--software`: a program draws
in the chip's place, and instead of a walk the window is looked at once.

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
