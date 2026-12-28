# Development

Start with the [README](../../README.md) and
[Jev setup](../getting-started/connect-jev.md). The project uses Node 26, pnpm
10, Git and stable Rust from rustup. Install `curl` and `cmake` as well: the
engine uses `curl` for OpenRouter requests and grammar downloads, and `cmake` is
a native build prerequisite for `tree-sitter`'s WASM grammar runtime
(`wasmtime-c-api-impl`). `pnpm engine` selects rustup's cargo through
`tools/cargo-env.ts`.

With Nix, `nix develop` enters a shell that provides `cmake`, `pkg-config`,
`curl`, Node 26, pnpm 10 and `rustup` from [`flake.nix`](../../flake.nix). If
you use `direnv`, run `direnv allow` once to load the shell automatically from
[`.envrc`](../../.envrc) whenever you enter a checkout or worktree.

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

Open Gaia's own checkout and a small codebase in the app, and look at everything
that a change touches, thriving and ruined, by day and at night. After the first
live open, the app keeps Jev's answers in its own store. A timing from a busy
machine is not a reliable baseline.

## Add a block

A block is a kind of thing that can stand for code, such as a home or a tree.

1. Add it to [`catalog.ts`](../../packages/plan/src/catalog.ts): what it tells
   about code, where it can stand, and the choices Jev has. Choices are words,
   never numbers.
2. Paint it in [`packages/forms`](../../packages/forms/src/index.ts), for each
   weight and each age, from thriving to ruined.
3. Name its maker in [`makers.ts`](../../app/builder/work/makers.ts).

The tests of `plan` and `forms` run over all blocks and forms. A change to what
is painted needs no number to be raised: a world is built anew when the code
that builds it has changed.

The [showcase](../reference/showcase.md) is a small made-up codebase for checks.

## Checks

```sh
prek run --all-files
pnpm check
pnpm exec tsx tools/cargo.ts test
pnpm exec tsx tools/cargo.ts clippy --all-targets -- -D warnings
```

`pnpm check` runs TypeScript, `oxlint` (with type-aware checks) and Vitest.
`prek run --all-files` runs formatting, Markdown (`rumdl`), project `ast-grep`
rules, Web (`oxfmt`, `oxlint`) and Rust (`rustfmt`, `clippy`, `Cargo.lock`)
checks. CI runs `prek` on Linux and the TypeScript and Rust checks on Linux,
Windows and macOS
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
