// The yards of a land, painted: a gate, a hedge, fence or wall that follows the ground,
// beds, and signs that say who lives there. The path from the door is a way of the
// ground. A home's importance says how much there is in one, and its quality how it is kept.

import {
  type Yard as Garden,
  Paint,
  type Parts,
  type Post,
  Site,
  fence,
  gate,
  hedge,
  spaced,
  wall,
  wilds,
} from "@gaia/forms";
import { clamp, drawsFrom } from "@gaia/numbers";
import type { Land } from "../relief/land.ts";
import type { Near } from "../relief/stones.ts";
import { signsOn } from "../signs/board.ts";
import { cornerBush, plantBeds } from "./plants.ts";
import { join, keptAt, thin } from "./thinned.ts";
import { topsOf } from "./tops.ts";
import { type Run, type Yard, toPath } from "./yard.ts";

/** How many marks a yard aims for near the eye, by its home's importance. */
const MOST = [9000, 17000, 25000, 32000, 40000] as const;

/** An empty garden for one yard. */
function gardenOf(y: Yard, land: Land, parts: Parts, detail: Near): Garden {
  const clear = y.care > 0 ? 0.95 : 0.5;
  return {
    parts,
    firm: new Site(new Paint(parts)),
    loose: new Site(new Paint(parts)),
    draw: drawsFrom(y.seed),
    height: land.height,
    age: (4 - y.care) as Garden["age"],
    seed: y.seed % 100,
    detail,
    isShut: (x, z) => toPath(y.path, x, z) < clear,
  };
}

const longOf = ({ points }: Run): number =>
  points.reduce((sum, [x, z], i) => {
    const before = points[i - 1];
    if (before === undefined) return sum;
    return sum + Math.hypot(x - before[0], z - before[1]);
  }, 0);

/** Hedges, fences and walls. They are painted first, so whoever asks what stands there paints the same ones. */
function edgesOn(garden: Garden, { runs }: Yard, most: number): void {
  const hedges = runs.reduce(
    (sum, run) => sum + (run.of === "hedge" ? longOf(run) : 0),
    0,
  );
  for (const run of runs) {
    const { of } = run;
    if (of === "hedge") {
      hedge(garden, { ...run, share: (0.22 * most * longOf(run)) / hedges });
    } else if (of === "wall") wall(garden, run);
    else fence(garden, { ...run, of });
  }
}

/** What grows by itself, and what the household has planted. */
function plantOn(garden: Garden, y: Yard, land: Land): void {
  for (const spot of y.spots) {
    const { of, x, z, size } = spot;
    if (of === "bush") cornerBush(garden, spot);
    else wilds(garden, x, z, size * 1.1, of);
  }
  if (garden.detail === 2) return;
  const ground = {
    height: land.height,
    normal: land.normal,
    tone: (): number => -0.09,
    onPath: (x: number, z: number): number =>
      toPath(y.path, x, z) < 0.6 ? 1 : 0,
  };
  const loose = { ...garden, firm: garden.loose };
  plantBeds(loose, ground, y.plants, y.seed);
}

/** Paints one yard in world space, or gives nothing back where it has no edge, plant or bush. */
export function yardPaint(
  y: Yard,
  land: Land,
  parts: Parts,
  detail: Near,
): Paint | undefined {
  if (y.runs.length + y.plants.length + y.spots.length === 0) return undefined;
  const most = MOST[y.rank] as number;
  const garden = gardenOf(y, land, parts, detail);
  edgesOn(garden, y, most);
  if (y.gate) gate(garden, y.gate);
  if (detail < 2 && y.signs) signsOn(garden, y.signs, y.seed);
  plantOn(garden, y, land);
  const firm = garden.firm.paint;
  const loose = garden.loose.paint;
  // Edges choose their own marks for each detail. Flowers, bushes and weeds are loose and share what is left.
  const room = clamp((most - firm.marks) / loose.marks, 0.75);
  const isNear = detail === 0;
  thin(loose, (bag) => room * keptAt(bag, detail), isNear ? 1.2 : 2.1);
  // Whatever is still over the budget comes evenly off the firm things, too little for a leaf to look larger.
  const left = (): number => clamp((most - loose.marks) / firm.marks, 0.78);
  if (isNear) thin(firm, left, 1.13);
  else thin(firm, (bag) => (bag === "leaves" ? 1 : keptAt(bag, detail)), 2.1);
  join(firm, loose);
  return firm;
}

/** The edges that stop a walker in a yard, in world space. Every path and gate is left open. A fence stops nobody where its rails are gone, nor a wall where it has fallen to a few stones: each stretch is as tall as what is painted there. */
export function yardSolids(y: Yard, land: Land, parts: Parts): Post[] {
  const garden = gardenOf(y, land, parts, 0);
  const { height } = land;
  edgesOn(garden, y, MOST[y.rank] as number);
  const topAt = topsOf(garden.firm.paint, height);
  return y.runs.flatMap(({ of, points }) =>
    spaced(points, 0.3).flatMap(([x, z]): Post[] => {
      const tall = topAt(x, z);
      if (tall <= 0.3 || toPath(y.path, x, z) <= 0.75) return [];
      const radius = of === "hedge" ? 0.36 : 0.12;
      return [{ at: [x, height(x, z), z], radius, height: tall }];
    }),
  );
}
