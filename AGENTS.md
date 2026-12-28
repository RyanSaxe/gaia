# Working on Gaia

Gaia turns a codebase into a world you can walk through. The Rust engine
analyzes code, and Jev answers typed questions. Pure packages turn the answers
into a land and paint it, a builder writes that into files, and a page draws
them.

Read [architecture](docs/concepts/architecture.md) before changing boundaries or
data flow, and [design](docs/concepts/design-system.md) before changing visuals
or interaction. [Development](docs/guides/development.md) covers commands,
fixtures and verification.

## Contracts

- `packages/schema/src/engine.ts` and `engine/src/rpc.rs` define the engine's
  newline-delimited JSON-RPC protocol.
- `app/world-service/protocol.ts` defines messages between the app, world
  service and renderer. Update its documentation with a protocol change.
- A package's `src/index.ts` is its public interface. Use package entry points,
  including in tests.
- `packages/plan` divides the land and decides what stands where. Jev chooses
  from closed, instructed fields. Numeric scales use word levels, and code
  supplies free numbers, coordinates and measurements.
- Numbers, palettes, plan, forms, land, pieces and sky are pure: no unseeded
  randomness, clock, DOM, filesystem or Three.js. Pass time and seeds as data.
  One exception: `packages/forms/src/three.ts` passes on Three.js's vectors,
  matrices, quaternions and curves, because a form turns its parts exactly as
  the page that draws them will. The linter lets nothing else of Three.js
  through.
- The builder makes a world's files, and the page only draws them. The same code
  must give the same files, to the byte, on macOS, Windows and Linux
  (`pnpm painted-checksum`).

## Visual requirements

- Keep silhouettes and detail stable as the person moves. Verify changes to
  culling, streaming, shadows or detail transitions with `pnpm app-opens`, which
  walks through a small world, and by walking through a large one.
- Preserve immersion: no floating labels, click rings or status overlays in the
  world. Reading and navigation belong to the boards, the map and the search on
  the easel.
- Build foliage density from overlapping leaves and branches. Never add a dark
  inner ball or body to a crown, bush or fir frond.
- Match the painterly light and natural forms described in the design guide.
  Check components both healthy and ruined, by day and at night.

## Development

- Work in an isolated branch and worktree. Run `pnpm install` in that worktree.
  Keep unrelated changes intact and stop only processes you started.
- Verify the live connector against the local stand-in in automated tests and
  CI. Use live OpenRouter runs when evaluating Jev prompt and world quality, and
  never log `OPENROUTER_API_KEY`.
- Extend shared contract tests when adding a form. Tests should exercise public
  behavior. Do not use snapshot assertions.
- Build expensive fixtures once per test file and clone them for mutations. Give
  slow cases explicit timeouts with a reason.
- Run `prek run --all-files`, `pnpm check`, `pnpm exec tsx tools/cargo.ts test`
  and `pnpm exec tsx tools/cargo.ts clippy --all-targets -- -D warnings` for a
  broad change. Commit through prek (`prek install`) and fix failures instead of
  skipping checks.
- Work lands on `main` via pull requests. Write commit messages using
  Conventional Commits. Ask before adding a dependency or releasing, and add no
  backwards-compatibility shims before the first release.
- For visual changes, open Gaia's own code and a small codebase. Inspect the
  real app, capture useful evidence, and compare performance under similar load.

## Documentation

Describe current behavior and useful design rationale. Update affected guides
with the implementation. Keep constants, exhaustive options and schemas in code,
and link to their definitions.

Keep temporary task state, session rosters, conversation quotes, round numbers,
and agent handoffs outside the repository. Comments should explain an invariant,
constraint or reason a reader needs to maintain the code.
