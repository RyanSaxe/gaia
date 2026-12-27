# World design

Gaia should feel like a landscape that happens to represent code: a painting one
can walk through, with soft light, clear outlines and natural forms. How well
code is kept shows in the whole place. What the code says is read on a board,
and only when a person asks for it.

## Shared rules

- **Paint is soft and dense.** Many overlapping strokes with close values, light
  over dark. No hard patches, no filter over the picture.
- **An outline is one smooth curve** with strokes along it. Everything has a
  silhouette that is known from afar.
- **Everything is held by something.** Branches carry leaves, walls carry roofs,
  and what has fallen lies on what stopped it.
- **Nothing jumps.** Detail, shadows and distance may change only so slowly that
  a person who walks doesn't see it.
- **Nothing reminds one of an app.** No floating labels, no rings under a click
  and no marks on the screen. Names stand on boards by the way. The map, the
  search and the code hang on an easel in the grass.
- **Effects stay quiet.** Glow, motion and color never compete with how the code
  is doing.

## Words

A person reads two kinds of text, in the world, on the boards and the map, on
the start page, in dialogs and in menus:

- **Content:** code, names, paths, line numbers, and numbers under their real
  names, such as "readability 36". A number never becomes a word for its range,
  such as "low".
- **What somebody needs to act:** what is wrong and what helps, in plain words,
  such as "GitHub can't be reached. Try again later."

Nothing tells what Gaia did, is doing, guessed or could not find. Where
something is missing, nothing stands in its place. An error goes to the console,
and the page shows a sentence of its own only if a person can do something.
Buttons say what they do: "Remove", "Cancel".

The sentences about a world that can't be opened are in
[`choice.ts`](../../app/renderer/painted/start/choice.ts), those about Jev's
costs in
[`judging.ts`](../../app/world-service/judging.ts).

## Color and light

Every mark is painted from a ramp of color, from its deepest shade to its
highest light. Each region has one palette, so what stands there belongs
together. A palette has each ramp three times: green, in a dry summer, and where
land has failed. Where regions meet, their colors meet as well.

The hour follows the clock of the computer. Settled looks stand at fixed hours,
and the light passes between them without a step. Nights stay light enough to
walk in, and lamps and windows are warm.

| Source | Owns |
| --- | --- |
| [`palettes`](../../packages/palettes/src/index.ts) | Ramps, countries and looks of the hours |
| [`light.ts`](../../packages/draw/src/light/light.ts) | How a picture is lit |
| [`sky`](../../packages/sky/src/index.ts) | Clouds, sun and moon |

## What stands for code

Every home, landmark, tree, bush, stone and bed of flowers stands for a file, a
folder or a definition. What only fills the ground between them, such as grass,
is never taken for code. Hills, woods and the sea beyond the last region stand
for nothing.

A block says of itself what it tells about code, where it can stand and from
which weight on. Jev chooses among blocks and their options by character, from
words. Importance changes what a thing is, its massing, craft and parts, and not
only its size.

Quality is shown by what has happened to a thing, and never by a tint alone:
leaves thin out, thatch sags, walls lose their plaster, a fence falls and a yard
goes wild. A thing whose code was never judged looks sound.

| Source | Owns |
| --- | --- |
| [`blocks.ts`](../../packages/plan/src/blocks.ts) | What a block says of itself |
| [`catalog.ts`](../../packages/plan/src/catalog.ts) | All blocks, and the palettes of regions |
| [`forms`](../../packages/forms/src/index.ts) | How each one is painted |

## Forms

Crowns, bushes and fir branches are full because of overlapping leaves and
twigs. Never put a dark ball or body inside one. Gaps show twigs, deeper leaves
and sky.

Homes are more than a box. Wings, gables, porches and chimneys fit together, no
wall stands open, and the door can be reached. A ruin follows what carried it:
what covers falls before what holds.

Two things with the same answers still differ, because each has a seed of its
own. The seed moves only what the answers leave open.

## Land and water

Regions form one landscape. Brooks run from their spring to a lake, another
brook or the sea, and ways cross them on bridges or stones. Ground is shaped so
that every home stands level and every way can be walked.

## Walking

A step moves the eye by about a centimeter, and not at all for whoever asks the
system for less motion ([`feel.ts`](../../app/renderer/painted/walk/feel.ts)).
Keys walk and turn, a click goes there, and a double click opens the code. A
trip follows the ways where they don't lead far round. Walls and trunks stop a
person, and water can be waded and swum. All keys are in
[`keys.ts`](../../app/keys.ts).

## Sound

Wind, water, birds and steps come from where they are seen. They follow the
hour, the ground under foot and how the land is kept. A quiet tune passes now
and then. Nothing is heard before a person has entered the world.

## Paper, slate and paint

There is one painter, one brush and one way to go over from one picture to the
next, everywhere. The painter fills the wait for a new world, and paints over
the picture on every jump. The map is a painting of the finished world, code
stands in chalk on a slate, and numbers of quality and importance are shown as
they are.

The start page is the painter's room itself. The worlds that were opened last
hang on its wall as their finished maps, the newest largest, each with its name
below and nothing else. Whoever comes the first time finds one painting there,
the example. A bare canvas on the shelf opens a folder, and on a small slate
beside it one writes an address on GitHub. When a choice led nowhere, one stands
before the slate, which says why in one sentence and what helps. The room has
the light of the hour, and after dark a lantern burns on its shelf. Both rooms
share the brushes, the lantern and the light on the wall
([`arrive/room`](../../app/renderer/painted/arrive/room/lantern.ts)), so nothing
jumps when one goes over into the other.
