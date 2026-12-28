// Makes one build of the plan: a stone, a home, a flower bed.

import { groundUnder } from "@gaia/land";
import { DOORSTEP, FAR, MIDDLE } from "@gaia/pieces";
import { type Build, type Placed, buildOf } from "@gaia/plan";
import type { Ask } from "../keep.ts";
import { laid } from "../laid.ts";
import { inShared, ownClumps } from "./afar.ts";
import {
  type Grown,
  Painted,
  type ThingMade,
  type ThingOrder,
} from "./form.ts";
import { lookOf } from "./looks.ts";
import { DAYLIGHT, type Site } from "./site.ts";
import { makeTree } from "./tree.ts";

const LEVELS = [DOORSTEP, MIDDLE, ...FAR];

function grown(thing: Placed, build: Build, site: Site, height?: Ask): Grown {
  const { kind, stature } = thing;
  const painted = new Painted(thing, build, site, height);
  if (kind === "tree") return makeTree(painted, site);
  const { look, strokes } = lookOf(painted.paints, {
    packing: {
      ...painted.packing,
      body: stature === "walls" ? "building" : "thing",
    },
    shaping: { levels: LEVELS, ramps: DAYLIGHT },
  });
  const { name, uses } = painted;
  // A bed is read by its stems, so it has clumps of its own. All else in a cell is cut into clumps together.
  const bed =
    kind === "flowers" ? ownClumps(name, uses, site, "bed") : undefined;
  return {
    made: {
      records: [laid(painted.record(look)), ...(bed?.records ?? [])],
      afar: {
        ...painted.afar(strokes),
        ...(bed ? bed.own : { uses }),
      },
      parts: site.justUsed(),
    },
    close: bed?.close ?? [],
  };
}

/** A build that was made before is taken from the kept pieces. A house stands only once, so it can know the ground under it, and is kept only where that is the same. It is drawn whole from everywhere and has no close records. */
export function makeThing(order: ThingOrder, site: Site): ThingMade {
  const { thing, footing } = order;
  const { kind, chosen, stature } = thing;
  const build = buildOf(thing);
  const from = ["thing", kind, chosen, stature, build];
  const usesGround =
    kind === "home" || kind === "landmark" || kind === "working";
  const { afar, parts, ...made } = usesGround
    ? site.keep.piece(
        from,
        (height) => grown(thing, build, site, height).made,
        groundUnder(site.land, thing, footing).height,
      )
    : site.keep.withClose(from, () => grown(thing, build, site));
  return { ...made, afar: inShared(afar), parts: site.untold(parts) };
}
