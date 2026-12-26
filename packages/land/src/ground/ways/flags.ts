// Single stones a stride apart through the grass, and old flat stones sunk in the
// earth of a trodden way.

import { noise, oneOf, smooth } from "@gaia/numbers";
import { dice, isIn } from "../dice.ts";
import { type Cut, type Site, eachStride, slab } from "./site.ts";

/** Single stones a stride apart, wandering a little from side to side. */
export function steppingOn(site: Site, cut: Cut): void {
  const { ways, q } = site;
  const { walk } = cut;
  const { field } = ways;
  eachStride(cut, 0.66, (k, middle) => {
    const draw = dice(field.ground.seed, walk.id, k, 81);
    const s = middle + 0.16 * (draw() - 0.5);
    const c = walk.at(s);
    const o = (k % 2 === 1 ? 1 : -1) * 0.1 + (draw() - 0.5) * 0.14;
    const x = c.x - c.dz * o;
    const z = c.z + c.dx * o;
    const care = field.one("quality", x, z);
    if (!isIn(q, x, z) || ways.steep(walk, s) > 0.45) return;
    if (ways.isWet(x, z) || draw() < 0.4 * smooth(0.4, 0, care)) return;
    const a = 0.23 + 0.1 * draw();
    slab(site, draw, {
      x,
      z,
      a,
      b: a * (0.72 + 0.2 * draw()),
      way: [-c.dz, c.dx],
      row: oneOf(["stone", "earth", "stone"] as const, draw),
      tone: -0.02 + (draw() - 0.5) * 0.07,
      proud: 0.034 - 0.014 * smooth(0.5, 0, care),
    });
  });
}

/** Old flat stones along the walking line of a trodden way, in runs, close in value to the earth. */
export function sunkOn(site: Site, cut: Cut): void {
  const { ways, q } = site;
  const { walk } = cut;
  const { field } = ways;
  const isOpen = (x: number, z: number): boolean =>
    isIn(q, x, z) &&
    ways.wear(x, z) > 0.5 &&
    ways.village(x, z) < 0.2 &&
    ways.deckAt(x, z) === undefined;
  eachStride(cut, 0.56, (k, s) => {
    const draw = dice(field.ground.seed, walk.id, k, 82);
    const c = walk.at(s);
    const run =
      0.8 * noise(s / 7 + 4, walk.id * 7 + 0.5) +
      0.2 * noise(s / 1.3, walk.id) +
      0.16 *
        Math.max(field.one("village", c.x, c.z), field.one("wet", c.x, c.z));
    if (run < 0.57 || ways.steep(walk, s) > 0.3) return;
    const wide = walk.half * 0.62;
    const isPair = draw() < 0.35 + 0.8 * (run - 0.57);
    const big = 0.55 + 0.85 * draw();
    for (let i = 0; i < (isPair ? 2 : 1); i++) {
      const o = isPair
        ? (i === 1 ? 1 : -1) * wide * (0.42 + 0.25 * draw())
        : (draw() - 0.5) * wide;
      const u = (draw() - 0.5) * 0.16;
      const x = c.x - c.dz * o + c.dx * u;
      const z = c.z + c.dx * o + c.dz * u;
      const a = Math.min(0.38, (isPair ? 0.19 : 0.25) * big + 0.05 * draw());
      if (!isOpen(x, z)) continue;
      slab(site, draw, {
        x,
        z,
        a,
        b: a * (0.6 + 0.34 * draw()),
        way: [-c.dz, c.dx],
        row: draw() < 0.7 ? "earth" : "stone",
        tone: -0.04 + (draw() - 0.5) * 0.06,
        proud: 0.02 + 0.012 * draw(),
      });
    }
  });
}
