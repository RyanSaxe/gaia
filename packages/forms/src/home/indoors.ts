// Inside a house without a roof: a floor gone to grass, fallen timbers, stones, and
// a young birch that came up through the floor.

import { type Vec3, clamp, drawsFrom, fbm, lerp, oneOf } from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import { birches } from "../crowns/index.ts";
import { R } from "../paint/light.ts";
import { bush } from "../paint/masses.ts";
import type { Paint, Parts } from "../paint/paint.ts";
import { gridOf } from "../surface.ts";
import { Matrix4 } from "../three.ts";
import { weeds } from "./beds.ts";
import { LEVEL } from "./borders.ts";
import { flipped } from "./sheets.ts";
import type { Site } from "./site.ts";
import { frameAt, within } from "./space.ts";
import { oak } from "./timber.ts";
import type { Volume } from "./volumes.ts";
import type { Wall } from "./walls.ts";

/** The floor of a room, in the frame of its volume. */
interface Floor {
  readonly x0: number;
  readonly x1: number;
  /** Half its length. */
  readonly z: number;
}

function floorOf(v: Volume): Floor {
  if (v.round) {
    const half = v.radius * 0.7;
    return { x0: -half, x1: half, z: half };
  }
  return { x0: -v.wide[-1] + 0.3, x1: v.wide[1] - 0.3, z: v.l / 2 - 0.3 };
}

const areaOf = (v: Volume): number => (v.round ? 0 : v.l * v.w);

function overgrow(
  site: Site,
  v: Volume,
  { x0, x1, z }: Floor,
  draw: Draw,
): void {
  const { paint, seed, uses } = site;
  const joiner = site.joiner(v.frame);
  const turf = gridOf(
    (a, b) =>
      joiner.at(
        lerp(x0 - 0.3, x1 + 0.3, a),
        0.05 + 0.24 * fbm(a * 4 + seed, b * 5, 3),
        lerp(-z - 0.3, z + 0.3, b),
      ),
    22,
    22,
  );
  paint.washes.push({
    mesh: turf.normal(30)[1] < 0 ? flipped(turf) : turf,
    row: R.lawn,
    shift: -0.14,
    patch: 1,
    rough: 0.24,
  });
  const spot = (): Vec3 => [lerp(x0, x1, draw()), 0.12, lerp(-z, z, draw())];
  const area = (x1 - x0) * z * 2;
  for (let i = 0; i < area * 2.2; i++) {
    const p = joiner.at(...spot());
    if (site.hides(p, v)) continue;
    weeds(uses, draw, [p[0], 0.08, p[2]], 0.6 + 0.8 * draw());
  }
  for (let i = 0; i < 2 + area * 0.12; i++) {
    const p = spot();
    const a = draw() * 6.28;
    const long = 0.8 + 1.6 * draw();
    const end: Vec3 = [
      clamp(p[0] + Math.cos(a) * long, x0, x1),
      p[1] + 0.12 * draw(),
      clamp(p[2] + Math.sin(a) * long, -z, z),
    ];
    const w = 0.12 + 0.05 * draw();
    oak(site, joiner, p, end, w, { isSplit: draw() < 0.5, moss: 1 });
  }
}

/** Lets nature into the rooms that have lost their roofs. Gives back the birch, if there is one. */
export function growIndoors(site: Site, parts: Parts): Paint[] {
  const { plan, care, seed, isHut } = site;
  const trees: Paint[] = [];
  const rooms = plan.volumes
    .filter(
      (v) =>
        site.ruinOf(v).gone >= 0.5 &&
        v.hasOwnRoof &&
        v.skin !== "glass" &&
        v.skin !== "posts",
    )
    .toSorted((a, b) => areaOf(b) - areaOf(a));
  for (const v of rooms) {
    const draw = drawsFrom(seed + 620 + Math.trunc(v.x * 10));
    const floor = floorOf(v);
    overgrow(site, v, floor, draw);
    if (care.broken <= 0.8 || trees.length > 0 || v.round) continue;
    const x = lerp(floor.x0, floor.x1, 0.35 + 0.3 * draw());
    const z = lerp(-floor.z, floor.z, 0.35 + 0.3 * draw());
    const at = site.joiner(v.frame).at(x, 0, z);
    const high = Math.max(v.top * (isHut ? 1.25 : 0.95), 4) + 0.8 * draw();
    const birch = {
      x: at[0],
      z: at[2],
      h: Math.min(9.5, high),
      stems: isHut ? 2 : 3,
      leaves: isHut ? 3000 : 6500,
    };
    trees.push(birches(seed + 7, LEVEL, birch, parts));
  }
  return trees;
}

/** Stones that have come down lie where they fell, with moss and ivy among them. */
export function strewRubble(site: Site): void {
  if (site.care.broken < 0.4) return;
  site.ground.follow(() => {
    const draw = drawsFrom(site.seed + 640);
    for (const wall of site.walls) {
      const isStone = wall.coat !== "boards" && wall.coat !== "logs";
      if (isStone) fallFrom(site, wall, draw);
    }
  });
}

function fallFrom(site: Site, wall: Wall, draw: Draw): void {
  const { broke } = site.ruinOf(wall.volume);
  if (broke === 0) return;
  const joiner = site.joiner(wall.frame);
  for (let i = 0; i < wall.w * 2.2 * broke; i++) {
    const x = (draw() - 0.5) * wall.w;
    const missing = clamp((wall.top(x) - wall.line(x)) / 2.5);
    const p = joiner.at(x, 0, 0.25 + 1.3 * draw() ** 1.8);
    if (draw() > missing || site.hides(p, undefined, 0.1)) continue;
    const s = 0.14 + 0.2 * draw();
    const lies = frameAt(p[0], s * 0.12, p[2], draw() * 6);
    const tilt = new Matrix4().makeRotationX(wobble(draw, 0.7));
    const tone = -0.05 + wobble(draw, 0.14);
    const roll = wobble(draw, 0.5);
    const size: Vec3 = [s * 1.5, s * 0.8, s];
    site.joiner(within(lies, tilt)).box([0, 0, 0], size, R.stone, tone, roll);
    if (draw() >= 0.5) continue;
    const seed = Math.trunc(draw() * 1e5);
    bush(
      site.paint.bags.leaves,
      [p[0] + 0.15, 0, p[2] + 0.1],
      [0.2, 0.16],
      seed,
      { count: 70, size: 0.05, row: oneOf([R.moss, R.ivy], draw) },
    );
  }
}
