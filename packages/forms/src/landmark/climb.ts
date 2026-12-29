// What climbs a wall: ivy from the ground up, with one soft dark mass under its
// leaves, and roses in it where somebody looks after them. And what grows along a
// broken edge, wherever a stone lies level enough to hold earth.

import {
  type Vec3,
  add,
  along,
  clamp,
  cross,
  drawsFrom,
  fbm,
  lerp,
  mix,
  oneOf,
  smooth,
  sub,
} from "@gaia/numbers";
import { type Draw, gapOf, wobble } from "../beds/chance.ts";
import type { Mesh } from "../mesh.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { driftAt } from "../paint/masses.ts";
import { normalized } from "../paint/turns.ts";
import { scatter } from "../scatter.ts";
import { ivy } from "./ivy.ts";
import { type Field, type Sheet, planOn, turned } from "./sheet.ts";
import { type Site, at5 } from "./site.ts";
import { type Skin, skin } from "./skin.ts";

const STEP = 0.34;

/** Where a creeper has reached. It starts where `isRoot` says, and never hangs in the air on its own. */
function rooted(
  sheet: Sheet,
  grows: Field,
  isRoot: (v: number) => boolean,
): Field {
  const { low, high, isClosed } = sheet;
  const nx = Math.max(6, Math.ceil(sheet.long((low + high) / 2) / STEP));
  const ny = Math.max(4, Math.ceil((high - low) / STEP));
  const wide = nx + 1;
  const much = new Float32Array(wide * (ny + 1));
  const isOn = new Uint8Array(much.length);
  const todo: number[] = [];
  const reach = (k: number): void => {
    isOn[k] = 1;
    todo.push(k);
  };
  for (let j = 0; j <= ny; j++) {
    const v = lerp(low, high, j / ny);
    for (let i = 0; i <= nx; i++) {
      const k = j * wide + i;
      much[k] = grows(i / nx, v);
      if (much[k] > 0.54 && isRoot(v)) reach(k);
    }
  }
  const beside = (k: number): number[] => {
    const i = k % wide;
    const left = isClosed ? k + nx : -1;
    const right = isClosed ? k - nx : -1;
    const all = [i > 0 ? k - 1 : left, i < nx ? k + 1 : right];
    return [...all, k - wide, k + wide].filter(
      (m) => m >= 0 && m < much.length && isOn[m] === 0,
    );
  };
  const grown: number[] = [];
  // It spreads only where it is thick: a patch that hangs on by a thread would look like an island from far away.
  for (let k = todo.pop(); k !== undefined; k = todo.pop()) {
    grown.push(k);
    for (const m of beside(k)) if ((much[m] as number) > 0.57) reach(m);
  }
  for (const m of grown.flatMap(beside)) {
    if ((much[m] as number) > 0.44) isOn[m] = 1;
  }
  const at = (i: number, j: number): number => {
    const k = j * wide + i;
    const own = much[k] as number;
    return isOn[k] === 1 ? own : Math.min(own, 0.28);
  };
  return (t, v) => {
    const a = clamp(turned(t) * nx, 0, nx - 0.001);
    const b = clamp(((v - low) / (high - low)) * ny, 0, ny - 0.001);
    const [i, j] = [Math.trunc(a), Math.trunc(b)];
    return lerp(
      lerp(at(i, j), at(i + 1, j), a - i),
      lerp(at(i, j + 1), at(i + 1, j + 1), a - i),
      b - j,
    );
  };
}

interface Climbing {
  /** How much of the wall it takes, 0 to 1. */
  readonly amount: number;
  /** Meters clear of doors and windows. */
  readonly keep?: Field | undefined;
  /** Leaves to the square meter, and half the length of one. */
  readonly per?: number | undefined;
  readonly size?: number;
  readonly tone?: number;
  /** Where it starts, if not at the foot: at a height, or at the foot and the top. */
  readonly from?: number | "both" | undefined;
  /** How much more of it there is low down. */
  readonly reach?: number | undefined;
  readonly olive?: number;
  readonly thick?: number;
  /** How wide its masses are. */
  readonly spread?: number;
  readonly contrast?: number;
  /** The thickness of the wall, for its far side. */
  readonly behind?: number;
}

const CLIMBING = {
  size: 0.085,
  tone: 0,
  olive: 0.12,
  thick: 0.13,
  spread: 2.4,
  contrast: 0.78,
  behind: 0,
} as const;
const CLUMP = 1.7;

/** The heights a creeper may start at. */
function rootsOf(
  { low, high }: Sheet,
  from: number | "both" | undefined,
): (v: number) => boolean {
  const foot = Math.max(0, low) + 0.6;
  if (typeof from === "number") return (v) => Math.abs(v - from) < 0.5;
  if (from === "both") return (v) => v > high - 0.6 || v < foot;
  return (v) => v < foot;
}

/** Ivy over a sheet. `surface` is what is left of it. */
export function climb(
  site: Site,
  sheet: Sheet,
  surface: Mesh,
  seed: number,
  asked: Climbing,
): void {
  const { amount, keep, per = 420, from, reach = 0.35 } = asked;
  if (amount <= 0.02) return;
  const how = { ...CLIMBING, ...asked };
  const { size, tone, olive, thick, spread, contrast, behind } = how;
  const tall = sheet.high - sheet.low;
  const grows: Field = (t, v) => {
    const [x, z] = planOn(sheet, t, sheet.long(v));
    const k = (v - Math.max(0, sheet.low)) / tall;
    const side =
      fbm(x / spread + seed, z / spread + v / (spread * 2.6), 2) - 0.5;
    const fine = fbm(x / 0.9 + seed * 2, z / 0.9 + v / 0.8, 3) - 0.5;
    return 0.02 + amount + side * 1.5 + fine * 0.55 + reach * (0.35 - k);
  };
  // Nothing grows across a door or behind a buttress, so what lies beyond has to have its own root.
  const spreads = rooted(
    sheet,
    (t, v) => (keep !== undefined && keep(t, v) < 0 ? 0 : grows(t, v)),
    rootsOf(sheet, from),
  );
  const cover: Field = (t, v) => {
    const c = 0.5 + (spreads(t, v) - 0.5) * 1.7;
    return keep === undefined ? c : Math.min(c, 0.3 + keep(t, v) * 1.3);
  };
  // Under the leaves lies one soft dark mass, so the ivy stays a mass from far away, when only its largest leaves are drawn.
  const lift = behind > 0 ? -behind - 0.04 : 0.04;
  const hull: Sheet = {
    ...sheet,
    at: (t, v) => along(sheet.at(t, v), sheet.normal(t, v), lift),
  };
  skin(site, hull, {
    cell: 0.32,
    field: (t, v) => cover(t, v) - 0.72,
    row: R.ivy,
    second: R.moss,
    isFlipped: behind > 0,
    patch: 0.45,
    rough: 0.3,
    casts: false,
    shade: (t, v) => {
      const drift = driftAt(hull.at(t, v), seed, CLUMP);
      return [
        tone - 0.07 + drift.tone * contrast,
        0.5 * smooth(0.5, 0.8, drift.moss),
      ];
    },
  });
  ivy(site, surface, {
    per: per * 0.9,
    seed,
    size,
    tone,
    thick,
    olive,
    contrast,
    clump: CLUMP,
    cover: (p) => {
      const [t, v] = sheet.find(p);
      const isOn = sheet.isClosed || (t >= 0 && t <= 1);
      return isOn && v <= sheet.high ? cover(t, v) : 0;
    },
  });
  const share = at5([0, 0, 0.1, 0.45, 1], site.care);
  if (share === 0) return;
  // Where somebody looks after it roses climb with the ivy, gathered in snug drifts on the foliage surface.
  scatter(surface, 19 * share, seed + 31, (p, n, draw) => {
    if (cover(...sheet.find(p)) < 0.62) return;
    const drift = fbm((p[0] + p[2] * 0.8) / 1.3 + seed * 2, p[1] / 1.6, 2);
    if (drift < 0.52) return;
    const u = normalized(Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [n[2], 0, -n[0]]);
    const v = normalized(cross(n, u));
    for (let i = 0; i < 4; i++) {
      const w = size * (0.36 + 0.3 * draw());
      const du = wobble(draw, 0.2);
      const dv = wobble(draw, 0.2);
      const off: Vec3 = [
        u[0] * du + v[0] * dv,
        u[1] * du + v[1] * dv,
        u[2] * du + v[2] * dv,
      ];
      site.paint.bags.bloom.add({
        p: add(along(p, n, thick * lerp(0.55, 0.92, draw()) + 0.015), off),
        n: normalized([
          n[0] + wobble(draw, 0.4),
          n[1] + 0.35,
          n[2] + wobble(draw, 0.4),
        ]),
        dir: [draw() - 0.5, draw() - 0.5, draw() - 0.5],
        w,
        h: w * 0.9,
        mark: oneOf([MARK.petal, MARK.clump, MARK.petal], draw),
        row: site.rose,
        tone: -0.05 + wobble(draw, 0.16),
        face: 0.6,
        lift: 0.012,
        seed: draw(),
        flex: 0.005,
      });
    }
  });
}

interface Crest {
  readonly thick: number;
  /** How high its grass stands. */
  readonly high: number;
  /** The share of its tufts that flower. */
  readonly flower: number;
}

const MOSSY = [MARK.birch, MARK.leaves, MARK.ragged] as const;
/** Upright, or nearly. */
const upward = (draw: Draw): Vec3 =>
  normalized([wobble(draw, 0.5), 0.9, wobble(draw, 0.5)]);

/** A blade of grass on an edge. Gives back where its middle is. */
function blade({ paint }: Site, foot: Vec3, high: number, draw: Draw): Vec3 {
  const size = high * (0.5 + draw());
  const p = add(foot, [0, size * 0.7, 0]);
  paint.bags.leaves.add({
    p,
    n: upward(draw),
    dir: [wobble(draw, 0.7), 1, wobble(draw, 0.7)],
    w: size,
    h: size * 0.2,
    mark: MARK.streak,
    row: draw() < 0.5 ? R.lawn : R.moss,
    tone: 0.02 + wobble(draw, 0.12),
    face: 0.9,
    seed: draw(),
    flex: 0.02,
  });
  return p;
}

/** A cushion of moss on an edge. Gives back where its middle is. */
function cushion({ paint }: Site, foot: Vec3, draw: Draw): Vec3 {
  const size = 0.05 + 0.06 * draw();
  const p = add(foot, [0, 0.03 * draw(), 0]);
  paint.bags.leaves.add({
    p,
    n: upward(draw),
    dir: [draw() - 0.5, 0.1, draw() - 0.5],
    w: size,
    h: size * 0.8,
    mark: oneOf(MOSSY, draw),
    row: R.moss,
    tone: -0.06 + wobble(draw, 0.12),
    face: 0.4,
    seed: draw(),
    flex: 0,
  });
  return p;
}

/** Moss, grass and small flowers along the broken edge of a wall. */
export function crest(
  site: Site,
  sheet: Sheet,
  { rims }: Pick<Skin, "rims">,
  seed: number,
  { thick, high, flower }: Crest,
): void {
  const draw = drawsFrom(seed);
  for (const [a, b] of rims) {
    const from = sheet.at(a.t, a.v);
    const to = sheet.at(b.t, b.v);
    const long = gapOf(from, to);
    const run = Math.hypot(to[0] - from[0], to[2] - from[2]);
    if (run < long * 0.55 || a.t === b.t) continue;
    const n = sheet.normal(a.t, a.v);
    const up = normalized(cross(sub(to, from), n));
    if (up[1] < 0.3) continue;
    const drift = fbm(from[0] * 0.7 + seed, from[2] * 0.7 + from[1] * 0.5, 3);
    const here = smooth(0.32, 0.62, drift);
    for (let i = 0; i < long * 26 * thick * 4 * (0.25 + here); i++) {
      const on = mix(from, to, draw());
      const p = along(on, n, -thick * draw() * 1.04 + 0.05);
      const isTall = draw() < 0.3;
      const at = isTall ? blade(site, p, high, draw) : cushion(site, p, draw);
      if (draw() >= flower * here) continue;
      site.paint.bags.bloom.add({
        p: add(at, [0, 0.06, 0]),
        n: [0, 1, 0],
        dir: [draw() - 0.5, 0, draw() - 0.5],
        w: 0.035,
        h: 0.033,
        mark: MARK.petal,
        row: draw() < 0.6 ? R.daisy : R.rose,
        tone: -0.04,
        face: 0.6,
        seed: draw(),
        flex: 0.01,
      });
    }
  }
}
