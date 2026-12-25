// The walls of a home. A wall is a frame whose z points outward, a width and a top
// line, and everything on it is placed in that frame.

import {
  type Vec3,
  clamp,
  drawsFrom,
  fbm,
  lerp,
  noise,
  smooth,
} from "@gaia/numbers";
import type { Matrix4 } from "../three.ts";
import type { Ruin, Ruins } from "./decay.ts";
import { Shell } from "./shell.ts";
import type { Asked } from "./site.ts";
import { type Run, frameAt, outOf, placeIn, within } from "./space.ts";
import {
  type Both,
  type Drum,
  SIDES,
  type Side,
  type Span,
  type Volume,
  both,
} from "./volumes.ts";

export type Coat = "plaster" | "boards" | "stone" | "logs" | "round";

/** A wall as it was built. */
interface Outline {
  readonly volume: Volume;
  readonly frame: Matrix4;
  readonly back: Matrix4;
  /** The way it faces. */
  readonly n: Vec3;
  readonly w: number;
  /** How high it was built at a place along it. */
  readonly top: (x: number) => number;
  readonly coat: Coat;
  /** Its number, or -1 for a side of a drum. */
  readonly id: number;
  /** The gable end it closes, or the slope it carries. */
  readonly end?: Side;
  readonly side?: Side;
  /** Whether it goes up into a gable. */
  readonly isGable: boolean;
}

/** A wall as it stands now. */
export interface Wall extends Outline {
  /** Where it stands at all, if it is broken. */
  readonly runs?: readonly Run[];
  readonly isOn: (x: number) => boolean;
  /** How high it still is. */
  readonly line: (x: number) => number;
}

type Raise = (
  volume: Span,
  inner: Matrix4,
  w: number,
  rest: Pick<Outline, "top" | "end" | "side"> & { readonly isGable?: boolean },
) => void;

function outlinesOf({ plan, t }: Asked): Outline[] {
  const out: Outline[] = [];
  const isSolid = t.coat === "stone" || t.coat === "logs";
  const raise: Raise = (volume, inner, w, rest) => {
    const frame = within(volume.frame, inner);
    out.push({
      volume,
      frame,
      back: frame.clone().invert(),
      n: outOf(frame),
      w,
      coat: volume.skin === "rough" && !isSolid ? "boards" : t.coat,
      id: out.length,
      isGable: false,
      ...rest,
    });
  };
  for (const v of plan.volumes) {
    if (v.round || v.skin === "posts" || v.skin === "glass") continue;
    if (v.beneath === undefined) raiseSpan(v, raise);
    else raiseRoom(v, raise);
  }
  return out;
}

const facingEnd = (e: Side): number => (e > 0 ? 0 : Math.PI);
const facingSide = (s: Side): number => (s * Math.PI) / 2;

/** A room under another roof: four walls that go up to it. */
function raiseRoom(v: Span, raise: Raise): void {
  const raiseTo = (inner: Matrix4, w: number): void =>
    raise(v, inner, w, {
      top: (x) => {
        const p = placeIn(inner, x, 0, -0.02);
        return v.roofY(p[0], p[2]) + 0.08;
      },
    });
  for (const e of SIDES) {
    raiseTo(frameAt(0, 0, (e * v.l) / 2, facingEnd(e)), v.w);
  }
  for (const s of SIDES) {
    raiseTo(frameAt((s * v.w) / 2, 0, 0, facingSide(s)), v.l);
  }
}

function raiseSpan(v: Span, raise: Raise): void {
  const under = 0.1 + Math.min(0.2, v.thick);
  for (const end of SIDES) {
    const isFull = v.hip[end] >= 1;
    const roof = (x: number, z: number): number =>
      v.roofY(v.cx + end * x, end * z) - under;
    raise(v, frameAt(v.cx, 0, (end * v.l) / 2, facingEnd(end)), v.w, {
      top: (x) =>
        isFull ? Math.min(v.h, roof(x, v.l / 2)) : roof(x, v.l / 2 - 0.01),
      end,
      isGable: !isFull && v.sides.length > 1,
    });
  }
  for (const side of v.sides) {
    const at = side * v.wide[side];
    raise(v, frameAt(at, 0, 0, facingSide(side)), v.l, {
      top: (x) => v.roofY(at, clamp(-side * x, -v.l / 2, v.l / 2)) - under,
      side,
    });
  }
}

/** A flat face on a drum. */
const faceOn = (volume: Drum, frame: Matrix4, w: number): Wall => ({
  volume,
  frame,
  back: frame.clone().invert(),
  n: outOf(frame),
  w,
  top: () => volume.h,
  line: () => volume.h,
  isOn: () => true,
  coat: "round",
  id: -1,
  isGable: false,
});

/** Four sides of a drum, to stand things against. */
const facesOf = (v: Drum): Wall[] =>
  [0, 1, 2, 3].map((k) => {
    const a = (k * Math.PI) / 2;
    const x = v.x + Math.sin(a) * v.radius;
    const z = v.z + Math.cos(a) * v.radius;
    return faceOn(v, frameAt(x, 0, z, a), 2.1);
  });

/** Where the door of a round hut is let into it. */
export const doorFaceOf = (v: Drum): Wall =>
  faceOn(v, v.frame.clone().setPosition(v.x, 0, v.z + v.radius - 0.04), 1.2);

/** Where a wall stands at all, in stretches long enough to look like a wall. */
function runsOf(o: Outline, shell: Shell): Run[] {
  const runs: Run[] = [];
  const n = Math.ceil(o.w / 0.1);
  let from: number | undefined;
  for (let i = 0; i <= n + 1; i++) {
    const x = lerp(-o.w / 2, o.w / 2, Math.min(1, i / n));
    const isOut =
      i <= n && !shell.hides(placeIn(o.frame, x, 1, 0), o.volume, -0.12);
    if (isOut) from ??= x;
    else if (from !== undefined) {
      if (x - from > 0.8 || x - from > o.w * 0.9) runs.push([from, x]);
      from = undefined;
    }
  }
  return runs;
}

const isOnRun =
  (runs: readonly Run[]) =>
  (x: number): boolean =>
    runs.some(([a, b]) => x >= a - 0.001 && x <= b + 0.001);

/** How high each corner of a broken volume is, so that walls that meet have come down together. */
interface Broken {
  readonly up: Both<boolean>;
  readonly low: number;
  readonly corner: Both<Both<number>>;
}

/** Decides how much of the walls still stands. One field over the ground does so for the whole house. */
class Falling {
  readonly #seed: number;
  readonly #ruins: Ruins;
  readonly #broken = new Map<Volume, Broken>();

  constructor(volumes: readonly Volume[], ruins: Ruins, seed: number) {
    this.#seed = seed;
    this.#ruins = ruins;
    for (const v of volumes) {
      const { broke } = this.ruinOf(v);
      if (broke > 0 && !v.round) this.#broken.set(v, this.#cornersOf(v));
    }
  }

  ruinOf(v: Volume): Ruin {
    return this.#ruins.get(v) as Ruin;
  }

  brokenOf(v: Volume): Broken | undefined {
    return this.#broken.get(v);
  }

  /** How far from the usual height a wall came down at a place. */
  drift([x, , z]: Vec3): number {
    return fbm(x * 0.34 + this.#seed * 0.7, z * 0.34 + 9, 3) - 0.5;
  }

  #cornersOf(v: Span): Broken {
    const { stands, kept } = this.ruinOf(v);
    const draw = drawsFrom(this.#seed + 690 + Math.trunc(v.x * 10));
    const isUp = (e: Side): boolean => draw() < stands || kept?.end === e;
    const up = v.sides.length > 1 ? both(isUp) : both(() => false);
    const low = lerp(0.95, 1.9, draw());
    const heightAt = (s: Side, e: Side): number => {
      if (up[e]) return Math.min(v.eaves[s], v.h) * lerp(0.72, 1, draw());
      const at = placeIn(v.frame, s * v.wide[s], 0, (e * v.l) / 2);
      return Math.min(v.h, Math.max(0.5, low + 0.5 + 3.4 * this.drift(at)));
    };
    return { up, low, corner: both((s) => both((e) => heightAt(s, e))) };
  }
}

const signOf = (x: number): Side => (x < 0 ? -1 : 1);

/** The height of the corner that a place along a wall is nearer to. */
function cornerOf(o: Outline, { corner, low }: Broken, x: number): number {
  const near = signOf(x);
  if (o.end !== undefined) return corner[signOf(o.end * near)][o.end];
  if (o.side !== undefined) return corner[o.side][signOf(-o.side * near)];
  return low;
}

/** Whether the roof that is left covers a wall there, from 0 to 1. Under it the wall is whole. */
function keptAt(o: Outline, { kept }: Ruin, x: number): number {
  if (kept === undefined) return 0;
  if (o.end !== undefined) return o.end === kept.end ? 1 : 0;
  if (o.side === undefined) return 0;
  const { l } = o.volume as Span;
  const along = (-o.side * x) / l + 0.5;
  const far = Math.abs(along - (kept.end > 0 ? 1 : 0));
  return smooth(kept.share + 0.2, kept.share, far);
}

/** How a wall breaks: its own bite out of one side, and the noise along its edge. */
interface Bite {
  readonly o: number;
  readonly bite: number;
}
function biteOf(seed: number, id: number): Bite {
  const draw = drawsFrom(seed + 700 + id * 13);
  const o = draw() * 50;
  if (draw() >= 0.75) return { o, bite: 0 };
  return { o, bite: (draw() < 0.5 ? -1 : 1) * lerp(0.5, 1.1, draw()) };
}

/** Boards snap in lengths, and stones crumble. */
const crumbled = (coat: Coat, x: number, o: number): number =>
  coat === "boards"
    ? (noise(Math.floor(x / 0.42) * 7.3 + o, 3.3) - 0.5) * 1.1
    : (fbm(x * 2.4 + o, 7.7, 2) - 0.5) * 0.6;

/** How high a broken wall still is. */
function lineOf(
  outline: Outline,
  runs: readonly Run[],
  falling: Falling,
  ruin: Ruin,
  { o, bite }: Bite,
): (x: number) => number {
  const { w, end, frame, coat, top: topAt } = outline;
  const broken = falling.brokenOf(outline.volume) as Broken;
  const isHigh = end !== undefined && (ruin.up ?? broken.up)[end];
  const isOn = isOnRun(runs);
  const middleOf = (x: number, top: number, d: number): number => {
    if (!isHigh) {
      return broken.low + 3.4 * falling.drift(placeIn(frame, x, 0, 0));
    }
    const worn = Math.max(0, fbm(x * 0.6 + o, 3.1, 3) - 0.5) * 2;
    const side = smooth(0.1, 1, (x * Math.sign(bite) * 2) / w);
    return top - 0.1 - worn - 2.2 * Math.abs(bite) * side * smooth(0, 1, d);
  };
  return (x) => {
    if (!isOn(x)) return -1;
    const top = topAt(x);
    const d = w / 2 - Math.abs(x);
    const fine = crumbled(coat, x, o) * smooth(0, 0.5, d);
    const inward = smooth(0, isHigh ? 0.8 : 1.9, d);
    const corner = cornerOf(outline, broken, x);
    let y = lerp(corner, middleOf(x, top, d), inward) + fine;
    y = lerp(top, Math.min(top - 0.05, y), smooth(0.05, 0.6, ruin.broke));
    const kept = keptAt(outline, ruin, x);
    if (kept > 0) y = lerp(y, top - 0.03, kept);
    // It breaks along its courses.
    const course = Math.round(y / 0.19) * 0.19 * 0.6 + y * 0.4;
    return Math.min(top, Math.max(0.3, course));
  };
}

type Standing = Outline & { readonly runs?: readonly Run[] };

/** A remnant of roof needs the walls beneath it. Where the end it rests on was swallowed by another room, it rests on the other or has fallen too. */
function settled(
  v: Volume,
  ruin: Ruin,
  walls: readonly Standing[],
  broken: Broken | undefined,
): Ruin {
  if (broken === undefined) return ruin;
  const { up } = broken;
  const { kept, ...rest } = ruin;
  if (kept === undefined || v.round) return { ...ruin, up };
  const own = walls.filter((wall) => wall.volume === v);
  const shareOf = ({ runs = [], w }: Standing): number =>
    runs.reduce((sum, [a, b]) => sum + b - a, 0) / w;
  const isClosed = (e: Side): boolean =>
    own.some((wall) => wall.end === e && shareOf(wall) > 0.7);
  const isSided = (e: Side): boolean =>
    own.every(
      ({ side, runs = [] }) =>
        side === undefined ||
        [0.06, kept.share * 0.8].every((k) =>
          isOnRun(runs)(-side * e * v.l * (0.5 - k)),
        ),
    );
  const other = kept.end === 1 ? -1 : 1;
  const end = ([kept.end, other] as const).find(
    (e) => isClosed(e) && isSided(e),
  );
  if (end === undefined) return { ...rest, gone: 1, up };
  return {
    ...rest,
    kept: { end, share: kept.share },
    up: both((e) => e === end || up[e]),
  };
}

export interface Standings {
  readonly shell: Shell;
  readonly walls: readonly Wall[];
  readonly faces: readonly Wall[];
}

/** Raises the walls of a home and lets them come down as far as its ruins say. */
export function raiseWalls(asked: Asked, ruins: Ruins): Standings {
  const { plan, seed } = asked;
  const { volumes } = plan;
  const before = new Shell(volumes, ruins);
  const falling = new Falling(volumes, ruins, seed);
  const outlines = outlinesOf(asked).map((o): Standing =>
    falling.brokenOf(o.volume) === undefined
      ? o
      : { ...o, runs: runsOf(o, before) },
  );
  const after = new Map(
    volumes.map((v) => [
      v,
      settled(v, falling.ruinOf(v), outlines, falling.brokenOf(v)),
    ]),
  );
  const walls = outlines.map((o): Wall => {
    const { runs, top, w } = o;
    if (runs === undefined) {
      return { ...o, line: top, isOn: (x) => Math.abs(x) <= w / 2 + 0.001 };
    }
    const ruin = after.get(o.volume) as Ruin;
    const line = lineOf(o, runs, falling, ruin, biteOf(seed, o.id));
    return { ...o, runs, isOn: isOnRun(runs), line };
  });
  const drums = volumes.flatMap((v) => (v.round && !v.hangs ? facesOf(v) : []));
  return {
    shell: new Shell(volumes, after),
    walls,
    faces: [...walls, ...drums],
  };
}
