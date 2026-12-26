// Square towers: four walls with cut stones at their corners, and the roofs that
// stand on them.

import { type Vec3, add, clamp, oneOf } from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import { frameAt, placeIn, within } from "../home/space.ts";
import { SIDES } from "../home/volumes.ts";
import { R } from "../paint/light.ts";
import type { Matrix4 } from "../three.ts";
import { ledgeBush } from "./beds.ts";
import { corbels, ring } from "./courses.ts";
import { garland } from "./garland.ts";
import { floor } from "./ground.ts";
import { roofOver } from "./roofs.ts";
import { type Fitting, fit, turret } from "./round.ts";
import {
  type Opening,
  type Top,
  brokenTop,
  flatOf,
  sheetOf,
  turned,
} from "./sheet.ts";
import { type Site, at5, range, seedOf } from "./site.ts";
import { type Planned, type Standing, spill, doorway } from "./stages.ts";
import { type Wall, type WallAsked, raise } from "./walls.ts";

interface Boxed extends Omit<WallAsked, "openings" | "top"> {
  readonly w: number;
  readonly low?: number;
  readonly high: number;
  readonly seed: number;
  /** The openings of each side, the front first. */
  readonly openings?: (side: number) => readonly Opening[];
  /** How high it stands at a share of the way round all four. */
  readonly broken?: Top | undefined;
}

/** One side of a box. */
interface BoxSide extends Wall {
  readonly openings: readonly Opening[];
  readonly top: Top | undefined;
}

/** Four walls with cut stones at their corners. The frame stands in the middle of its foot. */
function box(
  site: Site,
  frame: Matrix4,
  { w, low = -0.4, high, seed, openings: of, broken, ...more }: Boxed,
): readonly BoxSide[] {
  const around = 2 * (w + w);
  const frames = [
    frameAt(0, 0, w / 2, 0),
    frameAt(w / 2, 0, 0, Math.PI / 2),
    frameAt(0, 0, -w / 2, Math.PI),
    frameAt(-w / 2, 0, 0, -Math.PI / 2),
  ];
  const sides = frames.map((beside, k): BoxSide => {
    const sheet = flatOf(within(frame, beside), w, low, high, seed + k * 5);
    const openings = of?.(k) ?? [];
    const from = (k * w) / around;
    const top: Top | undefined =
      broken && ((t): number => broken(from + (t * w) / around));
    const wall = raise(site, sheet, seed + k * 13, {
      openings,
      top,
      thick: 0.4 + 0.05 * site.rank,
      hasInside: broken !== undefined,
      course: 0.34,
      long: 0.62,
      ...more,
    });
    return { ...wall, openings, top };
  });
  quoins(site, sides, [Math.max(0, low), high], w, seed);
  return sides;
}

/** Cut stones at the corners, long and short by turns, tie the walls together. */
function quoins(
  site: Site,
  sides: readonly BoxSide[],
  [low, high]: readonly [number, number],
  w: number,
  seed: number,
): void {
  const { trim, main, step, tone } = site.hue;
  const draw = site.draws(`quoins ${seed}`);
  const value = step + (trim === main ? tone : 0) - 0.05;
  let j = 0;
  for (let y = low + 0.2; y < high - 0.1; y += 0.42) {
    const [long, other] = j % 2 > 0 ? [0.62, 0.36] : [0.36, 0.62];
    j++;
    for (const { sheet, top } of sides) {
      const height =
        top === undefined ? Infinity : Math.min(top(0.01), top(0.06));
      if (height < y + 0.3 || draw() < site.decay * 0.12) continue;
      const at: Vec3 = [long / 2 - 0.035, 0, -other / 2 + 0.035];
      const size: Vec3 = [long, 0.405, other];
      site
        .joiner(within(sheet.frame, frameAt(-w / 2, y, 0, 0)))
        .box(at, size, trim, value + wobble(draw, 0.05));
    }
  }
}

interface Hip {
  readonly w: number;
  readonly tall: number;
  readonly over: number;
  readonly seed: number;
}

/** A pyramid roof with a kick at its eaves. */
function hip(site: Site, frame: Matrix4, { w, tall, over, seed }: Hip): void {
  const half = w / 2 + over;
  const long = Math.hypot(half, tall) * 1.03;
  /** How much of its width is left at a height. */
  const left = (v: number): number => (1 - clamp(v / long)) ** 1.22;
  const turns = [0, Math.PI / 2, Math.PI, -Math.PI / 2];
  for (const [i, turn] of turns.entries()) {
    const sheet = sheetOf(within(frame, frameAt(0, 0, 0, turn)), {
      at: (t, v) => [
        (t - 0.5) * 2 * half * left(v),
        tall * clamp(v / long),
        half * left(v),
      ],
      low: 0,
      high: long * 0.985,
      long: (v) => Math.max(0.05, 2 * half * left(v)),
      isClosed: false,
      find: ([x, y]) => {
        const k = clamp(y / tall);
        const wide = Math.max(0.02, 2 * half * (1 - k) ** 1.22);
        return [clamp(x / wide + 0.5), k * long];
      },
    });
    roofOver(site, sheet, seed + i * 3, { green: 0.2 });
    // Lead rolls on the hips.
    const row = site.roof === "tile" ? R.clay : R.lead;
    const at = (k: number): Vec3 =>
      add(sheet.at(0, (long * 0.985 * k) / 8), [0, 0.03, 0]);
    for (let k = site.decay < 0.6 ? 0 : 4; k < 8; k++) {
      site.joiner().bar(at(k), at(k + 1.03), 0.13, row, 0.03);
    }
  }
  if (site.isFailing) return;
  const joiner = site.joiner(within(frame, frameAt(0, tall - 0.05, 0, 0)));
  joiner.box([0, 0.15, 0], [0.1, 0.8, 0.1], R.dark, 0.1);
  joiner.box([0.14, 0.52, 0], [0.5, 0.05, 0.04], R.gold, 0);
}

interface Rows {
  readonly from: number;
  readonly to: number;
  /** How many stand beside each other. */
  readonly n: number;
  readonly w: number;
  readonly h: number;
}

/** Rows of windows up a flat side. */
function rowsOf(draw: Draw, { from, to, n, w, h }: Rows): Opening[] {
  const out: Opening[] = [];
  for (let y = from; y + h < to - 0.4; y += 2.6) {
    for (let i = 0; i < n; i++) {
      if (draw() >= 0.8) continue;
      out.push({
        t: (i + 0.5) / n + (n === 1 ? wobble(draw, 0.24) : 0),
        v: y + wobble(draw, 0.4),
        w: w * range(draw, 0.9, 1.1),
        h: h * range(draw, 0.92, 1.12),
        isArched: true,
        kind: "window",
      });
    }
  }
  return out;
}

function fitAll(
  site: Site,
  sides: readonly BoxSide[],
  draw: Draw,
  how: Fitting,
): void {
  for (const { sheet, openings, standing } of sides) {
    fit(site, sheet, openings, draw, { standing, ...how });
  }
}

/** A stone shelf on brackets with a rail and pots, before a tall window. */
function perch(site: Site, frame: Matrix4, w: number, draw: Draw): void {
  const { trim, step } = site.hue;
  const joiner = site.joiner(frame);
  joiner.box([0, -0.1, 0.42], [w, 0.16, 1], trim, step - 0.04);
  for (const x of [-0.36, 0.36]) {
    joiner.box([x * w, -0.32, 0.3], [0.2, 0.3, 0.6], trim, -0.08);
    joiner.box([x * w, -0.56, 0.16], [0.18, 0.22, 0.34], trim, -0.1);
  }
  const post: Vec3 = [0.045, 0.86, 0.045];
  for (let i = 0; i <= 8; i++) {
    if (draw() <= site.decay * 0.5) continue;
    joiner.box([(i / 8 - 0.5) * (w - 0.1), 0.4, 0.87], post, R.dark, 0.1);
  }
  for (const s of SIDES) {
    joiner.box([s * (w / 2 - 0.05), 0.4, 0.45], post, R.dark, 0.1);
  }
  joiner.box([0, 0.84, 0.87], [w, 0.06, 0.07], R.dark, 0.13);
  for (const s of SIDES) {
    const at: Vec3 = [s * (w / 2 - 0.05), 0.84, 0.45];
    joiner.box(at, [0.06, 0.06, 0.86], R.dark, 0.13);
  }
  const line = [
    placeIn(frame, -w / 2, 0.04, 0.9),
    placeIn(frame, w / 2, 0.04, 0.9),
  ];
  const how = { per: 170, drop: 0.95, bare: 0.2, wide: 0.3, size: 0.075 };
  garland(site, line, seedOf(draw), how);
  for (const x of site.care > 1 ? [-0.3, 0.32] : []) {
    const pot = { n: 150, bloom: site.rose };
    ledgeBush(site, placeIn(frame, x * w, 0.2, 0.62), 0.26, seedOf(draw), pot);
  }
}

/** A square tower. Its stair climbs in a round turret at one corner and comes out above the roof. Whoever asked for its door hangs it, in a porch of its own. */
export function square(site: Site, plan: Planned): Standing {
  const { base, radius, high, seed, side, hasDoor } = plan;
  const { rank, care, isRuined } = site;
  const w = radius * 1.86;
  const draw = site.draws(`square ${seed}`);
  const shell = { isClosed: true, high, long: (): number => 2 * (w + w) };
  const broken = isRuined
    ? brokenTop(shell, seed, high * 0.36, high * 0.92, {
        breach: side > 0 ? 0.68 : 0.42,
        wide: 0.24,
      })
    : undefined;
  const way = doorway(site, 0.5);
  const hasBells = high > 9;
  const bells = [0.28, 0.72].map((t) => ({
    t,
    v: high - 2.5,
    w: w * 0.24,
    h: 1.75,
    isArched: true,
    kind: "window" as const,
  }));
  const sides = box(site, base, {
    w,
    high,
    seed,
    broken,
    holes: site.isFailing ? 0.74 : undefined,
    ledges: [high, high * 0.48],
    ivy: at5([0.36, 0.42, 0.34, 0.24, 0.32], care),
    per: 330 - rank * 45,
    leaf: 0.08 + rank * 0.007,
    openings: (k) => [
      ...(k === 0 && hasDoor ? [way] : []),
      ...rowsOf(draw, {
        from: k > 0 ? 1.6 : 3.2,
        to: high - (hasBells ? 2.6 : 0),
        n: rank > 3 ? 2 : 1,
        w: 0.56 + 0.05 * rank,
        h: 1.1 + 0.08 * rank,
      }),
      ...(hasBells ? bells : []),
    ],
  });
  const glazed = sides.map((one) => ({
    ...one,
    openings: one.openings.filter((o) => o !== way),
  }));
  fitAll(site, glazed, draw, { lit: 0.45, box: 0.45, shutter: 0.3 });
  for (const { sheet, field } of sides) {
    for (const v of [high * 0.48, ...(hasBells ? [high - 2.9] : [])]) {
      const gone = site.decay * 0.2;
      const how = { h: 0.24, out: 0.12, long: 0.8, tone: -0.03, gone };
      ring(site, sheet, v, { ...how, seed, field });
    }
  }
  for (const { sheet, field } of sides) {
    ring(site, sheet, 0.25, { h: 0.5, out: 0.14, deep: 0.4, seed, field });
  }
  if (!isRuined) head(site, plan, sides, w, draw);
  const stair = frameAt(side * w * 0.5, 0, -w * 0.42, side);
  turret(site, within(base, stair), draw, {
    radius: radius * 0.4 + 0.25,
    tall: isRuined ? high * 0.8 : high * 1.06 + 2,
    seed: seed + 8,
    foot: -0.4,
    shape: oneOf(["witch", "cone"] as const, draw),
    steep: 2.6,
    ivy: 0.4,
  });
  return {
    way,
    front: w / 2,
    reach: w * 0.7,
    door: within(base, frameAt(0, 0, w / 2, 0)),
    half: w / 2,
  };
}

/** What stands on a square tower: a room of timber or a cornice, and then a roof or a garden behind a parapet. */
function head(
  site: Site,
  { base, high, seed, side }: Planned,
  sides: readonly BoxSide[],
  w: number,
  draw: Draw,
): void {
  const { rank, isTended, isSlender } = site;
  // One tall window opens on a stone shelf full of flowers.
  const { sheet } = sides[side > 0 ? 1 : 3] as BoxSide;
  perch(site, sheet.frameAt(0.5, high * 0.52), w * 0.62, draw);
  const bare = isTended ? 0.5 : 0.36;
  for (const { sheet: own } of sides) {
    const y = high * 0.48 + 0.14;
    const line = [own.at(0.02, y), own.at(0.98, y)];
    garland(site, line, seed + 9, { drop: 1.1, bare, wide: 0.24 });
  }
  const tall = 2 + rank * 0.24;
  const wide = w + 1 + rank * 0.12;
  const out = (wide - w) / 2;
  const top = within(base, frameAt(0, high, 0, 0));
  const isTimber = draw() < 0.6;
  if (isTimber) timberRoom(site, top, { tall, wide, out, seed }, draw);
  else cornice(site, sides, high, out, seed);
  if (isTimber || draw() < 0.5) {
    const [least, most] = isSlender ? [1.25, 1.7] : [0.8, 1.15];
    hip(site, within(top, frameAt(0, isTimber ? tall : 0, 0, 0)), {
      w: wide,
      tall: wide * range(draw, least, most),
      over: 0.42,
      seed: seed + 70,
    });
  } else roofGarden(site, top, wide, seed, draw);
}

function cornice(
  site: Site,
  sides: readonly BoxSide[],
  high: number,
  out: number,
  seed: number,
): void {
  for (const { sheet } of sides) {
    corbels(site, sheet, high - 0.02, { h: 0.5, out, every: 0.75, seed });
  }
  for (const { sheet } of sides) {
    const stones = { h: 0.26, deep: 0.8, out: out + 0.05, long: 0.9 };
    ring(site, sheet, high + 0.1, { ...stones, seed });
  }
}

function timberRoom(
  site: Site,
  frame: Matrix4,
  {
    tall,
    wide,
    out,
    seed,
  }: Readonly<Record<"tall" | "wide" | "out" | "seed", number>>,
  draw: Draw,
): void {
  const sides = box(site, frame, {
    w: wide,
    low: 0,
    high: tall,
    seed: seed + 60,
    skin: "plaster",
    ivy: 0,
    base: -4,
    ledges: [tall],
    openings: () =>
      Array.from({ length: 3 }, (_, i) => ({
        t: (i + 0.5) / 3,
        v: tall * 0.3,
        w: wide * 0.17,
        h: tall * 0.5,
        isArched: false,
        kind: "window",
      })),
  });
  fitAll(site, sides, draw, { lit: 0.65, box: 0.3, shutter: 0, deep: 0.1 });
  const boards: Vec3 = [wide - 0.1, 0.12, wide - 0.1];
  site.joiner(frame).box([0, 0, 0], boards, R.timber, -0.12);
  for (const { sheet } of sides) {
    const joiner = site.joiner(sheet.frame);
    // Whole posts between the windows, short ones under their sills.
    for (let i = 0; i <= 6; i++) {
      const y = i % 2 > 0 ? tall * 0.26 : tall;
      const at: Vec3 = [(i / 6 - 0.5) * (wide - 0.14), y / 2, 0.04];
      joiner.box(at, [0.14, y, 0.12], R.timber, -0.02);
    }
    for (const y of [0.09, tall * 0.26, tall - 0.08]) {
      joiner.box([0, y, 0.06], [wide + 0.08, 0.16, 0.14], R.timber, 0.03);
    }
    for (let i = 0; i < 5; i++) {
      const x = (i / 4 - 0.5) * (wide - 0.4);
      const foot: Vec3 = [x, -0.85, -out + 0.05];
      joiner.bar(foot, [x, -0.02, 0], 0.15, R.timber, -0.05);
    }
  }
}

/** An open roof behind a parapet: a garden, and the watch room standing in it under its own small roof. */
function roofGarden(
  site: Site,
  frame: Matrix4,
  wide: number,
  seed: number,
  draw: Draw,
): void {
  const parapet = 0.95;
  const beats = Math.round(wide / 1.1);
  box(site, frame, {
    w: wide,
    low: 0.1,
    high: parapet + 0.65,
    seed: seed + 62,
    broken: (u) => (turned(u * 4 * beats) < 0.55 ? parapet + 0.6 : parapet),
    isClean: true,
    ivy: 0.3 * site.wild,
    base: -4,
    course: 0.3,
    long: 0.5,
    cell: 0.18,
  });
  // The garden fills the square, and no round edge of it reaches through the parapet.
  const turf: Vec3 = [wide - 0.5, 0.14, wide - 0.5];
  site.joiner(frame).box([0, 0.27, 0], turf, R.lawn, -0.1);
  const grass = within(frame, frameAt(0, 0.35, 0, 0));
  floor(site, grass, wide * 0.47, { seed, tufts: 60 });
  const w = wide * 0.5;
  const at = (y: number): Matrix4 =>
    within(frame, frameAt(0, y, -wide * 0.08, 0));
  const watch = box(site, at(0), {
    w,
    low: 0,
    high: 2.5,
    seed: seed + 64,
    ivy: 0.2,
    base: -4,
    openings: () => [
      { t: 0.5, v: 0.8, w: w * 0.34, h: 1.35, isArched: true, kind: "window" },
    ],
  });
  fitAll(site, watch, draw, { lit: 0.8, box: 0.4, shutter: 0 });
  const tall = w * range(draw, 1, 1.5);
  hip(site, at(2.5), { w, tall, over: 0.3, seed: seed + 70 });
  for (const [x, z] of [
    [-1, 1],
    [1, 1],
    [1, -1],
    [-1, -1],
    [0, 1.02],
  ] as const) {
    if (site.care <= 1) break;
    const p = placeIn(frame, x * wide * 0.38, 1, z * wide * 0.38);
    const size = range(draw, 0.4, 0.6);
    const bloom = site.isTended ? oneOf([site.rose, R.daisy], draw) : undefined;
    ledgeBush(site, p, size, seed + 80 + x * 3 + z, { n: 330, bloom });
  }
  const pouring = { drop: 1.2, bare: 0.5 };
  spill(site, frame, wide * 0.56, parapet + 0.1, seed + 90, pouring);
}
