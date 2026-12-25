import { type Sweep, vertexOf } from "@gaia/forms";
import { TAU, type Vec3, clamp, dot, sub } from "@gaia/numbers";
import { Box } from "../box.ts";
import { fromHalf, toHalfDown } from "../codes.ts";
import { type Measured, type Piece, piecesOf } from "./coarser.ts";
import {
  ASIDE,
  AXES,
  CORNER_BITS,
  FORM,
  type Form,
  HEAD,
  JOINT_REACH,
  MOST_RINGS,
  bounceOf,
  far,
  fieldsOf,
  frameOf,
  headOf,
  jointRadius,
  lightAt,
  put,
  readCorner,
  spanOf,
  unitOf,
  wayOn,
} from "./format.ts";

/** How far a corner may stand from the painter's own, in meters, where all of a ring moves together and where each corner is kept. */
const NEAR = 0.0012;
const FREE = 0.002;
/** A round ring is lit as a cone, unless that is off by more than this many radians where the wood is wider than 3 cm, as in a root bent so sharply that its rings cross. Such a sweep keeps the light of its corners. */
const TURNED = 0.3;
const WIDE = 0.03;

/** Rounded up, so that a range always holds what it must. */
function halfUp(value: number): number {
  let half = toHalfDown(value);
  while (fromHalf(half) < value) half++;
  return half;
}
const errorCode = (error: number): number =>
  clamp(Math.ceil(4 * Math.log2(Math.max(error, 1e-4) / 1e-4) - 1e-6), 0, 63);
const spanCode = (span: number): number =>
  clamp(
    Math.ceil(14 * (Math.log2(Math.max(span, 2 ** -10)) + 10) - 1e-6),
    0,
    255,
  );
const jointCode = (radius: number): number =>
  clamp(Math.round(64 * Math.log2(Math.max(radius, 1e-3) / 1e-3)), 0, 1023);

const each = (of: (a: 0 | 1 | 2) => number): Vec3 => [of(0), of(1), of(2)];

/** A corner seen from its ring: how far out it lies, how far along and how far aside. */
interface Offset {
  readonly out: number;
  readonly along: number;
  readonly aside: number;
}

/** A sweep with its rings rounded to the steps they are packed in, and its corners measured from those. */
class Rings {
  readonly sweep: Sweep;
  /** The middle of each ring's own corners, in the steps of its box and in meters. */
  readonly exact: readonly Vec3[];
  readonly low: Vec3;
  readonly size: Vec3;
  readonly steps: readonly Vec3[];
  readonly middles: readonly Vec3[];
  readonly axis: number;
  readonly turns: readonly number[];
  readonly offsets: readonly Offset[];

  constructor(sweep: Sweep) {
    this.sweep = sweep;
    const { count, sides, positions } = sweep;
    this.exact = Array.from({ length: count }, (_, i) =>
      each((a) => {
        let sum = 0;
        for (let k = 0; k < sides; k++) {
          sum += positions[(i * sides + k) * 3 + a] as number;
        }
        return sum / sides;
      }),
    );
    const across = (a: 0 | 1 | 2): readonly number[] =>
      this.exact.map((c) => c[a]);
    this.low = each((a) => Math.floor(Math.min(...across(a)) * 1024));
    this.size = each((a) =>
      spanCode(Math.max(...across(a)) - this.low[a] / 1024),
    );
    const begin = each((a) => this.low[a] / 1024);
    const span = each((a) => spanOf(this.size[a]));
    this.steps = this.exact.map((c) =>
      each((a) =>
        clamp(Math.round(((c[a] - begin[a]) / span[a]) * 16_383), 0, 16_383),
      ),
    );
    this.middles = this.steps.map((q) =>
      each((a) => begin[a] + (q[a] / 16_383) * span[a]),
    );
    const middle = (i: number): Vec3 =>
      this.middles[clamp(i, 0, count - 1)] as Vec3;
    const ways = this.middles.map((_, i) =>
      unitOf(sub(middle(i + 1), middle(i - 1))),
    );
    this.axis = axisFor(ways);
    const turned = ways.map((way, i) => this.#turnOf(i, way));
    this.turns = turned.map(({ turn }) => turn);
    this.offsets = turned.flatMap(({ offsets }) => offsets);
  }

  /** How far a ring is turned from its axis, in 256 steps, and its corners as seen from there. */
  #turnOf(
    i: number,
    way: Vec3,
  ): { readonly turn: number; readonly offsets: Offset[] } {
    const { sides, positions } = this.sweep;
    const [a, b] = frameOf(way, AXES[this.axis] as Vec3);
    const flat = Array.from({ length: sides }, (_, k) => {
      const d = sub(
        vertexOf(positions, i * sides + k),
        this.middles[i] as Vec3,
      );
      const round = (k / sides) * TAU;
      return { u: dot(d, a), v: dot(d, b), along: dot(d, way), round };
    });
    let [x, y] = [0, 0];
    for (const { u, v, round } of flat) {
      x += u * Math.cos(round) + v * Math.sin(round);
      y += v * Math.cos(round) - u * Math.sin(round);
    }
    const turn = Math.round((Math.atan2(y, x) / TAU + 1) * 256) & 255;
    const offsets = flat.map(({ u, v, along, round }) => {
      const h = (turn / 256) * TAU + round;
      return {
        out: Math.max(0, u * Math.cos(h) + v * Math.sin(h)),
        along,
        aside: v * Math.cos(h) - u * Math.sin(h),
      };
    });
    return { turn, offsets };
  }

  /** Something found over the corners of a ring. */
  ring(i: number, of: (offsets: readonly Offset[]) => number): number {
    const { sides } = this.sweep;
    return of(this.offsets.slice(i * sides, (i + 1) * sides));
  }
}

/** The axis that a line runs along least. One further on has to be clearly better. */
function axisFor(ways: readonly Vec3[]): number {
  let [axis, best] = [0, 9];
  for (const [i, ref] of AXES.entries()) {
    const most = Math.max(...ways.map((way) => Math.abs(dot(way, ref))));
    if (most >= best - 0.15) continue;
    best = most;
    axis = i;
  }
  return axis;
}

/** What the painter chose of its value, without the light from the grass, which the page finds from the normal. */
class Tones {
  readonly own: readonly number[];
  readonly low: number;
  readonly span: number;
  readonly means: readonly number[];
  /** Whether every ring has one value all round. */
  readonly isPlain: boolean;

  constructor({ tone, normals, bounce, count, sides }: Sweep) {
    this.own = tone.map(
      (t, j) => t - (bounce ? bounceOf(vertexOf(normals, j)) : 0),
    );
    this.low = clamp(Math.floor((Math.min(...this.own) + 0.6) * 255), 0, 255);
    const most = Math.max(...this.own);
    this.span = clamp(Math.ceil((most - this.#base) * 63 - 1e-6), 0, 63);
    this.means = Array.from({ length: count }, (_, i) => {
      let sum = 0;
      for (let k = 0; k < sides; k++) {
        sum += (this.own[i * sides + k] as number) / sides;
      }
      return sum;
    });
    const mean = (j: number): number =>
      this.means[Math.trunc(j / sides)] as number;
    this.isPlain = this.own.every((t, j) => Math.abs(t - mean(j)) < 0.012);
  }

  get #base(): number {
    return this.low / 255 - 0.6;
  }

  shareOf(tone: number): number {
    return this.span === 0 ? 0 : clamp(((tone - this.#base) * 63) / this.span);
  }
}

/** The ranges that corners of one form are packed in. */
interface Ranges {
  /** The largest radius, as a half. */
  readonly radius: number;
  /** The radius of each ring, in 1,023 steps of the largest. */
  readonly radii: readonly number[];
  /** The least share of its ring's radius that a corner has, in 31 steps. */
  readonly least: number;
  /** How far a corner lies along, at most, as a half. */
  readonly reach: number;
}

const mostOf = (of: readonly Offset[], value: (o: Offset) => number): number =>
  of.reduce((most, o) => Math.max(most, value(o)), 1e-4);

function rangesOf(rings: Rings, form: Form): Ranges {
  const { sweep, offsets } = rings;
  const { sides } = sweep;
  const isRound = form === FORM.round;
  const own = rings.turns.map((_, i) =>
    rings.ring(i, (corners) =>
      isRound
        ? corners.reduce((sum, { out }) => sum + out / sides, 0)
        : corners.reduce((most, { out }) => Math.max(most, out), 0),
    ),
  );
  const aside =
    form === FORM.wide ? mostOf(offsets, (o) => Math.abs(o.aside)) : 0;
  const radius = halfUp(Math.max(1e-4, ...own, aside));
  const whole = fromHalf(radius);
  const radii = own.map((r) =>
    isRound
      ? Math.round((r / whole) * 1023)
      : Math.ceil((r / whole) * 1023 - 1e-6),
  );
  const shares = offsets.map(({ out }, j) => {
    const ring = radii[Math.trunc(j / sides)] as number;
    return out / Math.max(1e-9, (ring / 1023) * whole);
  });
  return {
    radius,
    radii,
    least: isRound ? 0 : Math.floor(Math.min(1, ...shares) * 31),
    reach:
      form >= FORM.free ? halfUp(mostOf(offsets, (o) => Math.abs(o.along))) : 0,
  };
}

/** Bits that a joint takes before the rings. */
const JOINT = 64;

/** The light is bent toward a parent within three of its radii. Where a limb begins a thousand radii away the parent is a hair, and nothing of that shows. */
function jointFor({ joins, positions }: Sweep): Sweep["joins"] {
  if (joins === undefined) return undefined;
  const off = joins.to.map((v, a) => Math.abs(v - (positions[a] as number)));
  return Math.max(...off) < 1000 * joins.radius ? joins : undefined;
}

function writeJoint(
  body: Uint32Array,
  { to, way, radius }: NonNullable<Sweep["joins"]>,
  first: Vec3,
): void {
  const code = jointCode(radius);
  const own = jointRadius(code);
  const off = sub(to, first);
  const radii = Math.max(...off.map(Math.abs)) / own;
  const reach = JOINT_REACH.findIndex((most) => most >= radii);
  if (reach < 0) {
    throw new Error(`A sweep begins ${radii.toFixed(0)} radii from its joint.`);
  }
  const most = own * (JOINT_REACH[reach] as number);
  for (const [a, v] of off.entries()) {
    put(body, a * 12, 12, ((v / most) * 0.5 + 0.5) * 4095);
  }
  put(body, 36, 10, code);
  put(body, 46, 2, reach);
  for (const [a, v] of wayOn(way).entries()) put(body, 48 + a * 8, 8, v);
}

/** A sweep written in one form: the head that all its pieces share, and what that points to. */
interface Written {
  readonly head: Uint32Array;
  readonly body: Uint32Array;
  readonly isJoined: boolean;
}

function writeRings(
  body: Uint32Array,
  rings: Rings,
  tones: Tones,
  form: Form,
  { radius, radii, least, reach }: Ranges,
  before: number,
): void {
  const { count, sides } = rings.sweep;
  const whole = fromHalf(radius);
  const low = least / 31;
  const along = fromHalf(reach) || 1;
  const aside = ASIDE[form] * whole || 1;
  /** A corner in the shares of its ranges. */
  const sharesOf = (j: number, own: number): readonly number[] => {
    const corner = rings.offsets[j] as Offset;
    const isEven = own <= 0 || low >= 1;
    return [
      isEven ? 1 : clamp((corner.out / own - low) / (1 - low)),
      (corner.along / along) * 0.5 + 0.5,
      (corner.aside / aside) * 0.5 + 0.5,
      tones.shareOf(tones.own[j] as number),
    ];
  };
  for (let i = 0; i < count; i++) {
    const o = before + i * 64;
    const step = radii[i] as number;
    const own = (step / 1023) * whole;
    for (const [a, q] of (rings.steps[i] as Vec3).entries()) {
      put(body, o + a * 14, 14, q);
    }
    put(body, o + 42, 10, step);
    put(body, o + 52, 8, rings.turns[i] as number);
    put(body, o + 60, 4, tones.shareOf(tones.means[i] as number) * 15);
    if (form === FORM.round) continue;
    for (let k = 0; k < sides; k++) {
      const j = i * sides + k;
      const shares = sharesOf(j, own);
      let at = before + count * 64 + j * CORNER_BITS[form];
      for (const [f, bits] of fieldsOf(form).entries()) {
        put(body, at, bits, (shares[f] as number) * (2 ** bits - 1));
        at += bits;
      }
    }
  }
}

function writeLight(
  body: Uint32Array,
  normals: ArrayLike<number>,
  count: number,
  from: number,
): void {
  for (let j = 0; j < count; j++) {
    for (const [a, v] of wayOn(vertexOf(normals, j)).entries()) {
      put(body, from + j * 16 + a * 8, 8, v);
    }
  }
}

function written(rings: Rings, tones: Tones, form: Form): Written {
  const { sweep } = rings;
  const { count, sides, normals } = sweep;
  const ranges = rangesOf(rings, form);
  const isRound = form === FORM.round;
  const joint = isRound ? jointFor(sweep) : undefined;
  const before = joint === undefined ? 0 : JOINT;
  const light = lightAt(before / 64 + count, count * sides, form);
  const lights = isRound ? 0 : Math.ceil((count * sides) / 4);
  const body = new Uint32Array((light + lights) * 2);
  if (joint !== undefined) writeJoint(body, joint, rings.middles[0] as Vec3);
  writeRings(body, rings, tones, form, ranges, before);
  if (!isRound) writeLight(body, normals, count * sides, light * 64);
  const head = new Uint32Array(HEAD * 2);
  for (const [a, v] of rings.low.entries()) put(head, a * 20, 20, v + 524_288);
  put(head, 60, 2, form);
  put(head, 62, 2, rings.axis);
  put(head, 84, 6, count - 1);
  put(head, 90, 1, Number(sweep.bounce));
  put(head, 93, 1, Number(joint !== undefined));
  put(head, 96, 7, sides - 1);
  put(head, 103, 6, sweep.row);
  put(head, 109, 5, ranges.least);
  put(head, 114, 6, tones.span);
  for (const [a, v] of rings.size.entries()) put(head, 128 + a * 8, 8, v);
  put(head, 152, 8, tones.low);
  put(head, 160, 16, ranges.radius);
  put(head, 176, 16, ranges.reach);
  return { head, body, isJoined: joint !== undefined };
}

/** Heads first, then what they hold. */
function laid(
  list: readonly {
    readonly heads: readonly Uint32Array[];
    readonly body: Uint32Array;
    readonly isJoined: boolean;
  }[],
): Uint32Array {
  let at = list.reduce((n, { heads }) => n + heads.length, 0) * HEAD;
  const size = list.reduce((n, { body }) => n + body.length, at * 2);
  const words = new Uint32Array(size);
  let id = 0;
  for (const { heads, body, isJoined } of list) {
    for (const head of heads) {
      words.set(head, id * HEAD * 2);
      put(words, (id * HEAD + 1) * 64, 20, at + Number(isJoined));
      id++;
    }
    words.set(body, at * 2);
    at += body.length / 2;
  }
  return words;
}

/** What a form makes of the corners it was given, as the page will read it. */
function readBack(
  { sweep, offsets }: Rings,
  form: Written,
): {
  readonly corners: Float64Array;
  /** The farthest any corner lies from its place. */
  readonly off: number;
  /** Whether the light of wood that is wide enough to see is turned too far. */
  readonly isTurned: boolean;
} {
  const { sides, positions, normals } = sweep;
  const words = laid([{ ...form, heads: [form.head] }]);
  const head = headOf(words, 0);
  const corners = new Float64Array(offsets.length * 3);
  let off = 0;
  let isTurned = false;
  for (const [j, { out }] of offsets.entries()) {
    const { p, n } = readCorner(words, head, Math.trunc(j / sides), j % sides);
    corners.set(p, j * 3);
    off = Math.max(off, far(p, vertexOf(positions, j)));
    const turned = Math.acos(clamp(dot(n, vertexOf(normals, j)), -1, 1));
    if (turned > TURNED && 2 * out > WIDE) isTurned = true;
  }
  return { corners, off, isTurned };
}

/** A piece's own head: the one of its sweep, with its rings and how it grows coarser. */
function headFor(
  head: Uint32Array,
  piece: Piece,
  isFree: boolean,
): Uint32Array {
  const own = head.slice();
  let last = 0;
  for (const [i, { halve, error }] of piece.steps.entries()) {
    last = Math.min(63, Math.max(last + 1, errorCode(error)));
    put(own, 192 + i * 8, 2, halve);
    put(own, 194 + i * 8, 6, last);
  }
  put(own, 120, 6, piece.to);
  put(own, 248, 6, piece.from);
  put(own, 254, 1, Number(isFree));
  return own;
}

/** Packs a sweep in the leanest form that still stands where the painter put it. */
function packOne(sweep: Sweep): {
  readonly heads: readonly Uint32Array[];
  readonly body: Uint32Array;
  readonly isJoined: boolean;
} {
  const { sides, free } = sweep;
  if (sides > 128) {
    throw new Error(`A sweep may have 128 sides, not ${sides}.`);
  }
  const rings = new Rings(sweep);
  const tones = new Tones(sweep);
  for (const form of [FORM.round, FORM.lean, FORM.free, FORM.wide]) {
    if (!tones.isPlain && form < FORM.free) continue;
    const made = written(rings, tones, form);
    const { corners, off, isTurned } = readBack(rings, made);
    if (form < FORM.wide && off > (form < FORM.free ? NEAR : FREE)) continue;
    if (form === FORM.round && isTurned) continue;
    const pieces = piecesOf(measured(rings, corners));
    return {
      ...made,
      heads: pieces.map((piece) => headFor(made.head, piece, free)),
    };
  }
  throw new Error("A sweep fits no form.");
}

function measured(rings: Rings, corners: Float64Array): Measured {
  const along = [0];
  for (let i = 1; i < rings.exact.length; i++) {
    const by = far(rings.exact[i] as Vec3, rings.exact[i - 1] as Vec3);
    along.push((along[i - 1] as number) + by);
  }
  const wide = along.map(
    (_, i) =>
      2 *
      rings.ring(i, (of) => of.reduce((most, o) => Math.max(most, o.out), 0)),
  );
  const { middles } = rings;
  return { sides: rings.sweep.sides, corners, middles, along, wide };
}

/** A curve with more rings than a head can count, as a long vine or an old leaning bole has, becomes several sweeps that share the ring where they meet. */
function counted(sweep: Sweep): Sweep[] {
  const { count, sides, positions, normals, tone, line, joins, ...rest } =
    sweep;
  if (count <= MOST_RINGS) return [sweep];
  const parts = Math.ceil((count - 1) / (MOST_RINGS - 1));
  const cut = (p: number): number => Math.round((p * (count - 1)) / parts);
  return Array.from({ length: parts }, (_, p): Sweep => {
    const [from, to] = [cut(p), cut(p + 1) + 1];
    const of = (list: ArrayLike<number>, wide: number): number[] =>
      Array.from(list).slice(from * wide, to * wide);
    return {
      ...rest,
      count: to - from,
      sides,
      positions: of(positions, sides * 3),
      normals: of(normals, sides * 3),
      tone: of(tone, sides),
      line: line.slice(from, to),
      ...(p > 0 || joins === undefined ? {} : { joins }),
    };
  });
}

export interface PackedSweeps {
  readonly words: Uint32Array;
  /** How many heads there are. */
  readonly pieces: number;
  readonly low: Vec3;
  readonly high: Vec3;
}

export function packSweeps(sweeps: readonly Sweep[]): PackedSweeps {
  const box = new Box();
  for (const { positions } of sweeps) box.holdAll(positions);
  const list = sweeps.flatMap(counted).map(packOne);
  return {
    words: laid(list),
    pieces: list.reduce((n, { heads }) => n + heads.length, 0),
    low: box.low,
    high: box.high,
  };
}
