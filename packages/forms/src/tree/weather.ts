// What the weather draws on old wood: long cracks, planes where the bark has
// peeled, rags of bark that still hold, and lichen. And how a limb ends that broke.

import {
  TAU,
  type Vec3,
  add,
  along,
  cross,
  dot,
  fbm,
  lerp,
  mix,
  noise,
  oneOf,
  scale,
  smooth,
  sub,
} from "@gaia/numbers";
import { type Draw, SUN_SIDE, UP, gapOf, squareTo } from "../beds/chance.ts";
import { type Limb, limbOf } from "../limb.ts";
import { type Line, longOf, wayOn } from "../lines.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import type { Paint } from "../paint/paint.ts";
import { normalized } from "../paint/turns.ts";
import { areaOf, nearestOf, overWood, stationsOf } from "./bark.ts";
import { type Growth, sizeOf, timber } from "./growth.ts";

/** Any direction square to another. */
export function aside(way: Vec3, turn: number): Vec3 {
  const a = normalized(cross(way, Math.abs(way[1]) > 0.9 ? [1, 0, 0] : UP));
  return along(scale(a, Math.cos(turn)), cross(way, a), Math.sin(turn));
}

interface Weathered {
  readonly line: Line;
  /** How many strokes to spend, and how broad they are. */
  readonly n: number;
  readonly size: number;
  readonly seed: number;
  /** The ramp and value of the limb. */
  readonly row: number;
  readonly tone: number;
  /** How much of its bark still holds, and how much lichen it has. */
  readonly rags: number;
  readonly lichen?: number;
  /** How far from its beginning a limb still swells out of its parent. Strokes are short there, or they would stand off the bend like bristles. */
  readonly swell?: number;
  readonly skip?: ((p: Vec3) => boolean) | undefined;
}

/** A place on old wood where a stroke is laid. */
interface Spot {
  readonly draw: Draw;
  readonly size: number;
  readonly seed: number;
  readonly up: number;
  readonly turn: number;
  readonly sun: number;
  /** A slow drift in value. */
  readonly field: number;
  /** Whether bark still holds there. */
  readonly isRag: boolean;
  readonly grain: Vec3;
}

interface Stroke {
  readonly dir: Vec3;
  readonly w: number;
  readonly h: number;
  readonly mark: number;
  readonly row?: number;
  readonly tone: number;
}

/** Cracks keep to a few lines round the limb, so they join into long ones. */
const isCrack = ({ turn, up, seed, size }: Spot): boolean =>
  noise((turn / TAU) * 9 + seed, (up * 0.35) / size) > 0.6;

function stroked(spot: Spot, tone: number, lichen: number): Stroke | undefined {
  const { draw, size, sun, field, isRag, grain } = spot;
  const what = draw();
  const { streak: mark } = MARK;
  if (what < 0.3) {
    if (!isCrack(spot)) return undefined;
    const w = (0.12 + 0.2 * draw()) * size;
    const h = (0.006 + 0.007 * draw()) * size;
    return { dir: grain, w, h, mark, tone: tone - 0.1 - 0.04 * draw() };
  }
  if (isRag && what < 0.72) {
    return {
      dir: grain,
      w: (0.1 + 0.14 * draw()) * size,
      h: (0.014 + 0.014 * draw()) * size,
      mark,
      tone: tone - 0.035 + 0.03 * sun + (draw() - 0.5) * 0.02,
    };
  }
  if (what > 1 - 0.09 * lichen && field > 0.5) {
    return {
      dir: [draw() - 0.5, draw() - 0.5, draw() - 0.5],
      w: (0.02 + 0.025 * draw()) * size,
      h: (0.016 + 0.018 * draw()) * size,
      mark: oneOf([MARK.blot, MARK.birch, MARK.blot2], draw),
      row: draw() < 0.75 ? R.moss : R.straw,
      tone: -0.06 + 0.08 * sun,
    };
  }
  // Broad planes, light where the bark came off last and gray where it has long been bare.
  return {
    dir: grain,
    w: (0.13 + 0.18 * draw()) * size,
    h: (0.012 + 0.016 * draw()) * size,
    mark,
    tone:
      tone +
      lerp(-0.035, 0.035, sun) +
      0.08 * (field - 0.5) +
      (draw() - 0.5) * 0.015,
  };
}

export function weathered(
  { bags }: Paint,
  { surface }: Limb,
  asked: Weathered,
): void {
  const { line, n: many, size, seed, row, tone, rags, skip } = asked;
  const { lichen = 0.5, swell = 0 } = asked;
  const most = 0.13 * longOf(line);
  const tip = line.at(-1) as Vec3;
  const stations = stationsOf(line);
  const per = many / Math.max(0.05, areaOf(surface));
  overWood(surface, per, seed, (p, n, draw, here) => {
    if (skip?.(p)) return;
    const near = nearestOf(stations, p);
    const { way: axis } = near;
    const gap = gapOf(p, line[0] as Vec3);
    const free = swell > 0 ? smooth(0.7, 1.8, gap / swell) : 1;
    if (free < 0.15) return;
    const up = dot(p, axis);
    const out = sub(p, near.p);
    const side = aside(axis, 0);
    const turn = Math.atan2(dot(out, cross(axis, side)), dot(out, side));
    const toSun = dot(n, SUN_SIDE) * 0.7 + 0.45 * n[1];
    const [x, z] = [Math.cos(turn), Math.sin(turn)];
    const grain = add(axis, [
      (draw() - 0.5) * 0.12,
      (draw() - 0.5) * 0.12,
      (draw() - 0.5) * 0.12,
    ]);
    const torn =
      fbm(x * 0.9 + seed * 3, z * 0.9 + (up * 1.5) / size, 2) +
      0.35 * (rags - 0.4);
    const spot = {
      draw,
      size,
      seed,
      up,
      turn,
      sun: smooth(-0.35, 0.8, toSun),
      field: fbm(x * 1.2 + seed, z * 1.2 + (up * 0.9) / size, 2),
      isRag: smooth(0.5, 0.62, torn) > 0.5,
      grain,
    };
    const stroke = stroked(spot, tone, lichen);
    if (stroke === undefined) return;
    const thick = sizeOf(squareTo(out, axis));
    const room = Math.min(
      stroke.w,
      most,
      0.03 + 0.8 * gapOf(p, tip),
      2.6 * thick + 0.03,
    );
    bags.solids.add({
      p,
      n,
      dir: normalized(squareTo(stroke.dir, n)),
      w: room * (0.3 + 0.7 * free),
      h: stroke.h,
      mark: stroke.mark,
      row: stroke.row ?? row,
      tone: stroke.tone + here,
      face: 0,
      lift: 0.005,
      seed: draw(),
    });
  });
}

interface Cracks {
  readonly n: number;
  readonly row: number;
  readonly tone: number;
  readonly size: number;
}

/** Long cracks that open and close along the grain. Each keeps to one line of the wood from ring to ring, so its strokes join, and its sunny lip is light. */
export function cracks(
  { bags: { solids } }: Paint,
  { surface, rings: { count, sides } }: Limb,
  draw: Draw,
  { n: many, row, tone, size }: Cracks,
): void {
  const at = (i: number, s: number): number =>
    i * sides + (((s % sides) + sides) % sides);
  const both = { row, mark: MARK.streak, face: 0 };
  for (let c = 0; c < many; c++) {
    const from = 1 + Math.trunc(draw() * count * 0.6);
    const far = Math.round(count * (0.25 + 0.4 * draw()));
    const to = Math.min(count - 1, from + far);
    const wide = (0.014 + 0.016 * draw()) * size;
    let s = Math.trunc((c / many) * sides + draw() * 2);
    for (let i = from; i < to; i++) {
      const turn = strayOf(draw);
      const [here, next] = [at(i, s), at(i + 1, s + turn)];
      s += turn;
      const a = surface.place(here);
      const b = surface.place(next);
      const way = sub(b, a);
      const long = sizeOf(way);
      if (!(long > 1e-3)) continue;
      const n = normalized(add(surface.normal(here), surface.normal(next)));
      const open = Math.sin((Math.PI * (i - from + 0.7)) / (to - from + 0.4));
      const p = mix(a, b, 0.5);
      const dir = scale(way, 1 / long);
      const lip = cross(n, dir);
      const up = dot(lip, SUN_SIDE) + 0.5 * lip[1] > 0 ? -1 : 1;
      const h = wide * (0.35 + 0.65 * open);
      solids.add({
        ...both,
        p,
        n,
        dir,
        w: long * 0.68,
        h,
        tone: tone - 0.2,
        lift: 0.009,
        seed: draw(),
      });
      if (i % 3 > 0) continue;
      solids.add({
        ...both,
        p: along(p, lip, up * h * 0.75),
        n,
        dir,
        w: long * 0.8,
        h: h * 0.7,
        tone: tone + 0.06,
        lift: 0.007,
        seed: draw(),
      });
    }
  }
}

/** Now and then a crack goes over to the line beside its own. */
function strayOf(draw: Draw): -1 | 0 | 1 {
  if (draw() >= 0.12) return 0;
  return draw() < 0.5 ? 1 : -1;
}

/** Where a limb broke: a pale core and a few thin slivers, one or two of them long. An old break has gone as gray as the bark. */
export function splinter(
  of: Growth,
  draw: Draw,
  line: Line,
  radius: number,
  isOld: boolean,
): void {
  const end = line.at(-1) as Vec3;
  const way = wayOn(line, 1);
  const many = radius < 0.07 ? 2 : 6;
  const first = draw() * TAU;
  if (radius > 0.03) {
    const core = limbOf(
      [-0.9, -0.15, 0.12].map((o) => along(end, way, o * radius)),
      (t) => radius * (t < 0.9 ? 0.86 : 0.02),
      { sides: 9 },
    );
    if (isOld) timber(of, core, R.timber, -0.17);
    else timber(of, core, R.bone, -0.22);
  }
  const [most, few] = isOld ? [R.bark, R.timber] : [R.bone, R.straw];
  for (let i = 0; i < many; i++) {
    const d = aside(way, first + (i / many) * TAU + 1.1 * draw());
    const root = along(end, d, radius * (0.45 + 0.35 * draw()));
    const from = along(root, way, -radius);
    const top = along(from, way, radius * (0.9 + 2.3 * draw() ** 3));
    const to = along(top, d, radius * 0.5 * (draw() - 0.4));
    const flat = draw() * TAU;
    const sliver = limbOf(
      [from, mix(from, to, 0.5), to],
      (t, h) =>
        radius *
          0.42 *
          (1 - t) ** 0.8 *
          (0.35 + 0.65 * Math.abs(Math.cos(h + flat))) +
        0.0015,
      { sides: 5 },
    );
    timber(of, sliver, i % 3 === 0 ? few : most, -0.1);
  }
}
