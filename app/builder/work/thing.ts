// Makes one build of the plan: a stone, a home, a flower bed.

import { DOORSTEP, FAR, MIDDLE } from "@gaia/pieces";
import { ownClumps } from "./afar.ts";
import { Painted, type ThingMade, type ThingOrder } from "./form.ts";
import { lookOf } from "./looks.ts";
import { DAYLIGHT, type Site } from "./site.ts";
import { makeTree } from "./tree.ts";

const LEVELS = [DOORSTEP, MIDDLE, ...FAR];

export function makeThing(order: ThingOrder, site: Site): ThingMade {
  const { kind, stature } = order.thing;
  const painted = new Painted(order, site);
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
  const own =
    kind === "flowers" ? ownClumps(name, uses, site, "bed") : undefined;
  return {
    record: painted.record(look),
    clumps: own?.records ?? [],
    afar: {
      ...painted.afar(strokes),
      ...(own ? { roots: own.roots } : { uses }),
    },
    parts: site.newParts(),
  };
}
