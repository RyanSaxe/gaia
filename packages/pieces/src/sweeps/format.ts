// How a sweep lies in words: a trunk or a limb as rings with a middle, a thickness
// and a turn, and corners only where a ring is not round. All words of a thing are
// one list of 64 bit words, each kept as two of 32.
//
//   head    4 words a piece, all heads first. A sweep whose parts grow coarser at
//           different distances, as a trunk and its roots, has several pieces over
//           the same rings.
//     0  where its box begins 3 x 20 in 1/1024 m, form of its corners 2, axis its
//        turns are measured from 2
//     1  its first ring 20, rings less one 6, takes light from the grass 1, 2 free,
//        joined 1, 2 free, sides less one 7, ramp 6, least share of the radius 5,
//        span of tones 6, last ring of this piece 6, 2 free
//     2  size of its box 3 x 8, tone 8, largest radius 16, largest offset along 16
//     3  how it grows coarser: 7 steps of what is halved 2 and how far that strays 6,
//        then the first ring of this piece 6, whether it stands free 1, 1 free
//   joint   only where it grows from another, just before its rings: a place on that
//           one 3 x 12, that one's radius 10, how many radii the place may lie off 2,
//           the way it runs 2 x 8
//   ring    middle 3 x 14 in the box, radius 10, turn 8, tone 4
//   corners as many to a ring as it has sides, by their form: how far out 8; or out
//           10, along 10, aside 6, tone 6; or all four at 16
//   light   the way each of those corners faces 2 x 8. A round ring needs none: it is
//           lit as a cone.

import {
  TAU,
  type Vec3,
  along,
  clamp,
  cross,
  dot,
  lerp,
  smooth,
  sub,
} from "@gaia/numbers";
import { bounce } from "@gaia/forms";
import { folded, fromHalf } from "../codes.ts";

export const HEAD = 4;
export const STEPS = 7;
/** The most rings a head can count. */
export const MOST_RINGS = 64;
/** Corners by form: none, how far out, freely moved, and freely and finely. */
export const FORM = { round: 0, lean: 1, free: 2, wide: 3 } as const;
export type Form = (typeof FORM)[keyof typeof FORM];
export const CORNER_BITS = [0, 8, 32, 64] as const;
/** How far a corner may move aside, in shares of the largest radius. */
export const ASIDE = [0, 0, 0.125, 1] as const;
/** How many of its parent's radii a limb may begin from it. */
export const JOINT_REACH = [4, 16, 128, 1024] as const;
/** What a step halves. The last one takes the piece away. */
export const HALVE = { gone: 0, sides: 1, rings: 2, both: 3 } as const;
export type Halve = (typeof HALVE)[keyof typeof HALVE];

const size = (a: Vec3): number => Math.sqrt(dot(a, a));
export const far = (a: Vec3, b: Vec3): number => size(sub(a, b));
export function unitOf(a: Vec3): Vec3 {
  const l = size(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}

/** The axes a ring's turn may be measured from. A sweep takes the one it runs along least. */
export const AXES: readonly Vec3[] = [
  unitOf([0.31, 0.12, 0.94]),
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
];

/** The way to the sun over the ground, as the page's shader has it. */
const SUN_SIDE: Vec3 = [-0.7446, 0, 0.6675];
/** Light thrown back by the grass. */
export const bounceOf = (n: Vec3): number => bounce(n, SUN_SIDE);

export const spanOf = (code: number): number => 2 ** (code / 14 - 10);
export const jointRadius = (code: number): number => 1e-3 * 2 ** (code / 64);

/** Writes a whole number into some bits. */
export function put(
  words: Uint32Array,
  at: number,
  bits: number,
  value: number,
): void {
  const v = Math.max(0, Math.min(2 ** bits - 1, Math.round(value)));
  const [i, s] = [at >>> 5, at & 31];
  words[i] = (words[i] as number) | (v << s);
  if (s + bits > 32) {
    words[i + 1] = (words[i + 1] as number) | (v >>> (32 - s));
  }
}

export function get(words: Uint32Array, at: number, bits: number): number {
  const [i, s] = [at >>> 5, at & 31];
  let v = (words[i] as number) >>> s;
  if (s + bits > 32) v |= (words[i + 1] as number) << (32 - s);
  return (v & (2 ** bits - 1)) >>> 0;
}

/** A direction as a place on a square of 255 by 255. */
export function wayOn(n: Vec3): readonly [number, number] {
  const sum = Math.abs(n[0]) + Math.abs(n[1]) + Math.abs(n[2]);
  const [a, b] = folded(n[0] / sum, n[1] / sum, n[2]);
  return [(a * 0.5 + 0.5) * 255, (b * 0.5 + 0.5) * 255];
}

function unfolded(a: number, b: number): Vec3 {
  const [x, y] = [(a / 255) * 2 - 1, (b / 255) * 2 - 1];
  const z = 1 - Math.abs(x) - Math.abs(y);
  const t = Math.max(-z, 0);
  return unitOf([x + (x >= 0 ? -t : t), y + (y >= 0 ? -t : t), z]);
}

/** What a step of growing coarser strays, in meters. */
export const strayOf = (code: number): number => 1e-4 * 2 ** (code / 4);

/** How a piece grows coarser as it is seen from farther away. */
export interface Growth {
  /** Its first and its last ring among those of its sweep. */
  readonly from: number;
  readonly to: number;
  /** Whether no leaves hide that it is gone. */
  readonly isFree: boolean;
  /** What is halved, one after another, and how far that strays. With the last step the piece is gone. */
  readonly steps: readonly { readonly halve: Halve; readonly stray: number }[];
}

export function growthOf(words: Uint32Array, id: number): Growth {
  const at = id * HEAD * 64;
  const steps: { halve: Halve; stray: number }[] = [];
  for (let i = 0; i < STEPS; i++) {
    const halve = get(words, at + 192 + i * 8, 2) as Halve;
    steps.push({ halve, stray: strayOf(get(words, at + 194 + i * 8, 6)) });
    if (halve === HALVE.gone) break;
  }
  return {
    from: get(words, at + 248, 6),
    to: get(words, at + 120, 6),
    isFree: get(words, at + 254, 1) === 1,
    steps,
  };
}

interface Joint {
  readonly radius: number;
  readonly way: Vec3;
  /** From the first ring's middle to the place it grows from. */
  readonly off: Vec3;
}

export interface Head {
  readonly origin: Vec3;
  readonly size: Vec3;
  readonly form: Form;
  readonly axis: Vec3;
  readonly first: number;
  readonly count: number;
  readonly sides: number;
  readonly least: number;
  readonly radius: number;
  readonly reach: number;
  readonly joint?: Joint;
}

function jointOf(words: Uint32Array, at: number): Joint {
  const radius = jointRadius(get(words, at + 36, 10));
  const reach = JOINT_REACH[get(words, at + 46, 2)] as number;
  const off = (s: number): number =>
    ((get(words, at + s, 12) / 4095) * 2 - 1) * (radius * reach);
  return {
    radius,
    way: unfolded(get(words, at + 48, 8), get(words, at + 56, 8)),
    off: [off(0), off(12), off(24)],
  };
}

/** What a corner needs to know of its piece. */
export function headOf(words: Uint32Array, id: number): Head {
  const at = id * HEAD * 64;
  const first = get(words, at + 64, 20);
  const origin = (s: number): number =>
    (get(words, at + s, 20) - 524_288) / 1024;
  const span = (s: number): number => spanOf(get(words, at + 128 + s, 8));
  return {
    origin: [origin(0), origin(20), origin(40)],
    size: [span(0), span(8), span(16)],
    form: get(words, at + 60, 2) as Form,
    axis: AXES[get(words, at + 62, 2)] as Vec3,
    first,
    count: get(words, at + 84, 6) + 1,
    sides: get(words, at + 96, 7) + 1,
    least: get(words, at + 109, 5) / 31,
    radius: fromHalf(get(words, at + 160, 16)),
    reach: fromHalf(get(words, at + 176, 16)),
    ...(get(words, at + 93, 1) === 1
      ? { joint: jointOf(words, (first - 1) * 64) }
      : {}),
  };
}

export interface Ring {
  readonly middle: Vec3;
  readonly radius: number;
  readonly turn: number;
}

export function ringOf(words: Uint32Array, h: Head, i: number): Ring {
  const at = (h.first + i) * 64;
  const middle = (a: 0 | 1 | 2): number =>
    h.origin[a] + (get(words, at + a * 14, 14) / 16_383) * h.size[a];
  return {
    middle: [middle(0), middle(1), middle(2)],
    radius: (get(words, at + 42, 10) / 1023) * h.radius,
    turn: (get(words, at + 52, 8) / 256) * TAU,
  };
}

/** Two ways square to that in which a ring faces. They are measured from a fixed axis, so any ring is found without those before it. */
export function frameOf(way: Vec3, axis: Vec3): readonly [Vec3, Vec3] {
  const a = unitOf(cross(way, axis));
  return [a, cross(way, a)];
}

interface Corner {
  readonly p: Vec3;
  readonly out: Vec3;
  readonly way: Vec3;
}

/** How many bits a corner of each form has for how far out, along and aside it lies, and for its tone. */
const FIELDS = [[], [8], [10, 10, 6, 6], [16, 16, 16, 16]] as const;
export const fieldsOf = (form: Form): readonly number[] => FIELDS[form];

function cornerOf(words: Uint32Array, h: Head, i: number, k: number): Corner {
  const ring = ringOf(words, h, i);
  const middle = (j: number): Vec3 =>
    ringOf(words, h, clamp(j, 0, h.count - 1)).middle;
  const way = unitOf(sub(middle(i + 1), middle(i - 1)));
  const [a, b] = frameOf(way, h.axis);
  const turn = ring.turn + (k / h.sides) * TAU;
  const out = along(along([0, 0, 0], a, Math.cos(turn)), b, Math.sin(turn));
  const { form } = h;
  if (form === FORM.round) {
    return {
      p: along(ring.middle, out, ring.radius),
      out,
      way,
    };
  }
  const at = (h.first + h.count) * 64 + (i * h.sides + k) * CORNER_BITS[form];
  const outward = (share: number): number =>
    ring.radius * lerp(h.least, 1, share);
  if (form === FORM.lean) {
    const p = along(ring.middle, out, outward(get(words, at, 8) / 255));
    return { p, out, way };
  }
  let from = at;
  const [r, z, y] = fieldsOf(form).map((bits) => {
    const share = get(words, from, bits) / (2 ** bits - 1);
    from += bits;
    return share;
  }) as [number, number, number];
  const outer = along(ring.middle, out, outward(r));
  const moved = along(outer, way, (z * 2 - 1) * h.reach);
  const aside = (y * 2 - 1) * ASIDE[form] * h.radius;
  return {
    p: along(moved, cross(way, out), aside),
    out,
    way,
  };
}

/** The light of a corner of a round ring: what the triangles that meet there would give, each counted by its area. A square is cut from one corner to the other, so at the end of a limb two triangles lie on one side of a corner and one on the other, and it leans. */
function roundLight(
  { out, way }: Corner,
  [low, ring, high]: readonly [Ring, Ring, Ring],
  sides: number,
): Vec3 {
  const la = far(high.middle, ring.middle);
  const lb = far(ring.middle, low.middle);
  const wa = 2 * ring.radius + high.radius;
  const wb = 2 * ring.radius + low.radius;
  const light = along(
    along([0, 0, 0], out, wa * la + wb * lb),
    way,
    wa * (ring.radius - high.radius) + wb * (low.radius - ring.radius),
  );
  const side = cross(way, out);
  const lean = (a: 0 | 1 | 2): number =>
    light[a] +
    side[a] * Math.tan(Math.PI / sides) * (low.radius * lb - high.radius * la);
  return unitOf([lean(0), lean(1), lean(2)]);
}

/** The word where the light of a sweep's corners begins, after the corners themselves. */
export const lightAt = (corners: number, count: number, form: Form): number =>
  corners + Math.ceil((count * CORNER_BITS[form]) / 64);

/** A corner as the graphics chip finds it. */
export function readCorner(
  words: Uint32Array,
  h: Head,
  i: number,
  k: number,
): { readonly p: Vec3; readonly n: Vec3 } {
  const corner = cornerOf(words, h, i, k);
  const { p } = corner;
  const ring = (j: number): Ring => ringOf(words, h, clamp(j, 0, h.count - 1));
  const at =
    lightAt(h.first + h.count, h.count * h.sides, h.form) * 64 +
    (i * h.sides + k) * 16;
  let n =
    h.form === FORM.round
      ? roundLight(corner, [ring(i - 1), ring(i), ring(i + 1)], h.sides)
      : unfolded(get(words, at, 8), get(words, at + 8, 8));
  if (h.joint !== undefined) {
    // The light turns smoothly from a limb to the wood it grows from, so no seam shows.
    const { way, radius, off } = h.joint;
    const q = sub(sub(p, ring(0).middle), off);
    const aside = along(q, way, -dot(q, way));
    const share = smooth(2.6, 0.9, size(aside) / radius) * 0.85;
    const u = unitOf(aside);
    const bent = (a: 0 | 1 | 2): number => lerp(n[a], u[a], share);
    if (share > 0) n = unitOf([bent(0), bent(1), bent(2)]);
  }
  return { p, n };
}
