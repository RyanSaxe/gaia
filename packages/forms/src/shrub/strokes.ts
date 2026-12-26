// The single strokes everything low and green is painted with: leaves, stems,
// and the lines they grow along.

import { type Vec3, add, along, clamp, lerp, mix, sub } from "@gaia/numbers";
import { type Draw, UP, calm, gapOf, strayed, wobble } from "../beds/chance.ts";
import { SUNUP } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { normalized } from "../paint/turns.ts";
import type { Line } from "../lines.ts";
import type { Taker } from "./sow.ts";

/** A whole turn as these plants reckon it. */
export const ROUND = 6.28318;

/** A way to turn a dab: any, but a little more often toward z. */
export function anyWay(draw: Draw): Vec3 {
  const [x, y, z] = strayed(draw, 1, 1, 1);
  return normalized([x, y, z + 0.2]);
}

/** For `keep`: a mark of a plan, which keeps its own normal until its placement calms it. */
export const TRUE = 1e6;

export interface Leaf {
  /** Its root, and the way it grows. */
  readonly p: Vec3;
  readonly dir: Vec3;
  readonly long: number;
  readonly wide: number;
  readonly row: number;
  readonly tone: number;
  readonly n?: Vec3;
  /** How far it keeps its normal and is not turned across the sun. */
  readonly keep?: number;
  readonly face?: number;
  readonly mark?: number;
  readonly flex?: number;
  readonly lift?: number;
}

/** One leaf from its root. As a streak it is pointed at both ends. */
export function leaf(
  bag: Taker,
  {
    p,
    dir,
    long,
    wide,
    row,
    tone,
    n = UP,
    keep = 0.35,
    face = 0.5,
    mark = MARK.streak,
    flex = 0.012,
    lift = 0,
  }: Leaf,
): void {
  const way = normalized(dir);
  bag.add({
    p: along(p, way, long * 0.48),
    n: calm(n, keep),
    dir: way,
    w: long * 0.52,
    h: wide * (mark === MARK.streak ? 1.4 : 0.8),
    mark,
    row,
    tone,
    face,
    lift,
    flex,
    seed: 0.5,
  });
}

export interface Stalk {
  readonly wide: number;
  readonly row: number;
  readonly tone: number;
  readonly flex?: number;
  /** How wide it is at its tip, against its foot. */
  readonly taper?: number;
  readonly n?: Vec3;
}
const STALK_LIGHT = calm(SUNUP, 0.5);

/** A thin stem along a line, in a few long flat marks that overlap. */
export function stalk(
  bag: Taker,
  line: Line,
  { wide, row, tone, flex = 0.01, taper = 0.5, n = STALK_LIGHT }: Stalk,
): void {
  for (const [i, b] of line.slice(1).entries()) {
    const a = line[i] as Vec3;
    const t = i / Math.max(1, line.length - 1);
    bag.add({
      p: mix(a, b, 0.5),
      n,
      dir: normalized(sub(b, a)),
      w: gapOf(b, a) * 0.68,
      h: wide * lerp(1, taper, t) * 4.2,
      mark: MARK.flat,
      row,
      tone: tone + 0.05 * t,
      face: 0.95,
      flex: flex * t,
      seed: 0.5,
    });
  }
}

export interface Arching {
  /** How far it sinks under its own weight, and strays at each step. */
  readonly sag?: number;
  readonly crook?: number;
  readonly steps?: number;
  /** It never falls lower than this. */
  readonly floor?: number;
}

/** The line of a limb that leaves `p`, sinks under its own weight and wanders a little. */
export function arch(
  p: Vec3,
  dir: Vec3,
  long: number,
  draw: Draw,
  { sag = 0.6, steps = 6, crook = 0.12, floor = -0.02 }: Arching = {},
): Vec3[] {
  const line = [p];
  let way = normalized(dir);
  let at = p;
  for (let i = 0; i < steps; i++) {
    const by: Vec3 = [
      wobble(draw, crook),
      wobble(draw, crook) - (sag * 2 * (i + 0.5)) / steps / steps,
      wobble(draw, crook),
    ];
    way = normalized(add(way, by));
    const [x, y, z] = along(at, way, long / steps);
    at = [x, y < floor ? floor : y, z];
    line.push(at);
  }
  return line;
}

/** Which piece of a line a share `t` of its way lies on, and how far along that. */
function pieceOf(line: Line, t: number): readonly [i: number, rest: number] {
  const u = clamp(t, 0, 0.9999) * (line.length - 1);
  const i = Math.floor(u);
  return [i, u - i];
}

export function placeOn(line: Line, t: number): Vec3 {
  const [i, rest] = pieceOf(line, t);
  return mix(line[i] as Vec3, line[i + 1] as Vec3, rest);
}

export function runOn(line: Line, t: number): Vec3 {
  const [i] = pieceOf(line, t);
  return normalized(sub(line[i + 1] as Vec3, line[i] as Vec3));
}
