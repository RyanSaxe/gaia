# Architecture

Gaia turns a repository snapshot into a typed `WorldDocument`, then builds
terrain and geometry from that document. Jev has two separate jobs: judging
importance and quality, and choosing the world's appearance.

## Data flow

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/architecture-data-flow-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="../images/architecture-data-flow-light.svg">
  <img alt="Gaia's data flow from repository through code analysis and world design to the renderer" src="../images/architecture-data-flow-light.svg">
</picture>

The Rust engine builds the `CodeGraph` and has the only OpenRouter client. The
world service derives facts and plans world design questions. Both Jev paths use
typed requests and reuse answers saved by request hash. The renderer receives
the finished `WorldDocument`, and the pure world packages build all of its
geometry.

### The two Jev paths

| | Code understanding | World design |
| --- | --- | --- |
| Planned by | Rust engine | TypeScript world service |
| Questions | How important is each part? How healthy is it? Which code links resolve? | Which eligible parts and settings fit this code, region or dependency? |
| Results | Importance, quality, selected code spans and resolved graph links | Choices of kinds, primitives and typed settings for the land, sky and things |
| Used by | Vitality, code facts and world layout | Blueprints in the `WorldDocument` |

Code understanding is defined in `engine/src/jev/` and
`engine/vocab/understanding.toml`. World design uses the kinds and primitive
schemas in `packages/kinds` and `packages/primitives`, with planning in
`packages/world`. Jev can choose only the options those schemas offer. Code
supplies coordinates and measurements, and pure packages build the geometry.

## Code understanding

The engine reads a committed Git tree, or the working directory when no
committed tree exists. Tree-sitter queries build a graph of directories, files,
definitions and blocks. Containment and code links describe how they connect.
Language grammars and resolution rules are configured in
[`engine/languages.toml`](../../engine/languages.toml) and
[`engine/queries/`](../../engine/queries).

The link pass asks Jev to resolve each uncertain reference among its candidates.
The understanding pass then judges folders from parent to child, and files after
their folders. Requests carry the project's description and surrounding code.
The engine splits a file too large for one request at its top-level definitions,
so no source is trimmed away.

Importance and quality are separate. Importance controls which forms and sizes
are offered to an item. Quality becomes its vitality. Jev judges definitions for
correctness, readability, simplicity, cohesion, coupling, explicitness,
consistency, testability, robustness and efficiency. A container's quality
combines its own criteria with its contents. Files that hold no code, such as
data, a license or a package file, are not asked about coupling and testability.
What a package manager locked and very large data are not judged at all. A
document is asked instead whether what it says is right and up to date, and its
request carries the code it mentions. The levels, weights, kinds of file,
excluded data roles, and key and weak block selections are defined in
[`understanding.toml`](../../engine/vocab/understanding.toml).

The engine stores raw responses by request hash and held judgments by code
lineage. A repeated request reuses its stored response
([`runner.rs`](../../engine/src/jev/runner.rs)). A fresh answer replaces a held
judgment only when it clearly differs, which keeps judgments stable through
edits and renames ([`hold.rs`](../../engine/src/jev/hold.rs)).

## Runtime boundaries

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/architecture-runtime-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="../images/architecture-runtime-light.svg">
  <img alt="Electron processes, the Rust engine, OpenRouter, and the repository and project store" src="../images/architecture-runtime-light.svg">
</picture>

Electron's main process starts the world service, renderer and engine. It relays
engine calls over newline-delimited JSON-RPC. The service sends the renderer its
document and progress over a `MessagePort`. These boundaries are declared in
`app/world-service/protocol.ts` and `packages/schema/src/engine.ts`.

Sound runs only in the renderer, in `app/renderer/sound/`. Each frame,
`WorldHandle.earshot()` reports what the person can hear where they stand, and
the sound module turns that into Web Audio levels. The pure packages have no
sound code. The module decodes a recording only while it may be heard, and
decodes the music one 4-bar chunk at a time just before it plays. The same Web
Audio graph renders a recorded walk offline.

### The painted world

This is the world that the app opens. It is painted in brush strokes, and the
app makes its files itself. All that this page says of the `WorldDocument` and
of the packages that turn it into geometry is about the world before it, which
only the [standalone lab](../guides/development.md#the-standalone-lab) and the
probes still open.

Main forks one more utility process than the diagram above shows, the builder
(`app/builder`), and hands it and the world service a `MessagePort` to each
other. The world service reads the code graph and orders the world. The builder
makes it in a scratch folder, and moves it to `projects/<project ID>/worlds` in
Gaia's app data when it is whole. A piece that can't be made fails the build, so
a world never has a hole in it. The messages are declared in
[`app/builder/protocol.ts`](../../app/builder/protocol.ts).

A world whose code hasn't changed is opened without being built, because the
builder uses the finished one again. It lies in a folder named after its plan,
and a note beside its files ([`worlds.ts`](../../app/builder/worlds.ts)) names
what it was ordered with: the graph and what Jev chose for it. If nothing was
left to ask him, the code alone is enough to find it again, and nobody has to be
asked or to plan. Else the plan is made again, which takes seconds, and may lead
to the same folder. All these names also hold the version of the code that
builds. The builder takes it from its own bundle, which has every package in it
([`names.ts`](../../app/builder/names.ts)), so nobody has to raise a number
after a change. In development, a change to anything a world is painted by
therefore builds the next one anew, and a change to the page doesn't. A world
with a file that is gone or was cut short is built anew as well, and so is one
of which the page can't read a file.

When code has changed, only what is new has to be made. Every thread keeps the
pieces it finishes ([`keep.ts`](../../app/builder/keep.ts)) under a name of all
they were made of: a thing under its kind, choices, seed and age, a view from
afar under all that stands there, the shapes of a square, yard or patch of cover
under its painted surfaces. So nobody has to know which piece depends on which
other. A house also asks how high the ground under it lies. Its questions are
kept with the answers, and it is used again only where all would be answered in
the same way. The paint of the land itself is not kept, since what a piece of it
depends on reaches far. A world put together from kept pieces has the same
files, byte for byte, as one built from nothing.

What is only read from close by is not kept twice. It lies beside its piece only
until its world is finished. The project's next world then copies it from the
last one, by a list that lies beside the files. No world needs a piece, and if
the last world is gone, those pieces are made anew.

A project keeps one finished world. When all of them take too much of the disk,
those that were opened longest ago go. The kept pieces have a limit of their own
and never take more than a tenth of what is free, even while more are made.
Those that were used longest ago go first. When a new world finds no room, the
pieces go before any world, since they only save time
([`limits.ts`](../../app/builder/limits.ts)).

What the land remembers of its last plan lies in `land.json` beside the worlds,
because it has to outlive them
([`land-memory.ts`](../../app/world-service/land-memory.ts)). The world service
reads it before it asks and orders, and the builder writes the next one when a
new world is in its place.

The heights and colors of that land lie in `ground.bin` beside it
([`ground.ts`](../../app/builder/ground.ts)). What is measured in one place
reaches far, so a new country at the rim would move all ground by less than a
hair, and every house would have to be painted again. Each value that is as good
as the one before therefore stays that one, to the last digit
([`settled.ts`](../../packages/land/src/settled.ts)). Without the file a world
is built all the same, and all of its houses are painted again when its land has
become wider.

A project that was opened before opens with its last world at once, and with the
code that is packed beside it, because reading the code takes many times as long
as opening a world. The service reads it once somebody is there, and has Jev
judge then what is still open. If the folder has another commit by now, its
world comes like that of any later one. A folder without a commit is read first,
since only that tells whether there still is code in it.

While a page shows a world, the world service looks for new commits. The world
of a new commit is built in the background, with fewer threads, and the page
gets it if it looks different. Both lie side by side until the page says that it
shows the new one. Until then a further commit waits, so there are never more
than two ([`painted-world.ts`](../../app/world-service/painted-world.ts)). A
world that a page shows has a mark with the builder's process number
([`uses.ts`](../../app/builder/uses.ts)), and no running Gaia removes it.

One thread first lays out the land from the graph, and then measures it. The
other threads read those tables from shared memory. Then each makes one piece
after another: a build of the plan, a yard, 32 meters of ground, a cell of 64
meters as it is seen from afar, a cloud. Every piece is a record of plain data
and typed arrays ([`records.ts`](../../app/builder/records.ts)). Results are
taken in the order of the jobs, so the files don't depend on which thread was
faster. The main thread only fills the files, and everything that takes long is
done beside it: the threads sort the numbers of a record so that a zip makes
them small
([`laid.ts`](../../app/builder/laid.ts)).

A large codebase has thousands of things, and the build has to stay within 4 GB.
The jobs therefore go over the land row by row, and a cell is joined as soon as
all that stands in it is there. After that its paint is let go
([`world.ts`](../../app/builder/world.ts)). How many threads work follows from
what the build really holds: one more comes while there is room, and one goes
when there are too many ([`crowd.ts`](../../app/builder/crowd.ts)). A build also
checks that the disk has room for its world
([`limits.ts`](../../app/builder/limits.ts)). A thing that stands in many places
is stored once, and so are its clumps, the few large marks that stand for it
from afar. A cell only names them. `first.*` holds the record of the land and
the parts that all marks point at. Every other record is zipped by itself, and
they lie one after another: in `land.*` those that the page reads before it
opens, and in `close.*` those that it only reads when a person comes near
([`stretches.ts`](../../app/builder/stretches.ts)). Those are the marks of a
tree as painted and the finer clumps, more than half of a world. The record of
the land has an index of all of them (`RecordIndex` in
[`records.ts`](../../app/builder/records.ts)), so the page can read any one
alone. It also says for each whether it is the same as in another world. The
print it has for that is taken over all that is in the record, with the shared
parts by name, because their numbers move with every new part. The record of the
land holds the plan with all that was measured as well, so the page has the same
land the builder painted.

A first build takes minutes, and the page has something to paint meanwhile. As
soon as the land is measured it gets the plan, the heights and colors as they
look from high above, and when each cell will be done
([`overview.ts`](../../app/builder/work/overview.ts)). Progress counts work and
not pieces, so it goes evenly. The page can also ask for single things, such as
a large house, and gets each as soon as it is finished, with its yard and a
library of the shared parts it uses
([`watched.ts`](../../app/builder/watched.ts)).

Before a world is built, Jev judges it
([`ask-jev.ts`](../../app/world-service/ask-jev.ts)). The understanding pass
says how good and how important the code is, as in the other world. Then Jev
chooses what stands for it, in five rounds, because each needs the answers of
the one before: what stands on each file's and folder's ground, the character of
the regions, how each place gathers, what stands in gardens and in company, and
how each thing looks. `plan` lays the world out for each round to find out what
is open, in a thread of its own. Gaia waits as long as answers come. When a call
brings none, the world is built with the answers there are, and the rest is
asked for behind the person, after a minute and then less and less often.

- **An answer is kept by its question** in the store's `choices` table: who it
  is about, by lineage, and the facts it rests on
  ([`said.ts`](../../packages/plan/src/said.ts)). An edit asks only about what
  it changed. The words of a question are not part of its key, so better words
  keep every answer that is paid for. Asking anew is a decision, taken by
  raising the question's number in `ASKED_ANEW`.
- **A file is judged once for what it holds**, and a folder once for its files,
  their definitions and its folders. A request also tells of the README, the
  folders above and the files around, and all of that changes with nearly every
  commit. So the store's `judged` table keeps what a file or folder held when it
  was judged and which questions it was asked, and only a question that is new
  for that content goes out ([`runner.rs`](../../engine/src/jev/runner.rs)).
  When a file is once more what it was, as after a change of branch, its answers
  are found again. The price is that a judgment can rest on an older view of its
  surroundings.
- **Nothing is asked in vain forever.** A try is written down before the request
  goes out and forgotten when a usable answer is there, so broken answers, lost
  connections and a Gaia that ends in the middle all come to an end
  ([`tries.rs`](../../engine/src/jev/tries.rs)). A world that follows its folder
  by itself has Jev asked less and less often the more he was asked within a day
  ([`pace.ts`](../../app/world-service/pace.ts)). A person who opens a project
  never waits for that.
- **The engine writes down what a project spends**, in `spent.json` beside its
  store ([`spend.rs`](../../engine/src/jev/spend.rs)). There is no limit until a
  person sets one for the project. Before anything is sent, the most that it can
  cost is set aside, so a crash leaves the sum too high and not too low. The
  limit is in [`jev-terms.ts`](../../app/world-service/jev-terms.ts). When not
  everything can be asked, the share of the choices is set aside first. Quality
  is then asked for files that nobody ever judged, the most important first, and
  last for those whose judgment is only renewed.
- **A world never fails for want of an answer.** Without a key, a network or
  money the plan's stand-in chooses. An entity carries what Jev judged of it
  apart from the numbers it is painted by (`Entity.judged`), and null there
  means that nobody has judged it. Where there is no judgment the boards show
  nothing in its place. The dialog for the OpenRouter key says what the project
  has cost this month and what a person can mend, such as a limit that is
  reached.

The page loads the finished files from `gaia-world://`, a scheme that main
serves ([`world-scheme.ts`](../../app/main/world-scheme.ts)). An address can
name only a file in a built world's folder, and always means the same bytes. If
the page can't read one, it says that its world is broken, and the world is
built anew, once. While a person walks in it that happens behind them. The same
code gives the same files, so the page then reads again what it lacked
([`given.ts`](../../app/renderer/painted/given.ts)).

When no world can be built of the code as it is, the page gets the project's
last one, and the next commit is tried again. The code that a world shows lies
packed beside it ([`world-code.ts`](../../app/world-service/world-code.ts)), so
the boards still show what belongs to its houses. Without an older world the
start page says why there is none
([`unbuilt.ts`](../../app/world-service/unbuilt.ts)). Main starts the builder
again when its process ends.

Until a world is there, the page shows a start room, where one is chosen, or the
painter's room, where one waits for it
([`before.ts`](../../app/renderer/painted/before.ts)). Whoever waits is told
when the engine stays away for more than a moment.

The start room is a flat wall in meters. For a window and the number of
paintings, [`walls.ts`](../../app/renderer/painted/start/walls.ts) says where
everything hangs or stands, and
[`drawing.ts`](../../app/renderer/painted/start/drawing.ts) draws it on one
canvas from pictures that were painted in full light. The light of the hour
comes over them as small pictures by which their colors are multiplied
([`light.ts`](../../app/renderer/painted/arrive/room/light.ts)). Real buttons of
the page lie over what one can choose. Whoever chooses goes up to it until it
lies where the canvas of the painter's room hangs, and that room, which stands
behind it from the click on, takes over. The world is asked for with the click
and never waits for the way there.

The start page lists the worlds that were opened last
([`recent.ts`](../../app/world-service/recent.ts)). A painted one hangs there as
a painting, which the page makes from the finished map. It lies beside the
project's worlds and not in one of them
([`lasting-pictures.ts`](../../app/world-service/lasting-pictures.ts)), so it
still hangs there when a new commit has another world or the old ones had to
make room. Where the person stood last lies there too
([`standing.ts`](../../app/world-service/standing.ts)), so they begin there the
next time. It is not in the engine's store, so that whoever quits doesn't wait
for an engine that reads code. The app waits with its end until it is written,
for a second at the most.

The example comes with the app and has no folder of code. A folder of the app
([`app/example`](../../app/example/read.ts)) holds its graph, its files, Jev's
answers and the place where a person begins, and a stand-in answers from them in
place of the engine ([`engine.ts`](../../app/example/engine.ts)). So the example
opens without a key or the network, and Jev is never asked about it. An
installer also brings its finished world, which `pnpm example` builds
([`example.ts`](../../tools/example.ts)). The page reads that from the app's own
files, where nothing is written, and it doesn't count among the worlds that have
to share the disk ([`shipped.ts`](../../app/example/shipped.ts)). Only what the
page makes of it, such as its map, is kept in the app data. The world belongs to
the builder it was made by, so every release has a new one, and
[`check-example.ts`](../../app/build/check-example.ts) stops an installer that
would come without it or with another builder's. From source there is no
finished world, and the first visit builds one like that of any project.

A GitHub repository is cloned by the engine
([`clone.rs`](../../engine/src/clone.rs)) in two downloads, the history and then
the files, because git can say of each how far it is. The engine passes that on
as notes without an ID while the call still works. When GitHub can't be reached,
the painted world opens the copy that is already here, and the service brings it
up to date later ([`fetching.ts`](../../app/world-service/fetching.ts)). Its new
commits then come into the world like any others.

The engine can end at any time, and main starts it again. The painted world's
service then asks once more what was not answered
([`patient.ts`](../../app/world-service/patient.ts)), so a build or a clone goes
on by itself. Only what Jev answers for money is not asked twice. The page knows
of it from `engine.status`.

Threads of the page fetch and unpack them, and the page hands every record to
whoever draws it ([`world.ts`](../../app/renderer/painted/world/world.ts)).
`land.*` stays on the graphics chip as long as the world is open: all of it as
it is seen from afar, and every thing but its finest marks. The rest comes and
goes with the person. It is asked for long before it is needed, the nearest
first, and let go some way behind them. One limit holds for all of it. Without
it everything is still drawn, only coarser, so nobody ever waits for it.
Whatever comes late or has to go waits until nobody looks at it
([`near.ts`](../../app/renderer/painted/world/near.ts)).

After a commit the page gets a second world. It reads what differs from the one
that is there, by the prints in the index of its records, and nobody notices:
the land only changes while it isn't drawn. That is at the start of a jump,
behind an open page as long as nothing that differs is in view there, or while
the window is hidden. Until one of these comes, the person walks on in the old
world ([`change.ts`](../../app/renderer/painted/change.ts)). What both worlds
share stays on the graphics chip, so it never holds two whole ones
([`next.ts`](../../app/renderer/painted/world/next.ts)). The person keeps their
place, or steps to the nearest free ground if something new stands there
([`free.ts`](../../app/renderer/painted/walk/free.ts)).

The map is a finished picture of the world, taken while somebody may be walking
in it ([`Painter.picture`](../../app/renderer/painted/painter.ts)). It is drawn
in parts over several frames and read back as a whole. It leaves out everything
that comes and goes with the person, so a world always has the same map,
whatever was loaded. A worker
([`studio.ts`](../../app/renderer/painted/easel/map/studio.ts)) looks for the
side from which the world is seen best, turns the picture into a painting and
writes the names of the villages into it. Each world has one map for wide and
one for upright windows. The page makes the one it needs once the world is open,
and the world service keeps it beside the world's files for the next time. When
the page goes over to a newer world, the old map stays until the new one is done
and nothing is open on the easel. It looks at the land from the same side, which
the project remembers, unless another has become clearly better.

Every way into the world leads through a painting. One painter
([`Painter`](../../app/renderer/painted/arrive/painter.ts)) works in a thread of
his own, so his brush goes on while the page unpacks a world. He gets a small
picture of the place, with what every spot of it is and how far off, and decides
every stroke himself. There are two places where he paints:

- **In his room, until the world is there**
  ([`entrance.ts`](../../app/renderer/painted/entrance.ts)). While a world is
  built for the first time he paints its map
  ([`wait`](../../app/renderer/painted/arrive/wait)). He knows the land, the
  ways and the names from the plan, and goes from village to village, evenly
  over the time that the build takes. The builder hands over each large house as
  soon as it is made, and a second thread works out its walls and roofs for him.
  When there is nothing new he goes on over what is there, so the picture never
  stands still. Once one can walk, he paints the first view over the map. A
  world that somebody has seen before he paints from the first second on, as
  they left it. As long as it loads he goes on with thinner brushes, down to the
  blades of the grass. When a person has stood still for a while, the page keeps
  a small view of that place in each settled light of a day. It takes it in
  small steps and drops it once they walk on, so that the walk goes on smoothly
  ([`last-view.ts`](../../app/renderer/painted/last-view.ts)). The service hands
  it over before it reads the code (`world.remembered`), and it is mixed for the
  hour that it is now
  ([`view.ts`](../../app/renderer/painted/arrive/last/view.ts)).
- **On the easel, before every jump**
  ([`cover.ts`](../../app/renderer/painted/arrive/cover.ts)). He paints the
  place over whatever hangs there, until it is loaded.

Both end the same way
([`ending.ts`](../../app/renderer/painted/arrive/ending.ts)): the canvas is
carried aside, and in its frame is the world itself, drawn at the same spot. A
key or a click hurries him. If he can't paint, one gets in all the same.

A person can open the code that stands in the world, and search in it. The world
service reads all texts from the engine, at the commit the world is built from,
and sends them to the page with what the graph knows of them. A new commit
brings its own, also where it doesn't change how the world looks
([`project-code.ts`](../../app/world-service/project-code.ts)). They are not
written into the world's files. The page hands them to a worker
([`desk.ts`](../../app/renderer/painted/board/code/desk.ts)), which follows
names to where they are defined, colors lines and looks for what somebody types,
so even a large codebase never holds up a frame. Folders are found by the names
on their signs, and the page asks the world for those
([`folders.ts`](../../app/renderer/painted/board/folders.ts)).

A chalkboard on an easel shows the code and the search
([`board`](../../app/renderer/painted/board)). The easel draws its slate, and
the letters over it are the page's own, so they are sharp on any screen and
moving them costs the graphics chip nothing. A piece that hangs on the easel
only fills its space ([`piece.ts`](../../app/renderer/painted/easel/piece.ts)).
It asks the easel's owner
([`owner.ts`](../../app/renderer/painted/easel/owner.ts)) for everything else.
The owner alone decides what is open, and gets every key and click first. What
it asks of the world is in
[`opened-land.ts`](../../app/renderer/painted/opened-land.ts).

A click means what one sees. Rough shapes stand for houses and plants
([`pick.ts`](../../app/renderer/painted/go/pick.ts)). Landmarks have towers and
arches, so while a world loads the page notes in which small cells of space
something of them is drawn
([`outline.ts`](../../app/renderer/painted/go/outline.ts)).

Whoever goes to a thing should see it from where they end up. The search for
that place prefers the way to the door. If much of the thing is hidden there, it
takes the place from which most is free, about as far away
([`standpoint.ts`](../../app/renderer/painted/easel/stand/standpoint.ts)).

The painted world has a sound of its own
([`sound`](../../app/renderer/painted/sound)). The builder works out once what
lies under foot at every place, how closed the crowns are, how well the land is
kept and how far it opens ([`earshot.ts`](../../app/builder/earshot.ts)), and
writes it into a file of its own. On the page the ear
([`ear.ts`](../../app/renderer/painted/sound/ear.ts)) follows whoever walks and
says what is heard and from where. A player lets the recordings sound
([`player.ts`](../../app/renderer/painted/sound/player.ts)). The ear takes the
time and its chances from outside and knows nothing of the player, so a walk can
be tested without a loudspeaker. Nothing is heard before a person has entered
the world, while the window is hidden, or once they have silenced it. A world
that can't be heard opens all the same
([`heard.ts`](../../app/renderer/painted/heard.ts)).
[`ORIGIN.md`](../../app/renderer/painted/sound/assets/ORIGIN.md) names the
source and license of every recording.

The same code has to give the same files on every machine. The packages
therefore paint from seeds alone, and the builder runs without V8's Maglev
compiler, which has been seen to mix up numbers. One difference stays: Electron
takes `**`, `Math.pow` and `Math.tanh` from the system's own math library, and
their last digit is not the same on every system. The shelf therefore rounds
single numbers to 32 bits as it writes a record, unless they are whole, and the
checksum of a record is taken of what is written
([`laid.ts`](../../app/builder/laid.ts)). Where a value may lie exactly at a
limit, so that the last digit would decide, take `power` instead of `**`
([`power.ts`](../../packages/numbers/src/power.ts)).

## Packages

The diagram lists each package's role and direct imports, except those of and
from `numbers`, `palettes`, `plan`, `forms`, `land`, `pieces`, `sky` and `draw`.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/architecture-packages-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="../images/architecture-packages-light.svg">
  <img alt="Gaia package roles and direct dependencies" src="../images/architecture-packages-light.svg">
</picture>

`schema` defines the contracts shared across packages. `kinds` declare the
components of a world and the roles each one has, and `primitives` implement the
parts that fill those roles. A blueprint records a kind, its chosen primitives
and their typed settings. `world` plans and composes blueprints. `terrain`
shapes the land, places things on it and moves the person across it. `realize`
turns blueprints into parts, and `render` draws them.

`plan` lays out the painted world from the engine's code graph: the regions with
their water and heights, where each piece of code stands and as what, and the
ways between them. Jev chooses among closed options, and where he has not, a
stand-in guesses. It also puts what is open into requests for him. How land is
measured and divided lies apart in it
([`ground`](../../packages/plan/src/ground/index.ts)), because `world` and
`terrain` use it as well.

A plan comes with a memory of where everything lies
([`memory.ts`](../../packages/plan/src/memory.ts)), and the next plan can start
from it. Then code that is still there keeps its place, its look and its region,
also under another name. New files settle where there is elbow room, a large new
folder gets land that belongs to nobody, and the land only ever grows, outward
from its middle. Ground whose code is gone lies bare until something new takes
it. A thing gives way only where it no longer fits. The memory is plain data and
holds nothing that is needed to lay out a world: without one, or with one of
another version, the land is laid out from nothing. The builder adds the color
that all water shares ([`water.ts`](../../app/builder/water.ts)), since a new
pond would otherwise give the old lakes another. What was only guessed gives way
to what Jev says later, and what he has said is not asked again.

`forms` builds the things that stand in it, from stones and plants to homes and
landmarks, as paint: brush marks, washed surfaces and small shared parts that
are painted once and placed many times. `land` says how high the ground lies at
every point of a plan and what is there. It is measured once into shared memory,
which every thread then reads. A square of ground is worked out when a thread
first asks for it, and shared from then on. `land` also paints that ground piece
by piece: earth, cliffs, shores and water, what grows on it, the ways through
it, the yard of every home with its fence, beds and name board, and the hills
and woods around. `pieces` packs all that paint into the compact words the
graphics chip reads, with coarser shapes and fewer, larger marks for afar.
`app/builder` calls them all. `sky` composes and paints the clouds, says where
the sun and the moon stand, and imports only `schema`. `numbers` holds the
noise, random streams and vectors that `plan`, `forms` and `land` reckon with.
`palettes` holds the ramps of color that every mark is painted from, green, in a
dry summer and where land has failed, and says how they and the air look at any
time of day. Settled looks stand at fixed hours, and the light passes between
them without a step.

`draw` brings the painted world to the graphics chip with plain WebGL 2. Whoever
draws a part of it offers the same few calls (`Drawn` in
[`frame.ts`](../../packages/draw/src/view/frame.ts)): draw what is solid, blend
over it, draw only what hides other things, and cast into a slice of a shadow
map. Each call takes the picture that is being made, with one list of what can
be seen, so nothing is looked for twice. One text for shaders says how light and
color work, and every program is put together with it. `draw` knows nothing of
the page: it takes a WebGL context, packed pieces and numbers.

[`Light`](../../packages/draw/src/light/light.ts) says for each picture how it
is lit, from the hour, the place of the eye and the countries that meet there.
It owns the textures that every shader reads: the ramps of the hour, the shade
of the clouds, the lamps, and how dry the land is. A picture of another place or
hour asks again, and nothing of it is left in the next one.

[`Sky`](../../packages/draw/src/sky/sky.ts) draws behind everything that is
there: the bare colors with sun, moon and stars, the painted clouds, and land's
end. The chip paints land's end once, as form and not as color, so any hour can
light it. Which clouds stand at a moment is decided in `sky`, apart for whoever
walks and for a picture of its own. `Paper` brings the finished film to the
screen or into another texture.

[`Shadows`](../../packages/draw/src/shadows/shadows.ts) keeps two shadow maps.
What a map holds depends on its place and its sun alone. Maps stand on a grid of
16 meters, and any two of them under one sun say the same where they overlap, so
nobody sees which one is read. The next one is made in slices before a person
gets there. When the sun has moved on, the light turns slowly from the old map
to a new one.

`Surfaces` in `draw` draws ground, water, walls, roofs and wood. It holds what
it is given by name and draws what the list of visible things names, so a piece
that isn't loaded yet is only left out. Each surface has levels, and it draws
the coarsest one that strays less than two pixels from what was painted. Trunks
and branches have no triangles in memory. The chip reads the rings of each limb
and works out its corners, fewer of them from afar, and moves them onto each
other little by little, so nothing jumps. Limbs of many trees are drawn in one
go. The order of the waters never depends on the eye, because a brook and the
lake it runs into lie on each other.

That list comes from a `Lookout`, one for each eye
([`lookout.ts`](../../packages/draw/src/seen/lookout.ts)). It knows of every
thing only where it stands and how far it reaches, so it needs nothing that has
to be loaded first, and the same look always finds the same. Past 110 meters a
cell of the land stands for all that is in it. What hills and houses hide is
left out: for each column of the picture the lookout keeps how steep one has to
look up to see over them.

What throws a shadow into a map is found by the box of the map alone, so a place
has the same shadows whoever looks at it and when.

Marks are small and many, so their shaders ask for themselves what is hidden.
Before a picture is drawn, all that is large enough to hide other things goes
into a `Pyramid` ([`pyramid.ts`](../../packages/draw/src/seen/pyramid.ts)): the
depth of the same picture, small, with coarser and coarser levels that keep what
is farthest away.

[`Marks`](../../packages/draw/src/marks/index.ts) draws every stroke that is no
surface: leaves, blades of grass, tiles, stones and the soft washes over them. A
stroke is an opaque dab of one color, lit once. Most of them belong to shared
parts, and a few large ones, the clumps, stand for them from afar. Four marks
join into one as they become too small to be told apart. On the way they move
there, so nobody sees a level begin. Each thing keeps what it chose until a
person has walked so far that some of it would be chosen otherwise, so a picture
only asks what is in view, and all marks of a picture take some tens of draws.
The clumps of a tree lie on the chip once. Every cell that uses them has a small
table that says where, so they have to be there before the cell and go after it.
A shadow is cast by a few marks of each thing that are always there, the same
from everywhere, so it stays as it is while a person walks.

[`Alone`](../../packages/draw/src/alone/index.ts) draws one thing with its yard
where no world is loaded, for a map that is painted while its world is built.
The same drawers and the same light make it, and it gives back the spots that
the thing takes in the whole picture, with nothing around it. For a painter who
fills a house plane by plane each spot also says which part of it it is, such as
wall or roof, and how it faces. It needs a context of its own.

The world, terrain, kinds, primitives, realize, numbers, palettes, plan, forms,
land, pieces and sky packages stay pure: no DOM, clock, filesystem,
`Math.random` or Three.js. Only `forms` borrows Three.js's vectors, matrices,
quaternions and curves, through one file that the linter holds to them. Keeping
those layers pure ensures world composition and geometry remain deterministic
and independent of the runtime. The app connects them to Electron, workers and
the renderer.

## Composing a component

A kind declares slots by role, such as a building's footprint, walls, roof and
openings. A primitive implements a role, declares closed parameters and builds
pure geometry. Its requirements can restrict where it is offered, such as a
waterwheel's need for running water.

The planner first asks Jev which primitives fill the slots, then asks for their
settings in stages. Each stage's request includes the earlier choices. The
resulting blueprint contains identifiers and typed values. It contains no
model-generated code, shaders or coordinates, so geometry and placement stay
deterministic.

Every building, landmark, tree, bush, stone and drift of flowers that represents
code is composed this way. Jev first chooses each thing's form from the forms
its importance allows (`FORMS` and `SIZES` in
[`looks.ts`](../../app/renderer/terrain/looks.ts)). A tree, bush, stone or
flower form fixes the part a person sees first, such as a weeping tree's frame,
without asking Jev. Jev composes the rest from the parts offered for that size
alone, so a bush is never offered a tree's frame. Trees, bushes, stones or
drifts with identical answers share one build, seeded by the blueprint's
content. The renderer rotates and scales each copy of a build and tilts it to
its ground's slope. Each distinct build bakes its own far form. A landmark's
build is seeded by its path, so two landmarks with identical answers still
differ in shape within what their answers allow.

The GPU keeps a fixed number of far forms at once, whatever the world's size
(`FAR_SLOTS` in [`woods.ts`](../../app/renderer/terrain/woods.ts)). The slots go
to the builds with the most copies that the person's view would draw far. Every
copy of any other build draws its full form. When a build gets a slot, the
renderer reads its far form from the browser's far-form store if an earlier
visit baked it, and otherwise bakes and stores it. The first world waits only
for the far forms that fill the slots at its opening spot. After the world
shows, a build that gains or loses a slot moves its copies' swap size up or down
over many frames ([`far-stream.ts`](../../app/renderer/terrain/far-stream.ts)).
Each copy then passes through the same band as when a person walks away from it.
Each set of cards draws in one batch from texture arrays. These hold each far
form as it was baked, at every mip level a card reads, with the form's droop
field.

The wild is the ground past the land's edge, and it represents no code. Jev
composes its bushes too, one for each of the wild's two ground covers
(`WILD_GROUNDS` in [`looks.ts`](../../app/renderer/terrain/looks.ts)). Each uses
a bush's parts, with questions worded for the wild (`wildBush` in
[`bush.ts`](../../packages/kinds/src/bush.ts)). Each request includes its ground
cover and the world's sky and lands as Jev composed them, and nothing about the
code (`wildState` in [`compose.ts`](../../packages/world/src/compose.ts)). Jev
chooses its colors from the lands' native families. Every thicket in the wild
uses the bush of the ground it grows in.

A primitive writes channels for health and motion as it builds. Shared shaders
apply vitality and time to those channels, so a change in health can alter
foliage or ruin without rebuilding geometry. The
[design guide](design-system.md) describes those visual rules.

## Opening a world

1. The engine reads a snapshot and builds a graph of directories, files,
   definitions and code links. In a Git repository with commits, the snapshot is
   the committed tree, and uncommitted edits do not enter the world. Without a
   committed tree, Gaia reads the disk and skips ignored files.
2. The engine asks code-understanding questions for importance, quality and code
   links. The world service derives facts from the graph and asks its separate
   design questions. The final design uses the judged graph.
3. The world service composes typed answers into a `WorldDocument` and lays out
   its regions, things and paths.
4. Pure packages turn the document into terrain and geometry. The renderer
   builds and draws the result.

Gaia stores Jev's answers per project by request hash, so the next opening
reuses the answer to an unchanged request. Gaia stores the answers, not the
complete `WorldDocument`.

## Laying out the land

The land's division depends on the code alone, never on Jev's answers
([`division.ts`](../../packages/plan/src/ground/division.ts)). A folder's land
is divided among its subfolders and its own ground, which holds its files and
its entity's lot. Each part's share is proportional to its ground, which comes
from its lines and definitions. The division repeats down to every file and,
within a file's patch, every definition. Each division is a power diagram on a
raster of the land. Every part has a site and a weight. The site starts at a
point seeded from the part's path and moves to the centroid of the part's cells,
which makes the parts round. The weight is solved so the part's area matches its
share.

Placing the world stands each building and landmark on its own ground: its
file's patch, or its entity's lot. It takes the spot nearest the thing's plot
there that is dry, level enough and clear of the others
([`place.ts`](../../app/renderer/terrain/place.ts)). A building whose wheel
needs running water stands on its area's stream bank instead.

Most edits leave the land unchanged. Every file's and folder's ground rounds up
to the next rung of a scale whose rungs are 25% apart, and the land's size
follows the rung of the whole code's ground. An edit that moves no ground across
a rung leaves the land exactly as it was. An edit that does re-divides the
folder whose share changed, and the borders around it shift. A change in a
top-level folder's share moves most of the world a few meters. A directory gets
a landform of its own when its lines reach the rung nearest 3% of all lines
(`LAYOUT.regionShare` in
[`code-world.ts`](../../packages/world/src/code-world.ts)).

## Changes to an open world

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/architecture-updates-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="../images/architecture-updates-light.svg">
  <img alt="How an open world responds when a commit changes the code graph" src="../images/architecture-updates-light.svg">
</picture>

A commit can leave the land as it was, because its lines shift and its files
grow without crossing a rung. Then the open world moves to the new commit and
updates its code judgments, its vitality and each definition's line span, which
the journal shows. A commit can instead move the land, or add or remove a file
or definition. Then Gaia keeps the current layout and forms, updates vitality
for things that still match by ID, and shows the new layout and forms on the
next open. `refreshWorld` in `app/world-service/open-world.ts` implements this.

## Where to look next

- [Development](../guides/development.md): commands, fixtures and verification.
- [Connecting Jev](../getting-started/connect-jev.md): key, estimates and spend
  limits.
- [Design system](design-system.md): how components and vitality look.
- [`packages/schema`](../../packages/schema/src): engine, world and Jev
  contracts.
- [`app/world-service/open-world.ts`](../../app/world-service/open-world.ts):
  opening and updating a world.
- [`engine/src/jev`](../../engine/src/jev): code understanding and the
  OpenRouter client.
