// Steps where a way climbs: a flight cut into the bank, for each step a level tread of
// trodden earth with flat stones along its lip, and turf over both ends.

import { MARK, R } from "@gaia/forms";
import { type Vec3, clamp, lerp, smooth } from "@gaia/numbers";
import type { Draw } from "../../relief/stones.ts";
import { dice, isIn } from "../dice.ts";
import { type Work, roundLine } from "../masonry.ts";
import { type Cut, type Site, type Way, blades, wornTop } from "./site.ts";
import { Strip, wearStrip } from "./strip.ts";
import { STEP } from "./tracks.ts";
import type { Walk } from "./walk.ts";
import { BANK, LIFT, RISE, type Ways } from "./ways.ts";

/** One step while it is built. */
interface Step {
  readonly walk: Walk;
  /** The middle of its riser, and meters along the way to it. */
  readonly x: number;
  readonly z: number;
  readonly s: number;
  /** Which way along the walk it climbs, the way it climbs over the ground, and the way it runs. */
  readonly up: number;
  readonly d: Way;
  readonly side: Way;
  /** The height of its tread, and how deep that is. */
  readonly top: number;
  readonly run: number;
  /** Half its width. */
  readonly wide: number;
  readonly care: number;
  /** How far its stones have slipped, 0 to 1. */
  readonly slip: number;
}

/** The earth of a step: a riser, a level tread, and at both ends a shoulder of turf falling to the land. */
function earthOf(
  strip: Strip,
  height: (x: number, z: number) => number,
  lift: number,
  { walk, s, up, wide, top, run }: Step,
): void {
  const outer = [wide + 0.02, wide + 0.22, wide + BANK];
  const across = [
    -wide - BANK,
    -wide - 0.22,
    -wide - 0.02,
    -wide * 0.5,
    0,
    wide * 0.5,
    ...outer,
  ];
  const rows = [
    [0, -RISE - 0.03],
    [0.015, 0],
    [run * 0.5, 0],
    [run + 0.03, 0],
  ] as const;
  const first = strip.count;
  for (const [along, down] of rows) {
    const m = walk.at(clamp(s + up * along, 0, walk.length));
    for (const o of across) {
      const x = m.x - m.dz * up * o;
      const z = m.z + m.dx * up * o;
      const h = height(x, z) + lift;
      const isRiser = down < 0;
      const y = lerp(
        Math.max(isRiser ? h - 0.02 : h, top) + down,
        h - (isRiser ? 0.04 : 0),
        smooth(wide, wide + BANK, Math.abs(o)),
      );
      strip.positions.push(x, y, z);
    }
  }
  const n = across.length;
  for (let k = 0; k < rows.length - 1; k++) {
    for (let o = 0; o < n - 1; o++) {
      const e = first + k * n + o;
      strip.index.push(e, e + 1, e + n, e + 1, e + n + 1, e + n);
    }
  }
}

/** One stone of a lip: how long it is, how deep, and where it lies along the step. */
interface Lipstone {
  readonly long: number;
  readonly deep: number;
  readonly middle: number;
}

function stoneOn(
  site: Site,
  draw: Draw,
  { x, z, d, side, top, slip }: Step,
  { long, deep, middle }: Lipstone,
): void {
  const { paint, stones, q } = site;
  const into = deep - 0.025;
  const tilt = 0.012 + 0.16 * slip;
  const skew = (draw() - 0.5) * (0.02 + 0.14 * slip);
  const at: Vec3 = [
    x + side[0] * middle + d[0] * into,
    top + 0.014 + (draw() - 0.5) * 0.012 - 0.05 * slip * draw(),
    z + side[1] * middle + d[1] * into,
  ];
  const along: Vec3 = [side[0] + d[0] * skew, 0, side[1] + d[1] * skew];
  const n = q.detail === 0 ? 36 : 16;
  const shape = { power: 9, wobble: 0.012, n };
  const line = roundLine(draw, long / 2 - 0.004, deep, shape);
  const up: Vec3 = [(draw() - 0.5) * tilt, 1, (draw() - 0.5) * tilt];
  const tone = 0.055 + (draw() - 0.5) * 0.05;
  const work: Work = {
    lip: 0.011,
    thick: RISE + 0.05,
    bump: 0.005,
    seed: draw() * 50,
  };
  stones.lay(line, { at, along, up }, "earth", tone, work);
  wornTop(site, draw, { at, along }, [long / 2, deep], 0.05 + 0.4 * slip);
  // The riser is one cool plane.
  for (let k = 0; k < 3; k++) {
    const w = 0.12 + 0.1 * draw();
    const u = (draw() - 0.5) * (long - 0.2);
    const out = deep + 0.004;
    paint.bags.stains.add({
      p: [
        at[0] + side[0] * u - d[0] * out,
        top - 0.4 * RISE - 0.3 * RISE * draw(),
        at[2] + side[1] * u - d[1] * out,
      ],
      n: [-d[0], 0.1, -d[1]],
      dir: [side[0], 0, side[1]],
      w,
      h: 0.045,
      mark: MARK.dab,
      row: R.stone,
      tone: -0.2 + (draw() - 0.5) * 0.03,
      face: 0,
      lift: 0.005,
      seed: draw(),
    });
  }
}

/** The stones along a lip: long, flat, tight against each other, and a little shorter or longer than the step below. Gives back how far they reach to each side. */
function lipOn(site: Site, draw: Draw, step: Step): number {
  const { x, z, d, side, top, run, care, slip } = step;
  const reach = step.wide * (0.9 + 0.15 * draw());
  const shift = (draw() - 0.5) * 0.07;
  const deep = Math.min(0.17, run * 0.45) * (0.88 + 0.2 * draw());
  /** A little grass roots where a stone meets the earth behind it. */
  const rootsAt = (o: number, long: number): void => {
    for (let k = 0; k < 4; k++) {
      if (draw() >= 0.35 + 0.65 * slip) continue;
      const e = o + long * draw();
      const f = deep - 0.025 + deep;
      const px = x + side[0] * e + d[0] * f;
      const pz = z + side[1] * e + d[1] * f;
      blades(site, draw, [px, top - 0.02, pz], {
        long: 0.03 + 0.05 * draw() * (1 + slip),
        many: 4,
        lean: [-d[0] * 0.2, -d[1] * 0.2],
        tone: -0.02,
      });
    }
  };
  for (let o = -reach; o < reach - 0.05;) {
    const own = 0.42 + 0.6 * draw();
    const long = reach - o - own < 0.38 ? reach - o : own;
    const isGone = draw() < 0.34 * smooth(0.45, 0, care);
    const stone = { long, deep, middle: o + long / 2 + shift };
    // The skew of a stone that is gone is drawn all the same.
    if (isGone) draw();
    else stoneOn(site, draw, step, stone);
    if (site.q.detail === 0) rootsAt(o, long);
    o += long;
  }
  return reach;
}

/** The bank grows over both ends: long tufts from its shoulder, leaning in, and a few low leaves. */
function shouldersOn(
  site: Site,
  draw: Draw,
  { x, z, d, side, run, slip }: Step,
  reach: number,
): void {
  const { ways, q } = site;
  for (const e of [-1, 1]) {
    for (let k = 0; k < (q.detail === 0 ? 60 : 18); k++) {
      const o = e * (reach - 0.16 + 0.5 * draw() ** 1.2);
      const f = -0.04 + (run + 0.06) * draw();
      const px = x + side[0] * o + d[0] * f;
      const pz = z + side[1] * o + d[1] * f;
      const y = ways.foot(px, pz) + LIFT[q.detail] - 0.02;
      blades(site, draw, [px, y, pz], {
        long: 0.08 + 0.16 * draw() * draw() + 0.05 * slip,
        lean: [-side[0] * e * 0.45, -side[1] * e * 0.45],
        tone: -0.01,
        spread: 0.1,
      });
    }
  }
}

/** Where a way passes the heights of its steps between two samples, in meters along it. */
function risersOf(walk: Walk, i: number): { level: number; s: number }[] {
  if (i + 1 >= walk.count) return [];
  const a = walk.y(i) / RISE;
  const b = walk.y(i + 1) / RISE;
  const out: { level: number; s: number }[] = [];
  for (let level = Math.ceil(Math.min(a, b)); level < Math.max(a, b); level++) {
    out.push({ level, s: (i + (level - a) / (b - a)) * STEP });
  }
  return out;
}

function stepAt(
  { ways, q }: Site,
  walk: Walk,
  s: number,
  up: number,
): Step | undefined {
  const c = walk.at(s);
  if (!isIn(q, c.x, c.z)) return undefined;
  const tread = ways.tread(walk, s + up * 0.02);
  if (tread === undefined) return undefined;
  const care = ways.field.one("quality", c.x, c.z);
  const d = [c.dx * up, c.dz * up] as const;
  return {
    walk,
    x: c.x,
    z: c.z,
    s,
    up,
    d,
    side: [-d[1], d[0]],
    top: tread.top - 0.02 + LIFT[q.detail],
    run: Math.abs(tread.to - tread.from),
    wide: walk.half,
    care,
    slip: smooth(0.6, 0, care),
  };
}

/** Builds every step of a way in a square. */
export function flightOn(site: Site, { walk, own }: Cut): void {
  const { ways, q } = site;
  const { height, seed }: Ways["field"]["ground"] = ways.field.ground;
  const strip = new Strip();
  for (const i of own) {
    for (const { level, s } of risersOf(walk, i)) {
      const up = Math.sign(walk.y(i + 1) / RISE - walk.y(i) / RISE);
      const step = stepAt(site, walk, s, up);
      if (step === undefined) continue;
      const draw = dice(seed, walk.id, i, 60 + level);
      earthOf(strip, height, LIFT[q.detail], step);
      const reach = lipOn(site, draw, step);
      shouldersOn(site, draw, step, reach);
    }
  }
  wearStrip(site, strip);
}
