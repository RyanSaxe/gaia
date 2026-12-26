// Gates, on posts or on stone piers, some of them under an arch of roses.

import {
  type Vec3,
  add,
  along,
  fbm,
  lerp,
  oneOf,
  scale,
  smooth,
  sub,
} from "@gaia/numbers";
import { type Draw, strayed, wobble } from "../beds/chance.ts";
import { boxOf } from "../bodies.ts";
import type { Line } from "../lines.ts";
import { R } from "../paint/light.ts";
import { FINE } from "../paint/masses.ts";
import { normalized } from "../paint/turns.ts";
import { blossom, roseHead } from "../shrub/blossom.ts";
import { Surface } from "../surface.ts";
import { type Fence, picketPaint } from "./fence.ts";
import { board, rod } from "./timber.ts";
import {
  type Site,
  type Stead,
  type Yard,
  standIn,
  turf,
  wildAt,
} from "./yard.ts";

export interface Gate extends Stead {
  /** About half the width of the way through: its posts take a little of it. */
  readonly half: number;
  /** What it stands in. */
  readonly of: Fence["of"] | "hedge" | "wall";
  readonly hasArch: boolean;
}

/** What the years do to a gate: how far its posts lean, how far it stands open, how far it has dropped off its hinge, the share of its boards that are gone and the share of the leaves on its arch. */
const YEARS = [
  { lean: 0.01, open: 1.15, drop: 0, gone: 0, full: 1 },
  { lean: 0.015, open: 0.95, drop: 0, gone: 0, full: 1 },
  { lean: 0.05, open: 0.5, drop: 0.12, gone: 0, full: 0.75 },
  { lean: 0.14, open: 1.1, drop: 0.22, gone: 0.12, full: 0.85 },
  { lean: 0.24, open: 1.45, drop: 0.3, gone: 0.3, full: 0.5 },
] as const;

/** A gate while it is painted round its own middle. */
interface Hung extends Gate {
  readonly yard: Yard;
  readonly site: Site;
  /** The height of the ground at a place beside it. */
  readonly ground: (u: number, w: number) => number;
  readonly row: number;
  readonly tone: number;
}

/** One stone of a pier: a cube with worn corners. */
function pierStone(draw: Draw, c: number, isCap: boolean): Surface {
  const wide = isCap ? 0.52 : 0.23 + wobble(draw, 0.05);
  const deep = isCap ? 0.52 : 0.42 + wobble(draw, 0.05);
  const box = boxOf(wide, isCap ? 0.1 : 0.158, deep, 3, 2, 3);
  const worn = Array.from({ length: box.count }, (_, i): Vec3 => {
    const [x, y, z] = box.place(i);
    const out = Math.abs(x) / wide + Math.abs(z) / 0.42;
    const f = 1 - 0.09 * smooth(0.7, 1, out);
    const low = y > 0 ? 0.03 * smooth(0.6, 1, out) : 0;
    return [x * f + 0.012 * Math.sin(y * 60 + c), y - low, z * f];
  });
  return Surface.of(worn, box.index);
}

const COURSES = 7;

/** A pier of dry stone. Two stones lie side by side in each course, across those below, and one caps them. */
function pier(
  { yard: { draw, age }, site, half, ground }: Hung,
  e: -1 | 1,
): void {
  const u = e * (half + 0.08);
  for (let c = 0; c < (age < 4 ? COURSES : 3); c++) {
    const isCap = c === COURSES - 1;
    for (const side of isCap ? [0] : [-1, 1]) {
      const stone = pierStone(draw, c, isCap);
      const turn = (c % 2) * (6.2832 / 4) + wobble(draw, 0.09);
      const laid = stone
        .shifted(isCap ? 0 : side * 0.115, 0, 0)
        .turnedY(turn)
        .shifted(u + e * 0.12, ground(u, 0) - 0.02 + c * 0.16, 0);
      const row = draw() < 0.2 ? R.lichen : R.stone;
      site.paint.wood.add(laid, row, wobble(draw, 0.13) - 0.09);
    }
  }
}

function posts(hung: Hung): void {
  const { yard, site, half, of, hasArch, ground, row, tone } = hung;
  const { draw, age } = yard;
  const lean = YEARS[age].lean * 2;
  for (const e of [-1, 1] as const) {
    const up: Vec3 = [wobble(draw, lean), 1, wobble(draw, lean)];
    if (of === "wall") {
      pier(hung, e);
      continue;
    }
    if (hasArch) continue;
    const u = e * (half + 0.08);
    const y = ground(u, 0);
    board(site, {
      from: [u, y - 0.25, 0],
      to: along([u, y, 0], up, 1.12),
      wide: 0.13,
      thick: 0.13,
      across: [1, 0, 0],
      row,
      tone: tone - 0.03,
    });
  }
}

const BOARDS = 7;

/** The leaf: open a hand's breadth where people come and go, dropped off its hinge when they stopped, and lying in the grass at the end. */
function leafOf({ yard, site, half, ground, row, tone }: Hung): void {
  const { draw, age } = yard;
  const { drop, gone, ...how } = YEARS[age];
  const open = how.open * (draw() < 0.5 ? 1 : 0.8);
  const wide = half * 2 - 0.04;
  const down = age === 4 ? 1.35 : 0;
  const [cos, sin] = [Math.cos(open), Math.sin(open)];
  const base = ground(-half, 0) + 0.12;
  const at = (u: number, v: number, d = 0): Vec3 => {
    const up = v * Math.cos(down);
    const back = v * Math.sin(down);
    const on = u * wide;
    return [
      -half + on * cos + (d + back) * sin,
      base + up - drop * u * (1 - down * 0.6) - down * 0.05,
      -on * sin + (d + back) * cos,
    ];
  };
  const flat = { across: [0, 1, 0], row } as const;
  for (const v of [0.14, 0.66]) {
    const size = { wide: 0.075, thick: 0.03 };
    board(site, {
      from: at(0, v),
      to: at(1, v),
      ...size,
      ...flat,
      tone: tone - 0.05,
    });
  }
  board(site, {
    from: at(0.02, 0.1, 0.02),
    to: at(0.98, 0.72, 0.02),
    wide: 0.06,
    thick: 0.025,
    ...flat,
    tone: tone - 0.07,
  });
  for (let j = 0; j < BOARDS; j++) {
    if (draw() <= gone) continue;
    const u = (j + 0.5) / BOARDS;
    board(site, {
      from: at(u, -0.02, 0.035),
      to: at(u, 0.8 + 0.09 * Math.sin((Math.PI * (j + 0.5)) / BOARDS), 0.035),
      wide: 0.085,
      thick: 0.02,
      across: [cos, -drop, -sin],
      row,
      tone: tone + wobble(draw, 0.05),
    });
  }
}

/** How high the arch is. */
const TOP = 2.2;
/** How high the arch springs, and how long its hoops are from foot to foot. */
const SPRING = 1.45;
const HOOP = 5.1;
/** How long its bend is between the two springs. */
const BEND = 2.2;

/** How high a hoop is where its curve has risen to `f`. */
const archAt = (f: number): number =>
  Math.min(SPRING, f * 4) + (TOP - SPRING) * f ** 1.5;

/** Two hoops of bent wood with slats between them. Where the gate has stone piers it springs from their caps, for the wood cannot run down through the stone. */
function archOf({ yard, site, half, of, ground }: Hung): void {
  const { draw, age, detail } = yard;
  const { paint } = site;
  const wide = half + 0.12;
  const cap = age < 4 ? 0.97 : 0.36;
  const foot = (e: -1 | 1): number =>
    of === "wall" ? ground(e * wide, 0) + cap : -0.2;
  const leg = (e: -1 | 1, d: number): Vec3[] => {
    const low = foot(e);
    return [low, 0.3, 0.7].filter((h) => h >= low).map((h) => [e * wide, h, d]);
  };
  const sag = age > 2 ? 0.14 : 0;
  const hoop = (d: number): Line =>
    Array.from({ length: 13 }, (_, i) => {
      const a = Math.PI * (i / 12);
      const f = Math.sin(a);
      return [-Math.cos(a) * wide + sag * f, archAt(f), d];
    });
  for (const d of [-0.24, 0.24]) {
    const line = [
      ...leg(-1, d),
      ...hoop(d).slice(1, -1),
      ...leg(1, d).toReversed(),
    ].map((p) => add(p, [wobble(draw, 0.05), 0, wobble(draw, 0.05)]));
    const grain = detail > 0 ? 0 : 130;
    rod(paint, draw, {
      line,
      thick: 0.027,
      row: R.bark,
      tone: -0.05,
      sides: 6,
      grain,
    });
  }
  const [back, front] = [hoop(-0.24), hoop(0.24)];
  for (let i = 1; i < 12; i++) {
    const [p, b] = [back[i] as Vec3, front[i] as Vec3];
    const a = along(p, sub(b, p), -0.12);
    rod(paint, draw, {
      line: [a, along(b, sub(b, a), 0.12)],
      thick: 0.014,
      row: R.bark,
      tone: wobble(draw, 0.1),
      sides: 4,
      grain: detail > 0 ? 0 : 3,
    });
  }
}

/** A place among the leaves on an arch, `u` meters along it from its left foot. */
function onArch(
  { yard: { draw, seed }, half }: Hung,
  u: number,
): { readonly p: Vec3; readonly out: Vec3; readonly bulk: number } {
  const leg = Math.min(u, HOOP - u);
  const isLeg = leg < SPRING;
  const wide = half + 0.13;
  const a = lerp(0.37, 2.77, (u - SPRING) / BEND);
  const f = Math.sin(a);
  const clouds = smooth(0.35, 0.75, fbm(u + seed, 3, 2));
  const bulk = (isLeg ? 0.09 : 0.12) + 0.2 * clouds;
  const out = scale(normalized(strayed(draw, 2, 2, 2)), bulk * draw() ** 0.5);
  const side = u < 2.55 ? -1 : 1;
  const c: Vec3 = isLeg
    ? [side * wide, leg, wobble(draw, 0.5)]
    : [-Math.cos(a) * wide, archAt(f), wobble(draw, 0.5)];
  return { p: add(c, out), out, bulk };
}

/** The rose that climbs both posts as thickly as it crosses the top. */
function roses(hung: Hung): void {
  const { yard, site } = hung;
  const { draw, age } = yard;
  const { leaves } = site.paint.bags;
  const row = oneOf([R.rose, R.rose, R.daisy, R.coral], draw);
  for (let i = 0; i < 560 * YEARS[age].full; i++) {
    const { p, out, bulk } = onArch(hung, draw() * HOOP);
    const up = out[1] / bulk;
    const value = fbm(p[0] * 2 + 4, p[1] * 2, 2) - 0.5;
    leaves.add({
      p,
      n: normalized([out[0], out[1] + 0.1, out[2]]),
      dir: strayed(draw, 1, 1, 1),
      w: lerp(0.045, 0.085, draw()),
      h: lerp(0.035, 0.065, draw()),
      mark: oneOf(FINE, draw),
      row: up < -0.3 ? R.deep : R.leaf,
      tone: -0.08 + 0.3 * value + 0.07 * up,
      face: 0.5,
      seed: draw(),
      flex: 0.006,
    });
    if (i % 6 > 0 || age === 4) continue;
    const d = normalized(out);
    const at = add(p, scale(d, 0.06));
    if (age < 2 && i % 12 === 0) {
      roseHead(site, draw, {
        p: at,
        d,
        size: 0.05,
        row,
        light: 0.6 + 0.3 * up,
      });
      continue;
    }
    for (let j = 0; j < 2; j++) {
      blossom(site, draw, {
        p: add(at, strayed(draw, 0.1, 0.1, 0.1)),
        n: d,
        size: 0.036,
        row,
        tone: wobble(draw, 0.1),
        eye: R.sun,
      });
    }
  }
}

export function gate(yard: Yard, asked: Gate): void {
  const { x, z, turn, half, of, hasArch } = asked;
  const { height, age } = yard;
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  const ground = (u: number, w: number): number =>
    height(x + u * cos + w * sin, z - u * sin + w * cos) - height(x, z);
  const wood =
    of === "picket" ? picketPaint(yard) : { row: R.timber, tone: 0.02 };
  standIn(yard, asked, (site) => {
    const hung = { ...asked, ...wood, yard, site, ground };
    posts(hung);
    leafOf(hung);
    if (!hasArch) return;
    archOf(hung);
    roses(hung);
  });
  for (const e of [-1, 1]) {
    turf(yard, {
      x: x + e * (half + 0.1) * cos,
      z: z - e * (half + 0.1) * sin,
      n: 12,
      wide: 0.26,
      tall: 0.2,
      wild: wildAt(age),
    });
  }
}
