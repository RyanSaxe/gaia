// Cobbles where a way runs through a village: courses of squared stones across it,
// laid tight and worn to one surface, between two lines of larger flat stones.

import { MARK, R } from "@gaia/forms";
import { fbm, noise, oneOf, smooth } from "@gaia/numbers";
import { UP } from "../../relief/stones.ts";
import type { Row } from "../covers.ts";
import { dice, isIn, scattered } from "../dice.ts";
import { roundLine } from "../masonry.ts";
import { type Cut, type Site, blades, eachStride } from "./site.ts";
import type { Walk } from "./walk.ts";
import { LIFT } from "./ways.ts";

/** Meters from one course to the next. */
const GAP = 0.165;
const JOINT = 0.014;

/** Warm stones and cool ones lie in drifts, as the cartloads came, never one by one. They differ in hue and hardly in light. */
const kindAt = (x: number, z: number, roll: number): Row =>
  0.88 * fbm(x / 2.1 + 9, z / 2.1 + 31, 2) + 0.12 * roll < 0.5
    ? "stone"
    : "earth";
const toneAt = (x: number, z: number, roll: number): number =>
  -0.055 + 0.085 * (roll - 0.5) + 0.12 * (fbm(x / 1.8, z / 1.8 + 60, 2) - 0.5);

/** Whether a stone lies there. Cobbles begin with a few and end with all of them. */
function liesAt(
  { ways, q }: Site,
  x: number,
  z: number,
  roll: number,
): boolean {
  if (!isIn(q, x, z)) return false;
  const care = ways.field.one("quality", x, z);
  const share = smooth(0.12, 0.6, ways.village(x, z));
  return roll < share * (0.99 - 0.4 * smooth(0.5, 0, care));
}

function coursesOn(site: Site, cut: Cut): void {
  const { ways, stones, q } = site;
  const { walk } = cut;
  const half = walk.half * 0.9;
  const lift = LIFT[q.detail];
  eachStride(cut, GAP, (k, s) => {
    const draw = dice(ways.field.ground.seed, walk.id, k, 83);
    const c = walk.at(s);
    const next = walk.at(Math.min(walk.length, s + GAP));
    const isStep = ways.tread(walk, s) !== undefined;
    // Each course bows a little and starts at its own place, so no joint runs on into the next.
    for (let o = -half - 0.1 * draw(); o < half;) {
      const w = (GAP * (0.75 + 1.1 * draw() * draw() + 0.2 * draw())) / 2;
      const m = o + w;
      const bow =
        0.07 * Math.cos((m / half) * 1.5) +
        0.03 * (noise(m * 2 + 7, s / 1.7) - 0.5) +
        0.014 * (draw() - 0.5);
      const x = c.x - c.dz * m + c.dx * bow;
      const z = c.z + c.dx * m + c.dz * bow;
      const roll = draw();
      const light = draw();
      const hue = draw();
      const tx = (draw() - 0.5) * 0.05;
      const tz = (draw() - 0.5) * 0.05;
      // On the inside of a bend the courses crowd, so each stone takes only the length that is there.
      const room = Math.hypot(
        next.x - next.dz * m - (c.x - c.dz * m),
        next.z + next.dx * m - (c.z + c.dx * m),
      );
      const long = (room - JOINT) / 2 + 0.006 * (draw() - 0.5);
      const line = roundLine(draw, w - JOINT / 2, Math.max(0.03, long), {
        power: 3.4,
        wobble: 0.06,
        n: q.detail === 0 ? 16 : 8,
      });
      o += w * 2;
      if (isStep || ways.wear(x, z) < 0.4) continue;
      if (!liesAt(site, x, z, roll)) continue;
      const y = ways.foot(x, z) + lift + 0.006 + 0.007 * light;
      stones.lay(
        line,
        { at: [x, y, z], along: [-c.dz, 0, c.dx], up: [tx, 1, tz] },
        kindAt(x, z, hue),
        toneAt(x, z, light),
        { lip: 0.012, crown: 0.002, bump: 0, rings: 3 },
      );
    }
  });
}

/** Whether a stone of the kerb lies at a place beside a way: where the way has its whole width and is the nearest. */
const isRim = (
  site: Site,
  walk: Walk,
  s: number,
  [x, z]: readonly [number, number],
  roll: number,
): boolean =>
  site.ways.whole({ walk, s }) >= 0.9 &&
  liesAt(site, x, z, roll) &&
  site.ways.on(x, z)?.walk === walk;

/** The kerb: long flat stones along both rims, sunk so that turf lies over their outer half. */
function kerbOn(site: Site, cut: Cut, side: 1 | -1): void {
  const { ways, stones, q } = site;
  const { walk } = cut;
  const { field } = ways;
  const half = walk.half * 0.9;
  eachStride(cut, 0.42, (k, s) => {
    const draw = dice(field.ground.seed, walk.id, k, side > 0 ? 91 : 92);
    const c = walk.at(s);
    const o = side * (half + 0.05 + 0.03 * (draw() - 0.5));
    const x = c.x - c.dz * o;
    const z = c.z + c.dx * o;
    const roll = draw();
    if (ways.tread(walk, s) !== undefined || ways.isWet(x, z)) return;
    if (!isRim(site, walk, s, [x, z], roll * 1.1)) return;
    const line = roundLine(draw, 0.2 + 0.005 * draw(), 0.085 + 0.03 * draw(), {
      power: 6,
      wobble: 0.03,
      n: q.detail === 0 ? 22 : 10,
    });
    const y = ways.foot(x, z) + LIFT[q.detail] + 0.008 + 0.008 * draw();
    const up = [(draw() - 0.5) * 0.06, 1, (draw() - 0.5) * 0.06] as const;
    const row = kindAt(x, z, draw());
    const care = field.one("quality", x, z);
    const tone = toneAt(x, z, draw()) - 0.02 - 0.06 * smooth(0.5, 0, care);
    const bed = { at: [x, y, z], along: [c.dx, 0, c.dz], up } as const;
    stones.lay(line, bed, row, tone, {
      lip: 0.014,
      thick: 0.1,
      bump: 0.004,
      rings: 4,
    });
    const lush = smooth(0.35, 0.6, noise(s / 1.3 + 7, side * 3 + walk.id));
    for (let i = 0; i < (q.detail === 0 ? 6 : 2) * lush; i++) {
      const u = (draw() - 0.5) * 0.42;
      const v = side * (0.09 + 0.08 * draw());
      const px = x + c.dx * u - c.dz * v;
      const pz = z + c.dz * u + c.dx * v;
      blades(site, draw, [px, ways.foot(px, pz) + 0.01, pz], {
        long: 0.04 + 0.08 * draw() * draw(),
        lean: [
          c.dz * side * 0.3 + (draw() - 0.5) * 0.5,
          -c.dx * side * 0.3 + (draw() - 0.5) * 0.5,
        ],
        tone: -0.01,
        spread: 0.09,
      });
    }
  });
}

/** Broad worn passages across many stones at once, so the road reads as one thing. */
function passagesOn({ paint, ways, q }: Site, { walk }: Cut): void {
  scattered(q, ways.field.ground.seed, 0.42, 93, (x, z, draw) => {
    const on = ways.on(x, z);
    if (on?.walk !== walk || ways.wear(x, z) < 0.6) return;
    if (ways.village(x, z) < 0.6) return;
    if (ways.tread(walk, on.s) !== undefined) return;
    const c = walk.at(on.s);
    const w = 0.28 + 0.34 * draw();
    paint.bags.stains.add({
      p: [x, ways.foot(x, z) + LIFT[q.detail] + 0.022, z],
      n: UP,
      dir: [c.dx + (draw() - 0.5) * 0.5, 0, c.dz + (draw() - 0.5) * 0.5],
      w,
      h: w * 0.5,
      mark: MARK.dab,
      row: R[kindAt(x, z, draw())],
      tone: toneAt(x, z, draw()) + 0.02,
      face: 0,
      lift: 0.01,
      seed: draw(),
    });
  });
}

/** Moss and short grass in the joints of all cobbles in a square. It is laid once for every cobbled way there, so where two meet it is twice as thick. */
function jointsOn(site: Site): void {
  const { paint, ways, q } = site;
  const { field } = ways;
  scattered(q, field.ground.seed, 0.16, 84, (x, z, draw) => {
    if (ways.wear(x, z) < 0.4 || ways.village(x, z) < 0.45) return;
    const from = 0.56 + 0.12 * field.one("quality", x, z);
    if (noise(x * 1.3 + 8, z * 1.3) < from) return;
    const y = ways.foot(x, z);
    if (draw() < 0.4) {
      const long = 0.025 + 0.03 * draw();
      blades(site, draw, [x, y + 0.01, z], { long, many: 4, spread: 0.04 });
      return;
    }
    paint.bags.grass.add({
      p: [x, y + LIFT[0] + 0.004, z],
      n: UP,
      dir: [draw() - 0.5, 0, draw() - 0.5],
      w: 0.03 + 0.03 * draw(),
      h: 0.02,
      mark: oneOf([MARK.birch, MARK.leaves], draw),
      row: R.moss,
      tone: -0.07 + 0.05 * draw(),
      face: 0,
      lift: 0.004,
      seed: draw(),
    });
  });
}

/** Lays the cobbles of a way, where it has any. */
export function cobblesOn(site: Site, cut: Cut): void {
  const { ways, q } = site;
  const { x, z } = cut.walk;
  const isLaid = (i: number): boolean =>
    ways.village(x[i] as number, z[i] as number) > 0.1;
  if (!cut.own.some(isLaid)) return;
  coursesOn(site, cut);
  kerbOn(site, cut, -1);
  kerbOn(site, cut, 1);
  passagesOn(site, cut);
  if (q.detail === 0) jointsOn(site);
}
