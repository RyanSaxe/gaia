// The line where stones go into the earth: the dark about it and the turf that
// closes it.

import {
  type Stream,
  TAU,
  type Vec3,
  along,
  clamp,
  cross,
  distance,
  fbm,
  lerp,
  mix,
  smooth,
} from "@gaia/numbers";
import { R } from "../paint/light.ts";
import { MARK, type Marks } from "../paint/marks.ts";
import { TINT } from "../paint/paint.ts";
import { LAWN, roll, wobble } from "./chances.ts";
import { depth, highest, slice } from "./stone.ts";
import {
  type Canvas,
  type Company,
  type Dab,
  companies,
  dab,
  spread,
} from "../paint/touches.ts";
import { type Known, shut } from "./worn.ts";

/** One place of the open line where the stones meet the ground. */
export interface Foot {
  readonly p: Vec3;
  /** The way out from the stone. */
  readonly out: Vec3;
  /** How high the stone stands there. */
  readonly tall: number;
  /** 0 to 1: a slow drift along the foot, so growth gathers in places. */
  readonly lush: number;
}

/** A place every hand's breadth, but none inside another stone. */
export function footOf(all: readonly Known[], rand: Stream): Foot[] {
  const o = rand.range(0, 90);
  return all.flatMap((k) => {
    const tall = highest(k.s);
    if (tall < 0.03) return [];
    const others = all.filter((j) => j !== k);
    const isHidden = (p: Vec3): boolean =>
      others.some(
        (j) =>
          Math.hypot(j.at[0] - p[0], j.at[2] - p[2]) < j.r &&
          depth(j.s, p) > -0.02,
      );
    return slice(k.s, 0.02).flatMap(({ a, b, out }) => {
      const n = Math.max(1, Math.round(distance(a, b) / 0.05));
      return Array.from({ length: n }, (_, i): Foot[] => {
        const p = mix(a, b, (i + rand.next()) / n);
        if (isHidden(p)) return [];
        const drift = fbm(p[0] * 1.3 + o, p[2] * 1.3, 2);
        const before: Vec3 = [p[0] + out[0] * 0.1, 0.05, p[2] + out[2] * 0.1];
        const lush = Math.max(
          smooth(0.36, 0.62, drift),
          0.95 * shut(before, others, 0.3),
        );
        return [{ p: [p[0], 0, p[2]], out, tall, lush }];
      }).flat();
    });
  });
}

/** One place of many along the foot, `i` of `most`. */
const placeOn = (
  feet: readonly Foot[],
  i: number,
  most: number,
  rand: Stream,
): Foot => feet[Math.floor(((i + rand.next()) / most) * feet.length)] as Foot;

/** The dark where a stone goes into the earth: one soft low wash on the ground about its foot. */
export function contact(
  { paint }: Canvas,
  feet: readonly Foot[],
  rand: Stream,
  most: number,
  wide: number,
): void {
  for (let i = 0; i < most && feet.length > 0; i++) {
    const { p, out, tall } = placeOn(feet, i, most, rand);
    const w = wide * rand.range(0.7, 1.3) * Math.min(1, 0.4 + tall);
    dab(paint.bags.stains, {
      p: [p[0] + out[0] * w * 0.3, 0.035, p[2] + out[2] * w * 0.3],
      n: [0, 1, 0],
      dir: cross(out, [0, 1, 0]),
      w: w * 1.3,
      h: w * 0.75,
      mark: MARK.puff,
      row: R.lawn,
      tone: LAWN - 0.1,
      ao: 0.8,
      face: 0,
      lift: 0.01,
      seed: rand.next(),
    });
  }
}

/** How many tufts a part of turf holds, and how many such parts there are. */
const TUFTS = { count: 14, variants: 96 } as const;

function tufts(marks: Marks, draw: () => number): void {
  for (const [x, z] of spread(TUFTS.count, draw)) {
    const h = lerp(0.72, 1.28, draw());
    marks.add({
      p: [x, 0.54 * (h - 1), z],
      n: [0, 1, 0],
      dir: [0, 0, 0],
      w: h * lerp(0.6, 0.95, draw()),
      h,
      mark: MARK.tuft,
      row: draw() < 0.2 ? R.moss : TINT,
      tone: roll(draw, 0.05),
      face: 1,
      seed: draw(),
      flex: 0.012,
    });
  }
}

const meanHigh = (of: readonly Dab[]): number =>
  of.reduce((sum, d) => sum + (d.h as number), 0) / of.length;

/** Lays a company of tufts as one part. */
function layTufts(
  { paint, unlike }: Canvas,
  { marks, p, wide }: Company,
  row: number,
  f: Stream,
): void {
  const h = meanHigh(marks);
  const many = marks.length / TUFTS.count;
  const variant = unlike.pick("tufts", p, h * 1.6, TUFTS.variants, () =>
    f.next(),
  );
  paint.part("rock/tufts", variant, tufts, {
    bag: "grass",
    p: [p[0], p[1] + 0.54 * h, p[2]],
    turn: f.range(0, TAU),
    size: wide,
    mark: h * Math.max(1, Math.sqrt(many)),
    full: Math.min(1, many),
    tone: marks.reduce((sum, d) => sum + (d.tone as number), 0) / marks.length,
    row,
  });
}

/** A skirt that closes the line, long blades in the corners where nobody mows, and those of them that have gone to seed. */
type Growth = "skirt" | "blades" | "seeded";

interface Turf {
  readonly rand: Stream;
  readonly most: number;
  /** The height of its long blades, in meters. */
  readonly tall: number;
  /** The share of long blades that have gone to seed, because nobody mows. */
  readonly wild: number;
}

function growthOf(isLong: boolean, isSeeded: boolean): Growth {
  if (isSeeded) return "seeded";
  return isLong ? "blades" : "skirt";
}

function tuftAt(
  { p, out, tall: stone, lush }: Foot,
  { rand, tall, wild }: Turf,
): readonly [Growth, Dab] {
  const isLong = rand.next() < 0.12 + 0.75 * lush ** 1.5;
  const d = isLong
    ? rand.next() ** 1.4 * (0.12 + 0.36 * lush)
    : rand.next() * 0.12;
  const high = isLong
    ? rand.range(0.7, 1.25) *
      lerp(0.6, 1.15, lush) *
      lerp(1, 0.55, clamp(d * 1.8))
    : rand.range(0.32, 0.55);
  const s = tall * high * Math.min(1, 0.35 + stone * 1.3);
  const at = along(p, out, d - 0.03);
  const isSeeded = isLong && rand.next() < wild;
  const w = s * rand.range(0.6, 0.95);
  const mown = (): number => (rand.next() < 0.2 ? R.moss : R.lawn);
  return [
    growthOf(isLong, isSeeded),
    {
      // Each clump goes down into the earth, so it still stands when the ground falls away.
      p: [at[0], -0.03 - d * 0.18, at[2]],
      rise: [0, s * 0.54, 0],
      n: [0, 1, 0],
      dir: [0, 0, 0],
      w,
      h: s,
      mark: MARK.tuft,
      row: isSeeded ? R.wild : mown(),
      tone:
        (isSeeded ? -0.12 : 0) +
        LAWN -
        0.09 +
        0.05 * (isLong ? 1 : 0) +
        d * 0.12 +
        wobble(rand, 0.05),
      face: 1,
      seed: rand.next(),
      flex: 0.012,
    },
  ];
}

/** Turf about the foot. */
export function turf(canvas: Canvas, feet: readonly Foot[], how: Turf): void {
  if (feet.length === 0) return;
  const { rand, most } = how;
  const grown: Readonly<Record<Growth, Dab[]>> = {
    skirt: [],
    blades: [],
    seeded: [],
  };
  for (let i = 0; i < most; i++) {
    const [growth, tuft] = tuftAt(placeOn(feet, i, most, rand), how);
    grown[growth].push(tuft);
  }
  const f = rand.fork("tufts");
  for (const [growth, all] of Object.entries(grown)) {
    if (all.length === 0) continue;
    for (const c of companies(all, 2.3 * meanHigh(all))) {
      if (c.marks.length < 4 || c.wide < 0.3 * meanHigh(c.marks)) {
        for (const d of c.marks) dab(canvas.paint.bags.grass, d);
      } else {
        layTufts(canvas, c, growth === "seeded" ? R.wild : R.lawn, f);
      }
    }
  }
}
