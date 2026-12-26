// Everything that grows on a square of ground. Each plant is a placement of a shared
// part, and there is one set of plants for every distance. Close to there is only
// more of what lies underfoot.

import type { Paint, Planter } from "@gaia/forms";
import type { Square } from "../dice.ts";
import type { Ways } from "../ways/ways.ts";
import { flowersOn } from "./bloom.ts";
import { longOn } from "./long.ts";
import { cracksOn, stonesOn, underfootOn } from "./low.ts";
import { Plot } from "./plot.ts";
import { fernsOn, heatherOn, rushesOn, weedsOn } from "./rank.ts";
import { lawnOn, tussocksOn } from "./short.ts";

/** Plants a square of ground. */
export function growOn(
  paint: Paint,
  planter: Planter,
  ways: Ways,
  q: Square,
): void {
  const plot = new Plot(paint, planter, ways, q);
  longOn(plot);
  lawnOn(plot);
  tussocksOn(plot);
  weedsOn(plot);
  fernsOn(plot);
  rushesOn(plot);
  heatherOn(plot);
  if (q.detail === 0) underfootOn(plot);
  if (q.detail < 2) {
    stonesOn(plot);
    cracksOn(plot);
  }
  flowersOn(plot);
}
