# The showcase

The showcase is a synthetic static-site generator used to demonstrate Gaia. It
contains a central kernel, an engine, extensions and an older `v1` module with
deliberately poor code. A second variant repairs `v1` while keeping its file
paths and definition spans, so code health changes without changing the layout.
Both showcase worlds open from bundled Jev answers. The standalone lab and
hosted GitHub Pages demo also bundle a pre-judged snapshot of
[`sharkdp/fd`](https://github.com/sharkdp/fd) (commit `c7b1b2e`, MIT /
Apache-2.0). `pnpm probe` and CI's rendering probe open the synthetic showcase.

## Open it

Open the [live browser demo](https://ryansaxe.github.io/gaia/) to walk around
`sharkdp/fd` by default, or append `?world=showcase` or `?world=showcase-fixed`
for the synthetic showcase variants. In the desktop app, choose the showcase on
Gaia's start page, or set `GAIA_PROJECT` to `fd`, `showcase` or `showcase-fixed`
before `pnpm dev`.

| Bundle in `app/renderer/terrain/fixtures/` | Purpose |
| --- | --- |
| `showcase-code.txt` | Source files for the original project |
| `showcase-code-v1-fixed.txt` | Replacement source for `v1` |
| `showcase-graph.json`, `showcase-fixed-graph.json` | Judged code graphs |
| `showcase-judged.json`, `showcase-fixed-judged.json` | Code judgments for the journal |
| `showcase-jev.json`, `showcase-fixed-jev.json` | Saved world design answers |
| `fd-code.txt`, `fd-graph.json`, `fd-judged.json`, `fd-jev.json` | Pre-judged `sharkdp/fd` snapshot for the hosted demo |

The source bundles encode a file tree. They are test data, including deliberate
faults and misleading comments in the broken variant.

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
