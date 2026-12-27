// Trodden earth close to, and the turf at its edge.

import { MARK, R, normalized, tipped } from "@gaia/forms";
import {
  type Vec3,
  clamp,
  fbm,
  lerp,
  noise,
  oneOf,
  smooth,
} from "@gaia/numbers";
import { UP } from "../../relief/stones.ts";
import { dice, isIn, scattered } from "../dice.ts";
import { levelOf } from "../even.ts";
import { RUN, rim } from "../plants/lawn.ts";
import { earthAt, rowOf } from "../skin.ts";
import { type Site, blades } from "./site.ts";
import type { Walk } from "./walk.ts";
import { LIFT, type On } from "./ways.ts";

/** How much a place on a cart road is one of its two ruts. */
const rutOf = ({ walk: { half }, off }: On): number =>
  half > 0.8 ? smooth(0.2, 0.05, Math.abs(Math.abs(off) / half - 0.52)) : 0;

/** Broad warm and cool touches laid along the way. Feet polish its middle pale, and wheels press two soft ruts. */
function touchesOn({ paint, ways, q }: Site): void {
  const { field } = ways;
  scattered(q, field.ground.seed, 0.3, 85, (x, z, draw) => {
    const on = ways.on(x, z);
    if (on === undefined || ways.wear(x, z) < 0.8) return;
    if (ways.steep(on.walk, on.s) > 0.75 || ways.village(x, z) > 0.5) return;
    const c = on.walk.at(on.s);
    const w = 0.16 + 0.26 * draw();
    const middle = smooth(0.7, 0.1, Math.abs(on.off) / on.walk.half);
    const drift = fbm(x / 1.4 + 3, z / 1.4 + 8, 2) - 0.5;
    paint.bags.stains.add({
      p: [x, ways.foot(x, z) + LIFT[0] + 0.004, z],
      n: UP,
      dir: [c.dx + (draw() - 0.5) * 0.4, 0, c.dz + (draw() - 0.5) * 0.4],
      w,
      h: w * 0.4,
      mark: MARK.dab,
      row: R[oneOf(["earth", "earth", "stone"] as const, draw)],
      tone:
        field.tone(x, z) * 0.4 -
        0.02 +
        0.045 * middle -
        0.07 * rutOf(on) +
        0.16 * drift +
        (draw() - 0.5) * 0.05,
      face: 0,
      lift: 0.004,
      seed: draw(),
    });
  });
}

/** Grit, worked to the sides of the way. */
function gritOn({ paint, ways, q }: Site): void {
  scattered(q, ways.field.ground.seed, 0.13, 86, (x, z, draw) => {
    const on = ways.on(x, z);
    if (on === undefined || ways.wear(x, z) < 0.45) return;
    const side = smooth(0.2, 0.8, Math.abs(on.off) / on.walk.half);
    const company = smooth(0.5, 0.68, noise(x * 1.7 + 11, z * 1.7));
    if (draw() > 0.75 * company * lerp(0.35, 1, side)) return;
    if (ways.village(x, z) > 0.3) return;
    const w = 0.007 + 0.026 * draw() ** 3;
    paint.bags.solids.add({
      p: [x, ways.foot(x, z) + LIFT[0] + w * 0.3, z],
      n: [-0.2, 0.9, 0.3],
      dir: [draw() - 0.5, 0, draw() - 0.5],
      w: w * 1.3,
      h: w * 0.8,
      mark: MARK.dab,
      row: R[oneOf(["earth", "stone"] as const, draw)],
      tone: -0.05 + (draw() - 0.5) * 0.13,
      face: 0.5,
      lift: 0.004,
      seed: draw(),
    });
  });
}

/** What is seen of the earth of the ways only from close by. */
export function troddenOn(site: Site): void {
  touchesOn(site);
  gritOn(site);
}

/** How worn the ground is where the tufts of a rim stand. */
const RIM = 0.24;

/** One side of a way, as distances out from its middle. */
class Rim {
  readonly #site: Site;
  readonly #walk: Walk;
  readonly #side: 1 | -1;

  constructor(site: Site, walk: Walk, side: 1 | -1) {
    this.#site = site;
    this.#walk = walk;
    this.#side = side;
  }

  #bareAt(s: number, o: number): number {
    const e = this.#side;
    const m = this.#walk.at(clamp(s, 0, this.#walk.length));
    return this.#site.ways.wear(m.x - m.dz * o * e, m.z + m.dx * o * e);
  }

  /** The next place from `from` outward where bare earth turns to turf or turf to bare earth. */
  next(s: number, from: number): number | undefined {
    const wide = this.#walk.half + 0.6;
    let was = this.#bareAt(s, from);
    for (let o = from + 0.05; o <= wide; o += 0.05) {
      const m = this.#bareAt(s, o);
      if (m > RIM !== was > RIM) {
        return o - 0.05 * ((RIM - m) / (was - m || 1));
      }
      was = m;
    }
    return undefined;
  }

  /** Lays the tufts of the `k`th run of the way, wherever it turns from bare to green. */
  run(k: number, s: number): void {
    const { ways, q } = this.#site;
    const walk = this.#walk;
    const e = this.#side;
    const { seed } = ways.field.ground;
    const draw = dice(seed, walk.id, k, e > 0 ? 88 : 89);
    const c = walk.at(s);
    for (let o = this.next(s, 0); o !== undefined; o = this.next(s, o + 0.05)) {
      const x = c.x - c.dz * o * e;
      const z = c.z + c.dx * o * e;
      if (!isIn(q, x, z) || ways.on(x, z)?.walk !== walk) continue;
      // It follows the rim, which wanders beside the way.
      const near = Math.max(0, o - 0.2);
      const a = this.next(s - RUN / 2, near) ?? o;
      const b = this.next(s + RUN / 2, near) ?? o;
      const skew = Math.atan2(clamp(b - a, -0.4, 0.4) * e, RUN);
      const [cos, sin] = [Math.cos(skew), Math.sin(skew)];
      const dx = c.dx * cos - c.dz * sin;
      const dz = c.dz * cos + c.dx * sin;
      this.#tuft(draw, k, [x, z], Math.atan2(-dz * e, dx * e));
    }
  }

  #tuft(
    draw: () => number,
    k: number,
    [x, z]: readonly [number, number],
    yaw: number,
  ): void {
    const { ways, planter } = this.#site;
    const { height } = ways.field.ground;
    const long = noise(x * 0.9 + 31, z * 0.9 + 4);
    const spot = ways.field.spot(x, z);
    const earth = earthAt(spot);
    const row = rowOf(earth, spot, 0.4 * draw());
    const up: Vec3 = normalized([
      (height(x - 0.3, z) - height(x + 0.3, z)) / 0.6,
      1,
      (height(x, z - 0.3) - height(x, z + 0.3)) / 0.6,
    ]);
    const look = (k % 2) * 12 + Math.floor(draw() * 12);
    const most = long < 0.7 ? 1 : 2;
    rim(planter, long < 0.48 ? 0 : most, look, {
      p: [x, spot.y, z],
      turn: tipped(up, yaw),
      tone: earth.tone + levelOf(spot, row) - 0.015,
      row: R[row],
      full: clamp(0.25 + 0.65 * long),
      size: lerp(0.94, 1.06, draw()),
      light: spot.n,
    });
  }
}

/** Tufts of every length along both rims of a way and of the grass between its ruts. */
function rimsOn(site: Site): void {
  const { ways, q } = site;
  for (const walk of ways.walks) {
    const reach = q.size / 2 + walk.half + 0.6;
    if (walk.isStepping || !walk.isNear(q.x, q.z, reach)) continue;
    const [left, right] = [new Rim(site, walk, -1), new Rim(site, walk, 1)];
    for (let k = 0; (k + 0.5) * RUN < walk.length; k++) {
      const s = (k + 0.5) * RUN;
      const { x, z } = walk.at(s);
      if (Math.abs(x - q.x) > reach || Math.abs(z - q.z) > reach) continue;
      left.run(k, s);
      right.run(k, s);
    }
  }
}

/** A soft line of shade on the earth, under the turf's edge. */
function shadeOn({ paint, ways, q }: Site): void {
  scattered(q, ways.field.ground.seed, 0.17, 87, (x, z, draw) => {
    const on = ways.on(x, z);
    if (on === undefined || on.walk.isStepping) return;
    const wear = ways.wear(x, z);
    if (wear < 0.42 || wear > 0.86) return;
    const c = on.walk.at(on.s);
    const w = 0.09 + 0.09 * draw();
    paint.bags.stains.add({
      p: [x, ways.foot(x, z) + LIFT[0] + 0.003, z],
      n: UP,
      dir: [c.dx, 0, c.dz],
      w,
      h: w * 0.4,
      mark: MARK.dab,
      row: R.soil,
      tone: -0.14 + (draw() - 0.5) * 0.05,
      face: 0,
      lift: 0.004,
      seed: draw(),
    });
  });
}

/** Touches of turf laid over its own rim, so the edge is painted and never blurred. */
function turfOn({ paint, ways, q }: Site): void {
  const { field } = ways;
  scattered(q, field.ground.seed, 0.052, 90, (x, z, draw) => {
    const on = ways.on(x, z);
    if (on === undefined || on.walk.isStepping) return;
    const wear = ways.wear(x, z);
    if (wear < 0.04 || wear > 0.44 + 0.3 * noise(x * 1.4 + 9, z * 1.4)) return;
    const s = field.spot(x, z);
    const earth = earthAt(s);
    const row = rowOf(earth, s, draw());
    const w = 0.03 + 0.05 * draw();
    paint.bags.grass.add({
      p: [x, s.y + LIFT[0] + 0.008, z],
      n: s.n,
      dir: [draw() - 0.5, 0, draw() - 0.5],
      w,
      h: w * 0.62,
      mark: oneOf([MARK.ragged, MARK.birch, MARK.leaves], draw),
      row: R[row],
      tone: earth.tone + levelOf(s, row) - 0.01 + (draw() - 0.5) * 0.03,
      face: 0,
      lift: 0.006,
      seed: draw(),
    });
  });
}

/** Small islands of grass in the bare earth of a way. */
function islandsOn(site: Site): void {
  const { ways, q } = site;
  scattered(q, ways.field.ground.seed, 0.6, 89, (x, z, draw) => {
    if (ways.wear(x, z) <= 0.6 || draw() >= 0.35) return;
    if (ways.village(x, z) >= 0.3) return;
    for (let i = 0; i < 4; i++) {
      const a = x + (draw() - 0.5) * 0.24;
      const b = z + (draw() - 0.5) * 0.24;
      const long = 0.025 + 0.04 * draw();
      blades(site, draw, [a, ways.foot(a, b), b], { long, spread: 0.08 });
    }
  });
}

/** The turf's edge: a soft line of shade on the earth, and tufts of every length leaning over it. */
export function edgeOn(site: Site): void {
  const isNear = site.q.detail === 0;
  if (isNear) shadeOn(site);
  rimsOn(site);
  if (!isNear) return;
  turfOn(site);
  islandsOn(site);
}
