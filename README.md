# gaia

## Wander your codebase

Gaia turns a codebase into a world you walk through. Folders become lands, and
files and functions stand on them as things whose size follows their importance
and whose health follows their quality.

<!-- GitHub requires a bare URL on its own line to auto-embed the demo video. -->
<!-- rumdl-disable-next-line MD034 -->
https://github.com/user-attachments/assets/55116856-4b34-4a41-861d-c1e5e2b5b237

## Get started

### Download the desktop app

Download the latest installer for macOS (`.dmg`), Windows (`.exe`), or Linux
(`.AppImage`) from [GitHub Releases](https://github.com/RyanSaxe/gaia/releases).

The macOS build is ad-hoc signed and not notarized yet. On first launch, either
run `xattr -cr /Applications/Gaia.app` after dragging Gaia to Applications, or
open **System Settings > Privacy & Security** and choose **Open Anyway**.

Open Gaia and choose **File > OpenRouter Key…** (`Cmd+,` / `Ctrl+,`) to save
your [OpenRouter key](docs/getting-started/connect-jev.md) (stored encrypted on
your computer), then choose a local folder or a public GitHub repository.
Without a key nobody judges your code, and Gaia guesses what stands for it. The
example on the start page needs neither a key nor code of your own.

### Run from source

You need Node 26, pnpm 10, Git, curl, stable Rust from rustup, and, for Jev, who
judges your code, an [OpenRouter key](docs/getting-started/connect-jev.md).

Install dependencies, set `OPENROUTER_API_KEY` to your key and `GAIA_JEV` to
`live` in your environment (or enter the key in **File > OpenRouter Key…**),
then start Gaia:

```sh
pnpm install
pnpm dev
```

Choose a folder on your computer or a public repository on GitHub, and walk in.
The first opening takes about 5 to 15 minutes for a small project and about half
an hour for one of 500 files, because Gaia paints the whole world. From then on
it takes a few seconds. A world takes a few hundred megabytes on your disk, and
all of Gaia's worlds and kept pieces together no more than 8 GB.

The first visit costs about 20 cents for a project of 100 files and about a
dollar for one of 500. You can
[set a limit](docs/getting-started/connect-jev.md#cost-and-limit) for each
project. Gaia reuses Jev's answers on later openings.

## Walk around

Click the land or a thing to go there, and double-click a thing to read its
code. Drag to look around, walk with W A S D, and hurry with Shift. Press M for
the map, / to search the code, N to turn the sound off, and Escape to go back.
**Help > Keys** lists them all.

<p>
  <img src="docs/images/journal.jpg" width="49%" alt="The journal open at a function's page: a painting of its rotted maple beside its code and scores">
  <img src="docs/images/map.jpg" width="49%" alt="The journal open at the map of the whole world, a pencilled route leading to the ruin">
</p>

## How it works

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/architecture-data-flow-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/images/architecture-data-flow-light.svg">
  <img alt="Gaia's data flow from repository through code analysis and world design to the renderer" src="docs/images/architecture-data-flow-light.svg">
</picture>

Jev handles two separate tasks: analyzing code for scores and links, and
answering typed design questions about the world's parts and appearance. The
[architecture guide](docs/concepts/architecture.md) explains the data and
package boundaries.

After a commit, Gaia paints what is new in the background, and the land changes
where you don't see it.

![A village of timber houses by a brook in late afternoon light](docs/images/world.jpg)

## Documentation

- [Documentation index](docs/README.md): map of all getting-started, concept,
  guide, and reference pages.
- [Connecting Jev](docs/getting-started/connect-jev.md): OpenRouter key setup,
  cost estimates, spend limits, and the local stand-in.
- [Architecture](docs/concepts/architecture.md): how the Rust engine, world
  service, pure packages, and Electron renderer fit together.
- [World design](docs/concepts/design-system.md): shared visual, sound, journal,
  map, and distance-detail rules.
- [Development](docs/guides/development.md): commands, the standalone lab,
  visual probes, and adding primitives.
- [The showcase](docs/reference/showcase.md) and
  [the proving ground](docs/reference/proving-ground.md): the two synthetic
  codebases Gaia is filmed and tested in.
