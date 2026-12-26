import { drawsFrom, lerp, oneOf } from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import { cylinderOf, discOf } from "../bodies.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { footOf } from "./creeper.ts";
import type { Joiner } from "./joiner.ts";
import type { Hole, Site } from "./site.ts";
import { type Run, steps } from "./space.ts";
import type { Wall } from "./walls.ts";

/** How high one log lies above the last. */
const LOG = 0.27;

/** The stretches of a wall that stand at a height, less the openings. */
function runsAt(
  site: Site,
  wall: Wall,
  joiner: Joiner,
  holes: readonly Hole[],
  y: number,
): Run[] {
  const { w, line, volume } = wall;
  const isOpen = (
    { x: at, y: low, w: wide, h, sill }: Hole,
    x: number,
  ): boolean =>
    Math.abs(at - x) < (sill === undefined ? wide - 0.1 : sill - 0.25) / 2 &&
    y > low + 0.02 &&
    y < low + h;
  const runs: Run[] = [];
  let from: number | undefined;
  for (const x of steps(60, (a) => lerp(-w / 2, w / 2, a))) {
    const stands =
      y + LOG * 0.35 < line(x) &&
      !holes.some((o) => isOpen(o, x)) &&
      !site.hides(joiner.at(x, y, 0.1), volume);
    if (stands) from ??= x;
    else if (from !== undefined) {
      runs.push([from, x]);
      from = undefined;
    }
  }
  return from === undefined ? runs : [...runs, [from, w / 2]];
}

/** Lays logs one on another, chinked with moss, their ends crossing at the corners. */
export function logs(site: Site, wall: Wall, top: number): void {
  const { w, volume, end } = wall;
  const draw = drawsFrom(site.seed + 320 + wall.id);
  const joiner = site.joiner(wall.frame);
  const holes = site.holesIn(wall);
  const isEnd = end !== undefined;
  for (let y = footOf(site) + 0.06; y < top; y += LOG) {
    const past = (y < volume.h ? 0.24 : 0) * (isEnd ? 1 : 0.9);
    for (const [a, b] of runsAt(site, wall, joiner, holes, y)) {
      const x0 = a <= -w / 2 + 0.01 ? a - past : a;
      const x1 = b >= w / 2 - 0.01 ? b + past : b;
      if (x1 - x0 < 0.15) continue;
      log(site, joiner, [x0, x1], y + (isEnd ? LOG / 2 : 0), draw);
    }
  }
}

function log(
  { paint }: Site,
  joiner: Joiner,
  [x0, x1]: Run,
  y: number,
  draw: Draw,
): void {
  const radius = LOG * (0.55 + 0.05 * draw());
  const tone = -0.06 + wobble(draw, 0.1);
  const trunk = cylinderOf(radius, radius * 0.96, x1 - x0, 9)
    .turnedZ(Math.PI / 2)
    .shifted((x0 + x1) / 2, y, -0.02);
  joiner.add(trunk, draw() < 0.3 ? R.timber : R.bark, tone);
  for (const [x, s] of [
    [x0, -1],
    [x1, 1],
  ] as const) {
    const cut = discOf(radius * 0.86, 10)
      .turnedY((s * Math.PI) / 2)
      .shifted(x + s * 0.004, y, -0.02);
    joiner.add(cut, R.timber);
  }
  const n = joiner.way(0, 0, 1);
  for (let x = x0 + 0.1; x < x1; x += 0.16 + 0.2 * draw()) {
    const a = (draw() - 0.3) * 1.5;
    const [sin, cos] = [Math.sin(a), Math.cos(a)];
    paint.bags.solids.add({
      p: joiner.at(x, y + sin * radius, -0.02 + cos * radius),
      n: joiner.way(0, sin, cos),
      dir: joiner.way(1, wobble(draw, 0.05), 0),
      w: 0.1 + 0.16 * draw(),
      h: 0.01 + 0.016 * draw(),
      mark: MARK.streak,
      row: draw() < 0.3 ? R.timber : R.bark,
      tone: tone + 0.02 + (draw() - 0.6) * 0.2,
      face: 0,
      lift: 0.008,
      seed: draw(),
    });
    if (draw() >= 0.5) continue;
    paint.bags.leaves.add({
      p: joiner.at(x, y - LOG / 2, 0.075),
      n,
      dir: joiner.way(1, 0, 0),
      w: 0.09 + 0.08 * draw(),
      h: 0.022 + 0.016 * draw(),
      mark: oneOf([MARK.ragged, MARK.dab], draw),
      row: draw() < 0.7 ? R.moss : R.bark,
      tone: -0.18 + 0.1 * draw(),
      face: 0.1,
      lift: 0.01,
      seed: draw(),
    });
  }
}
