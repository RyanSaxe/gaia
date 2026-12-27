# The showcase

The showcase is a synthetic static-site generator used to demonstrate Gaia. It
contains a central kernel, an engine, extensions and an older `v1` module with
deliberately poor code. A second variant repairs `v1` while keeping its file
paths and definition spans, so code health changes without changing the layout.
Both worlds open from bundled Jev answers, the only ones the repository keeps.
The standalone lab, `pnpm probe` and CI's rendering probe open the showcase.

## Open it

Choose the showcase on Gaia's start page, or set `GAIA_PROJECT` to `showcase` or
`showcase-fixed` before `pnpm dev`. The standalone lab opens the showcase with
no query, or with `?world=showcase`. Use `?world=showcase-fixed` for the
repaired one.

| Bundle in `app/example/` | Purpose |
| --- | --- |
| `code.txt` | Source files for the original project |
| `graph.json` | Its judged code graph |
| `answers.json` | What Jev judged and chose for the painted world |
| `start.json` | Where a person begins there: a place, a direction, and the IDs of what has to be seen |
| `map-wide.webp`, `map-tall.webp` | Its finished map, which hangs on the start page until somebody opened a world |

| Bundle in `app/renderer/terrain/fixtures/` | Purpose |
| --- | --- |
| `showcase-code-v1-fixed.txt` | Replacement source for `v1` |
| `showcase-fixed-graph.json` | Judged code graph of the repaired project |
| `showcase-judged.json`, `showcase-fixed-judged.json` | Code judgments for the journal |
| `showcase-jev.json`, `showcase-fixed-jev.json` | Saved world design answers |

The source bundles encode a file tree. They are test data, including deliberate
faults and misleading comments in the broken variant.

## The example of the painted world

The original project is also the example that comes with the
[painted world](../concepts/architecture.md#the-painted-world). Choose it on the
start page or with File > Open the Example, or set `GAIA_PROJECT` to `example`.
Its world is painted by `answers.json` alone. The judgments inside `graph.json`
are for the other world, and don't count there. What `answers.json` leaves out
is not judged. After a change to what the plan asks, `pnpm example` says how
many answers are missing, and the world is guessed there until Jev is asked
again.

An installer brings the finished world. To package one from source:

```sh
pnpm --filter @gaia/app build
pnpm example
pnpm --filter @gaia/app exec electron-builder
```

`pnpm example` runs for several minutes on all cores. It has to run again
whenever the app was built from other code, and packaging stops if it didn't.
`GAIA_EXAMPLE_DIR="$PWD/app/dist-example"` lets an app that runs from source
open the finished world too. Another example is another folder with the same
files, and `start.json` may be left out: `pnpm example --from FOLDER` builds it,
and `GAIA_EXAMPLE_DIR` opens it. An installer takes the one in `app/example`.

The place in `start.json` was chosen by hand for one land. When a change lays
out the land anew, `pnpm example` fails if the place lies in the water, in a
yard or at a tree, or if something hides what has to be seen. Choose another
place then. The world that is there isn't built again for that.

The two maps are pictures of that land too, so take new ones then. The app keeps
the map it has painted as `picture.mapwide` or `picture.maptall` beside the
example's world in the app data, by the form of its window. The wide one is made
smaller, to 1600 by 900.

## Write the source

`pnpm showcase --code DIR` writes the project to `DIR`. Add `--v1 fixed` for the
repaired variant. Choose a `DIR` outside Gaia's checkout or under
`node_modules`, so Gaia does not analyze it as part of its own source.

## Update the bundled worlds

Change the source bundle, then regenerate the matching graph, code judgments and
design answers together. Live regeneration sends code to OpenRouter and requires
approval. Use a separate `GAIA_DATA_DIR` outside any Git checkout for each
variant. In a shared store, held judgments from one variant can carry over into
the other.

With `GAIA_JEV=live` set in the environment:

```sh
pnpm showcase --judge jev --spend-up-to 0.4
pnpm showcase --judge jev --v1 fixed --spend-up-to 0.4
```

Set the appropriate `GAIA_DATA_DIR` before each command. A run refuses to ask
Jev unless `--spend-up-to`, in US dollars, is at least twice its estimate.
`--judge local` runs the same steps against the local stand-in. Use it during
development, but never use its answers in place of the showcase's live
judgments.

[`tools/showcase.test.ts`](../../tools/showcase.test.ts) checks that each graph
matches its bundled source, that the fixed variant changes only `v1`, and that
both layouts match. Run it after editing either source bundle.
