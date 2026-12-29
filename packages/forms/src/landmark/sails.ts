// The sails of a windmill: a stock, a lattice on its trailing side, and canvas laced
// over it. Neglect takes the canvas first, then the bars, then the arms.

import {
  TAU,
  type Vec3,
  clamp,
  drawsFrom,
  fbm,
  lerp,
  noise,
  oneOf,
} from "@gaia/numbers";
import type { Draw } from "../beds/chance.ts";
import { cylinderOf } from "../bodies.ts";
import { Joiner } from "../home/joiner.ts";
import { outOf, placeIn, wayIn, within } from "../home/space.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import type { Solids } from "../paint/solids.ts";
import { Surface, gridOf } from "../surface.ts";
import { Matrix4 } from "../three.ts";
import { garland } from "./garland.ts";
import { type Site, range, seedOf } from "./site.ts";

interface Wheel {
  readonly long: number;
  /** How far the whole wheel is turned. */
  readonly start: number;
  /** Which of its arms are left, and how many it had. */
  readonly arms: readonly number[];
  readonly of: number;
  /** The arm that a fallen wheel stands on. It is whole, or the wheel would hang in the air. */
  readonly foot?: number;
  /** Angular spin speed in rad/s about the hub shaft; omitted or 0 keeps the wheel static. */
  readonly speed?: number;
  /** Initial spin phase offset in radians. */
  readonly phase?: number;
}

/** One arm: its frame, how long it is, how much of that is left, and how wide its sail. */
interface Arm {
  readonly frame: Matrix4;
  readonly long: number;
  readonly left: number;
  readonly from: number;
  readonly wide: number;
  readonly beam: number;
}

const ACROSS = 10;
const DOWN = 26;

function lattice(
  site: Site,
  { frame, long, left, from, wide, beam }: Arm,
  draw: Draw,
  target: Solids,
): readonly number[] {
  const { decay } = site;
  const joiner = new Joiner(target, frame);
  const top: Vec3 = [0, long * left, 0];
  joiner.bar([0, -0.1, 0], top, beam * 1.2, R.timber, 0.04, beam);
  /** The bars across that are left: how far up each is, and from where to where it reaches. */
  const bars: (readonly [y: number, low: number, high: number])[] = [];
  const n = Math.round((long - from) / 0.42);
  for (let k = 0; k <= n; k++) {
    const y = lerp(from, long * 0.985, k / n);
    if (y > long * left || draw() < decay * 0.4) continue;
    const share = draw() < decay * 0.4 ? 0.6 : 1;
    const size: Vec3 = [wide * 1.32 * share, 0.055, 0.05];
    joiner.box([wide * 0.36, y, 0.05], size, R.timber, 0.1);
    bars.push([y, wide * 0.36 - size[0] / 2, wide * 0.36 + size[0] / 2]);
  }
  for (const [x, share] of [
    [-wide * 0.28, 0.8],
    [wide * 0.5, 0.9],
    [wide, 1],
  ] as const) {
    const lost = decay * share * draw() * 0.7;
    const end = long * 0.985 * Math.min(left, 1 - lost);
    const isHeld = bars.some(
      ([y, low, high]) => y < end && low < x && x < high,
    );
    if (end <= from + 0.4 || !isHeld) continue;
    const [a, b]: [Vec3, Vec3] = [
      [x, from, 0.07],
      [x, end, 0.07],
    ];
    joiner.bar(a, b, 0.06, R.timber, 0.12, 0.05);
  }
  return bars.map(([y]) => y);
}

/** Sail cloth wind-flex weight at normalized `(u, v)`. */
function sailClothFlex(u: number, v: number): number {
  if (u <= 0 || u >= 1 || v <= 0 || v >= 1) return 0;
  return Math.sin(Math.PI * u) * (0.35 + 0.25 * Math.sin(Math.PI * v));
}

/** Builds a flipped shaded back face sharing the exact same wind flex so sails read solidly from behind. */
function flippedBackFace(
  whole: Surface,
  index: readonly number[],
  tone: Float32Array,
  flex: Float32Array,
): Surface {
  const pos = Float32Array.from(whole.positions);
  for (let i = 2; i < pos.length; i += 3) pos[i] = (pos[i] as number) - 0.012;
  const norm = Float32Array.from(whole.normals, (n) => -n);
  const backIdx: number[] = [];
  for (let i = 0; i < index.length; i += 3) {
    backIdx.push(
      index[i] as number,
      index[i + 2] as number,
      index[i + 1] as number,
    );
  }
  const backTone = Float32Array.from(tone, (t) => t - 0.08);
  return new Surface(pos, norm, backIdx, backTone, flex);
}

/** Paints wind-flexing canvas weave strokes exclusively over surviving sail cloth. */
function paintSailWeave(
  site: Site,
  frame: Matrix4,
  long: number,
  from: number,
  low: number,
  wide: number,
  o: number,
  reachAt: (v: number) => number,
): void {
  const { decay, wild } = site;
  const own = drawsFrom(o * 90 + 3);
  const n = outOf(frame);
  for (let i = 0; i < 40 * long; i++) {
    const [u, v] = [own(), own()];
    if (u > reachAt(v) - 0.05) continue;
    site.paint.bags.solids.add({
      p: placeIn(
        frame,
        wide * lerp(0.08, 0.92, u),
        lerp(from + 0.2, low - 0.15, v),
        0.14 + 0.1 * Math.sin(u * Math.PI),
      ),
      n,
      dir: wayIn(frame, own() < 0.6 ? 0.2 : 1, 1, 0),
      w: 0.1 + 0.16 * own(),
      h: 0.02 + 0.05 * own(),
      mark: oneOf([MARK.streak, MARK.ragged], own),
      row: R.white,
      tone: 0 - 0.1 * decay + (own() - 0.6) * 0.05 - 0.1 * wild,
      face: 0,
      lift: 0.02,
      flex: sailClothFlex(u, v) * 0.28,
      seed: own(),
    });
  }
}

function canvas(
  site: Site,
  { frame, long, left, from, wide }: Arm,
  barYs: readonly number[],
  draw: Draw,
  target: Solids,
  isSpinning: boolean,
): void {
  const { decay, wild, isRuined, isDerelict } = site;
  if (isRuined && draw() < 0.55) return;
  const rip = 0.75 - decay * 0.5;
  const o = draw() * 50;
  const low = Math.min(
    isDerelict ? long * range(draw, 0.35, 0.7) : long * 0.97 * left,
    long * 0.97 * left,
  );
  if (barYs.length === 0 || low <= from + 0.25) return;
  const whole = gridOf(
    (u, v) => [
      wide * lerp(0.02, 0.98, u),
      lerp(from + 0.06, low, v),
      0.12 + 0.1 * Math.sin(u * Math.PI) * (1 + 0.5 * noise(v * 7 + o, 2)),
    ],
    ACROSS,
    DOWN,
  );
  const isRipped = decay > 0.2;
  // Monotonic stock-anchored strip reach supported by intact lattice bars so torn sail scraps never float detached.
  const reachAt = (v: number): number => {
    const y = lerp(from + 0.06, low, v);
    if (!barYs.some((by) => Math.abs(by - y) <= 0.58)) return 0;
    if (!isRipped) return 1;
    const ragged = rip * 1.25 - 0.1 + (fbm(v * 3.4 + o, o, 2) - 0.5) * 0.65;
    return clamp(ragged, 0, 1);
  };
  const index = whole.index.filter((_, i, all) => {
    const first = all[i - (i % 6)] as number;
    const u = ((first % (ACROSS + 1)) + 0.5) / ACROSS;
    const v = (Math.floor(first / (ACROSS + 1)) + 0.5) / DOWN;
    return u <= reachAt(v);
  });
  if (index.length === 0) return;
  // Its strips of cloth lie three rows wide, each a hair lighter or darker than the next.
  const tone = Float32Array.from({ length: whole.count }, (_, i) => {
    const strip = Math.trunc(Math.floor(i / (ACROSS + 1)) / 3);
    const stained = 0.12 * wild * noise(i * 0.13, o);
    return -0.03 - stained + (strip % 2 > 0 ? 0.012 : -0.012);
  });
  const flex = Float32Array.from({ length: whole.count }, (_, i) => {
    const col = i % (ACROSS + 1);
    const row = Math.floor(i / (ACROSS + 1));
    return sailClothFlex(col / ACROSS, row / DOWN);
  });
  const cloth = new Surface(whole.positions, whole.normals, index, tone, flex);
  const joiner = new Joiner(target, frame);
  joiner.add(cloth, R.white, 0.02 - 0.1 * decay);
  joiner.add(
    flippedBackFace(whole, index, tone, flex),
    R.white,
    0.02 - 0.1 * decay,
  );
  // Skip static billboard weave marks and ivy garlands while spinning so nothing hovers in mid-air.
  if (isSpinning) return;
  paintSailWeave(site, frame, long, from, low, wide, o, reachAt);
  if (decay <= 0.6) return;
  const line = [
    placeIn(frame, 0, from, 0.1),
    placeIn(frame, wide * 0.6, long * 0.5 * left, 0.1),
  ];
  garland(site, line, seedOf(draw), { per: 60, drop: 0.8, bare: 0.3 });
}

/** Chooses a spinning `MovingPart` solid bucket when the wheel turns, or static `site.paint.built` otherwise. */
function sailTarget(
  site: Site,
  frame: Matrix4,
  { foot, speed, phase }: Pick<Wheel, "foot" | "speed" | "phase">,
): { readonly target: Solids; readonly isSpinning: boolean } {
  const isSpinning = !site.isRuined && foot === undefined && Boolean(speed);
  if (!isSpinning || speed === undefined) {
    return { target: site.paint.built, isSpinning: false };
  }
  const part = site.paint.moving({
    kind: "spin",
    pivot: placeIn(frame, 0, 0, 0),
    axis: outOf(frame),
    speed,
    ...(phase === undefined ? {} : { phase }),
  });
  return { target: part.built, isSpinning: true };
}

/** Hangs a wheel of sails. It turns in the plane of its frame. */
export function sails(
  site: Site,
  frame: Matrix4,
  wheel: Wheel,
  draw: Draw,
): void {
  const { long, start, arms, of, foot } = wheel;
  const { target, isSpinning } = sailTarget(site, frame, wheel);
  const beam = 0.13 + long * 0.012;
  const wide = long * (of > 4 ? 0.155 : 0.2);
  for (const i of arms) {
    const turn = new Matrix4().makeRotationZ(start + (i * TAU) / of);
    const isBroken = site.isDerelict && draw() < 0.5;
    const left = i !== foot && isBroken ? range(draw, 0.45, 0.8) : 1;
    const arm = {
      frame: within(frame, turn),
      long,
      left,
      from: long * 0.17,
      wide,
      beam,
    };
    const barYs = lattice(site, arm, draw, target);
    canvas(site, arm, barYs, draw, target, isSpinning);
  }
  const joiner = new Joiner(target, frame);
  const hub = cylinderOf(beam * 2, beam * 2.3, beam * 3, 12);
  joiner.add(hub.turnedX(Math.PI / 2), R.timber, -0.05);
  const cap = cylinderOf(beam * 0.9, beam * 1.3, beam * 1.2, 12);
  const before = cap.turnedX(Math.PI / 2).shifted(0, 0, beam * 1.9);
  joiner.add(before, R.dark, 0.12);
}
