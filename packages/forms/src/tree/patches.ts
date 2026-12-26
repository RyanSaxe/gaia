// Patches of small growth that lie on bark: ivy and moss.

import { type Vec3, cross, dot, oneOf } from "@gaia/numbers";
import { type Draw, UP } from "../beds/chance.ts";
import { R } from "../paint/light.ts";
import { MARK, type Mark } from "../paint/marks.ts";
import { normalized } from "../paint/turns.ts";
import { anyVariant, laidAlong } from "./faces.ts";
import type { Growth } from "./growth.ts";

/** Leaves in one patch of ivy. */
export const IVY = 16;

/** How far a patch of ivy reaches on a stem of this girth. */
export const ivyWide = (girth: number): number => Math.min(0.2, 0.7 * girth);

function ivyLeaf(draw: Draw, i: number, flex: number): Mark {
  const isUnder = i % 3 === 1;
  const a = i * 2.39996 + 0.8 * draw();
  const k = Math.sqrt((i + draw()) / IVY);
  const x = 0.65 * Math.cos(a) * k;
  const y = Math.sin(a) * k;
  const size = (isUnder ? 0.056 : 0.04) * (0.7 + 0.55 * draw());
  const off = isUnder ? 0.08 : 0.2 + 0.4 * draw() * (1 - 0.6 * k);
  const brushes = isUnder
    ? [MARK.ragged, MARK.birch]
    : [MARK.lobed, MARK.leaves, MARK.birch, MARK.lobed];
  return {
    p: [x, y, off - (x * x) / 4],
    n: [
      x * 0.4 + (draw() - 0.5) * 0.5,
      (draw() - 0.5) * 0.5,
      (draw() - 0.5) * 0.2,
    ],
    dir: [x * 0.7 + (draw() - 0.5) * 0.7, -0.9, (draw() - 0.5) * 0.7],
    w: size * 1.1,
    h: size * 0.95,
    mark: oneOf(brushes, draw),
    row: R.ivy,
    tone:
      (isUnder ? -0.11 : 0.055) +
      (!isUnder && draw() < 0.2 ? 0.03 : 0) +
      (draw() - 0.5) * 0.03,
    ao: isUnder ? 0.8 : 1,
    face: 0.35,
    lift: 0.01,
    seed: draw(),
    flex,
  };
}

interface IvyPatch {
  readonly p: Vec3;
  /** The way the bark faces there. */
  readonly out: Vec3;
  readonly wide: number;
  /** How large its leaves are against the usual. */
  readonly leaf: number;
  readonly tone: number;
  /** Whether it hangs in the air. */
  readonly isHanging: boolean;
}

/** A patch of ivy leaves lying on bark. In its own space x runs round the stem, y up it and z out of it. */
export function ivyPatch(
  { planter }: Growth,
  draw: Draw,
  { p, out, wide, leaf, tone, isHanging }: IvyPatch,
): void {
  const side: Vec3 = [-out[2], 0, out[0]];
  const round = normalized(dot(side, side) < 1e-6 ? [1, 0, 0] : side);
  const flex = isHanging ? 0.02 : 0.004;
  planter.paint.part(
    isHanging ? "ivy hanging" : "ivy",
    anyVariant(draw),
    (marks, own) => {
      for (let i = 0; i < IVY; i++) marks.add(ivyLeaf(own, i, flex));
    },
    {
      bag: "leaves",
      p,
      turn: laidAlong(round, cross(out, round)),
      size: wide,
      mark: leaf,
      full: 1,
      tone,
      light: normalized([out[0], out[1] + 0.3, out[2]]),
      own: 0.4,
    },
  );
}

/** Marks in a patch of fine dry tufts, and in one of the soft stain under them. */
export const TUFTS = 20;
export const PUFFS = 6;

interface MossPatch {
  readonly p: Vec3;
  readonly out: Vec3;
  readonly wide: number;
  readonly mark: number;
  readonly tone: number;
  readonly full: number;
}

/** A place in a patch, for the `i`-th of so many marks. */
function strewn(draw: Draw, i: number, many: number): Vec3 {
  const a = i * 2.39996 + draw();
  const k = Math.sqrt((i + draw()) / many);
  return [Math.cos(a) * k, k, Math.sin(a) * k];
}

function mossTuft(draw: Draw, i: number): Mark {
  const [x, , z] = strewn(draw, i, TUFTS);
  return {
    p: [x, 0, z],
    n: UP,
    dir: [draw() - 0.5, draw() - 0.5, draw() - 0.5],
    w: 0.016 + 0.018 * draw(),
    h: 0.012 + 0.013 * draw(),
    mark: oneOf([MARK.ragged, MARK.birch, MARK.ragged], draw),
    row: R.moss,
    tone: 0.04 * (draw() - 0.5),
    face: 0.2,
    lift: 0.01,
    seed: draw(),
  };
}

function mossPuff(draw: Draw, i: number): Mark {
  const [x, k, z] = strewn(draw, i, PUFFS);
  return {
    p: [x, -0.1 * k * k, z],
    n: [x * 0.35, 1, z * 0.35],
    dir: [draw() - 0.5, 0, draw() - 0.5],
    w: 0.8 + 0.5 * draw(),
    h: 0.7 * (0.8 + 0.5 * draw()),
    mark: MARK.puff,
    row: R.moss,
    tone: 0.03 * (draw() - 0.5),
    face: 0,
    lift: 0.03,
    seed: draw(),
  };
}

/** A patch of moss. In its own space x and z lie along the wood and y out of it. */
export function mossPatch(
  { planter }: Growth,
  draw: Draw,
  how: "tufts" | "puffs",
  { p, out, wide, mark, tone, full }: MossPatch,
): void {
  const any: Vec3 = [draw() - 0.5, draw() - 0.5, draw() - 0.5];
  const x = normalized(cross(any, out));
  const isTufts = how === "tufts";
  planter.paint.part(
    `moss ${how}`,
    anyVariant(draw),
    (marks, own) => {
      const many = isTufts ? TUFTS : PUFFS;
      const one = isTufts ? mossTuft : mossPuff;
      for (let i = 0; i < many; i++) marks.add(one(own, i));
    },
    {
      bag: isTufts ? "leaves" : "stains",
      p,
      turn: laidAlong(x, out),
      size: wide,
      mark,
      full,
      tone,
    },
  );
}
