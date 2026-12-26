// Dry stone walls. Courses lie level and step with the slope, as a waller lays
// them, and both ends of a wall are closed and stand deep in the ground.

import {
  type Vec3,
  cross,
  drawsFrom,
  fbm,
  lerp,
  noise,
  oneOf,
  smooth,
  sub,
} from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import { Cubes } from "../cubes.ts";
import { R, SUNUP } from "../paint/light.ts";
import { MARK, type Mark, Marks, PER_MARK } from "../paint/marks.ts";
import { FINE, held, ivy } from "../paint/masses.ts";
import { normalized } from "../paint/turns.ts";
import { blossom } from "../shrub/blossom.ts";
import { Surface } from "../surface.ts";
import { ROUND } from "../shrub/strokes.ts";
import { flipped } from "./surfaces.ts";
import { COURSE, type CourseStone, course } from "./parts.ts";
import { cope, faceOf, stone } from "./stone.ts";
import { wilds } from "./wilds.ts";
import {
  type Spot,
  type Yard,
  spaced,
  stand,
  tangent,
  turf,
  wildAt,
} from "./yard.ts";

export interface Wall {
  readonly points: readonly Spot[];
  /** Whether it stands between the house and the way, where it is lower. */
  readonly front: boolean;
  readonly seed: number;
}

/** The share of a wall that has fallen, by its age. */
const LOSS = [0, 0.05, 0.18, 0.5, 0.8] as const;

/** A wall as it is planned. */
interface Laid {
  readonly yard: Yard;
  readonly spots: readonly Spot[];
  /** The ground at each spot, and the lowest of it, which its courses are counted from. */
  readonly ground: readonly number[];
  readonly base: number;
  /** How high each stretch between two spots is, over the same zero as the ground. */
  readonly top: readonly number[];
  readonly tall: number;
  readonly k: number;
}

const of = (list: readonly number[], i: number): number => list[i] as number;

/** Half its thickness at a height over the ground. */
const halfAt = ({ tall }: Laid, y: number): number =>
  lerp(0.24, 0.15, Math.max(0, y) / tall);

function planned(yard: Yard, { points, front, seed }: Wall): Laid {
  const { height, age } = yard;
  const spots = spaced(points, 0.34);
  const k = seed % 89;
  const tall = front ? 0.66 : 0.88;
  const loss = LOSS[age];
  const ground = spots.map(([x, z]) => height(x, z));
  const base = Math.min(...ground);
  const want = ground.map((y, i) => {
    const fallen = smooth(0.4, 0.68, fbm(i * 0.13 + k, 9, 2));
    const own = tall * (1 + 0.1 * (noise(i * 0.5 + k, 2) - 0.5));
    return y + Math.max(0.2, own * (1 - loss * fallen * 1.1));
  });
  // Its head runs level until the ground has moved more than a course, and then takes a step.
  const top: number[] = [];
  let now: number | undefined;
  for (let i = 0; i < spots.length - 1; i++) {
    const w = ((of(want, i) + of(want, i + 1)) / 2 - base) / COURSE;
    if (now === undefined || Math.abs(w - now) > 1.3) now = Math.round(w);
    const least = Math.max(of(ground, i), of(ground, i + 1)) + 0.12;
    top.push(Math.max(base + now * COURSE, least));
  }
  return { yard, spots, ground, base, top, tall, k };
}

/** The outline of a wall across it: how far out, in halves of its thickness, and how far up. */
const OUTLINE = [
  [-1, 0],
  [-1, 0.5],
  [-0.96, 0.86],
  [-0.6, 1],
  [0.6, 1],
  [0.96, 0.86],
  [1, 0.5],
  [1, 0],
] as const;
const LAST = OUTLINE.length - 1;

/** The outline as it stands at spot `q`, as high as stretch `i` is. */
function ringAt(laid: Laid, i: number, q: number): readonly Vec3[] {
  const { yard, spots, ground, top, k } = laid;
  const { height } = yard;
  const [x, z] = spots[q] as Spot;
  const [tx, tz] = tangent(spots, q);
  const y0 = of(ground, q);
  const foot =
    Math.min(
      height(x - tz * 0.3, z + tx * 0.3),
      height(x + tz * 0.3, z - tx * 0.3),
      y0,
    ) - 0.4;
  const high = of(top, i);
  return OUTLINE.map(([a, b], j) => {
    const y = lerp(Math.min(y0, high - 0.1), high, b);
    const uneven = 0.02 * (noise(q * 0.9 + k, j) - 0.5);
    const w = a * halfAt(laid, y - y0) + uneven;
    return [x - tz * w, b > 0 ? y : foot, z + tx * w];
  });
}

/** The way three places face, as long as twice the triangle between them is large. */
const facing = (a: Vec3, b: Vec3, c: Vec3): Vec3 => cross(sub(b, a), sub(c, a));

/** The heart of a wall: dark stone under its courses. */
function bodyOf(laid: Laid): {
  readonly mesh: Surface;
  readonly tone: Float32Array;
} {
  const { spots } = laid;
  const points: Vec3[] = [];
  const tone: number[] = [];
  let index: number[] = [];
  for (let i = 0; i < spots.length - 1; i++) {
    for (const q of [i, i + 1]) {
      const from = points.length;
      points.push(...ringAt(laid, i, q));
      tone.push(...OUTLINE.map(([, b]) => lerp(-0.3, -0.15, b)));
      if (from === 0) continue;
      for (let j = 0; j < LAST; j++) {
        const e = from - LAST - 1 + j;
        index.push(e, e + 1, e + LAST + 1);
        index.push(e + 1, e + LAST + 2, e + LAST + 1);
      }
    }
  }
  const at = (i: number): Vec3 => points[i] as Vec3;
  if (facing(at(3), at(4), at(LAST + 4))[1] < 0) index = flipped(index);
  // Each end is a full face, down into the earth.
  const ends = [
    [0, 0, -1],
    [points.length - LAST - 1, spots.length - 1, 1],
  ] as const;
  for (const [from, i, out] of ends) {
    const s = points.length;
    const [tx, tz] = tangent(spots, i);
    points.push(...points.slice(from, from + LAST + 1));
    tone.push(...OUTLINE.map(() => -0.2));
    const [x, , z] = facing(at(s), at(s + 3), at(s + LAST));
    const isGood = (x * tx + z * tz) * out > 0;
    for (let j = 1; j < LAST; j++) {
      const [a, b] = isGood ? [s + j, s + j + 1] : [s + j + 1, s + j];
      index.push(s, a, b);
    }
  }
  return { mesh: Surface.of(points, index), tone: Float32Array.from(tone) };
}

/** A stone of a course and the marks that draw it if it is laid alone. */
interface Drawn extends CourseStone {
  readonly marks: readonly Mark[];
}

/** Field stones of one course on one face, short and long as they came to hand. */
function courseOf(
  laid: Laid,
  walked: readonly number[],
  e: -1 | 1,
  c: number,
): readonly Drawn[] {
  const { yard, spots, ground, base, top, tall, k } = laid;
  const { draw } = yard;
  const end = of(walked, spots.length - 1);
  const stones: Drawn[] = [];
  let i = 0;
  for (let s = wobble(draw, 0.05) + 0.02; s < end - 0.06;) {
    const long =
      draw() < 0.3 ? lerp(0.05, 0.09, draw()) : lerp(0.1, 0.2, draw());
    const l = Math.min(long, (end - s) / 2);
    const middle = s + l;
    s += 2 * l + 0.012;
    while (i < spots.length - 2 && of(walked, i + 1) < middle) i++;
    const from = of(walked, i);
    const f = (middle - from) / (of(walked, i + 1) - from);
    const [tx, tz] = tangent(spots, i);
    const [a, b] = [spots[i] as Spot, spots[i + 1] as Spot];
    const x = lerp(a[0], b[0], f);
    const z = lerp(a[1], b[1], f);
    const floor = lerp(of(ground, i), of(ground, i + 1), f);
    const y = base + (c + 0.5) * COURSE + wobble(draw, 0.025);
    const over = y - floor;
    if (over < -0.02 || y + 0.03 > of(top, i)) continue;
    const w = halfAt(laid, over);
    const at = (along: number, up: number): Vec3 => [
      x + tx * along - tz * e * w,
      y + up,
      z + tz * along + tx * e * w,
    ];
    const n = normalized([-tz * e, 0.12, tx * e]);
    const dir: Vec3 = [tx, wobble(draw, 0.06), tz];
    // Color drifts over a stride or two, and what draws a stone is the shade in its joints.
    const drift = fbm(x * 0.7 + c * 0.2, z * 0.7 + k, 2) - 0.5;
    const tone =
      -0.13 + 0.22 * drift + wobble(draw, 0.07) + 0.05 * (over / tall);
    const marks = faceOf(draw, { at, n, dir, l, tone });
    stones.push({ p: at(0, 0), n, dir, l, tone, marks });
  }
  return stones;
}

/** The courses on both faces, which never quite line up. */
function coursesOf(laid: Laid, seed: number): void {
  const { yard, spots, base, top } = laid;
  const { canvas, paint } = yard.firm;
  const walked = [0];
  for (let i = 1; i < spots.length; i++) {
    const [a, b] = [spots[i - 1] as Spot, spots[i] as Spot];
    walked.push(of(walked, i - 1) + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const most = Math.ceil((Math.max(...top) - base) / COURSE);
  const own = drawsFrom(seed + 3);
  for (const e of [-1, 1] as const) {
    for (let c = -1; c < most; c++) {
      const stones = courseOf(laid, walked, e, c);
      for (const { marks } of course(canvas, own, stones)) {
        for (const mark of marks) paint.bags.solids.add(mark);
      }
    }
  }
}

/** The stones of one end of a wall, at spot `q`. */
function endOf(
  { yard, spots, ground, base }: Laid,
  q: number,
  out: -1 | 1,
  [tx, tz]: Spot,
  high: number,
): void {
  const { firm, draw } = yard;
  const [x, z] = spots[q] as Spot;
  const first = Math.floor((of(ground, q) - 0.06 - base) / COURSE);
  for (let c = first; base + (c + 0.7) * COURSE < high; c++) {
    const y = base + (c + 0.5) * COURSE;
    const s = c % 2 === 0 ? -0.05 : 0.05;
    const marks = faceOf(draw, {
      at: (along, up) => [
        x - tz * (s + along * 0.5),
        y + up,
        z + tx * (s + along * 0.5),
      ],
      n: [tx * out, 0.05, tz * out],
      dir: [-tz, 0, tx],
      l: 0.12,
      tone: -0.16 + wobble(draw, 0.05),
    });
    for (const mark of marks) firm.paint.bags.solids.add(mark);
  }
}

/** The capstone over stretch `i`, level across the top, or a stone that fell from there. */
function capOf(laid: Laid, i: number, loss: number): void {
  const { yard, spots, ground, top, tall } = laid;
  const { firm, parts, draw, height } = yard;
  const [a, b] = [spots[i] as Spot, spots[i + 1] as Spot];
  const [tx, tz] = tangent(spots, i);
  const [x, z] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const over = of(top, i) - (of(ground, i) + of(ground, i + 1)) / 2;
  const isShort = over < tall * 0.62;
  if (!isShort || draw() < 0.4) {
    const turn = Math.atan2(-tz, tx) + wobble(draw, 0.12);
    const at: Vec3 = [x, of(top, i) + 0.035, z];
    stand(firm.paint, parts, at, turn, ({ paint }) =>
      cope(paint, draw, [
        lerp(0.15, 0.2, draw()),
        lerp(0.045, 0.08, draw()),
        0.18 + wobble(draw, 0.04),
      ]),
    );
    return;
  }
  if (loss <= 0.3 || draw() >= 0.5) return;
  const e = (draw() < 0.5 ? -1 : 1) * lerp(0.35, 0.7, draw());
  const [px, pz] = [x - tz * e, z + tx * e];
  const at: Vec3 = [px, height(px, pz), pz];
  stand(firm.paint, parts, at, draw() * ROUND, ({ paint }) =>
    paint.wood.add(
      stone(draw, [0.17, 0.09, 0.12]),
      R.stone,
      -0.14 + wobble(draw, 0.08),
    ),
  );
}

/** Leaves of moss by the distance of the eye: how many to the square meter, how large, and within what reach of each other they hold. */
const MOSS = [
  { per: 260, size: 0.05, reach: 0.11 },
  { per: 100, size: 0.075, reach: 0.18 },
  { per: 14, size: 0.15, reach: undefined },
] as const;

const placeOf = ({ numbers }: Marks, i: number): Vec3 => [
  numbers[i * PER_MARK] as number,
  numbers[i * PER_MARK + 1] as number,
  numbers[i * PER_MARK + 2] as number,
];

/** Takes out the marks that have fewer than four others within reach, unless they lie beside a thick place. */
function gather(marks: Marks, reach: number): void {
  const places = Array.from({ length: marks.count }, (_, i) =>
    placeOf(marks, i),
  );
  const filed = new Cubes<Vec3>(reach);
  for (const p of places) filed.add(p, p);
  const isNear = (p: Vec3, [x, y, z]: Vec3): boolean =>
    (x - p[0]) ** 2 + (y - p[1]) ** 2 + (z - p[2]) ** 2 < reach * reach;
  const tufts = places.map((p) => {
    // It finds itself as well.
    const others = filed
      .about(p)
      .reduce((sum, all) => sum + all.filter((q) => isNear(p, q)).length, -1);
    return { p, full: others >= 4 ? 1 : 0 };
  });
  const keep = held(tufts, reach);
  marks.thin((i) => keep[i] === true);
}

/** Moss on a wall, in thick cushions with bare stone between them. */
function mossed({ yard, k }: Laid, body: Surface, seed: number): void {
  const { firm, age, detail } = yard;
  const { per, size, reach } = MOSS[detail];
  const wild = wildAt(age);
  const moss = new Marks();
  ivy(moss, body, {
    per,
    seed,
    size,
    thick: 0.02,
    row: R.moss,
    tone: -0.12,
    contrast: 0.5,
    fray: 0.06,
    cover: ([x, y, z]) =>
      0.13 + 0.26 * wild + 0.95 * (fbm(x * 0.7 + k, z * 0.7 + y, 2) - 0.42),
  });
  if (reach !== undefined) gather(moss, reach);
  const { numbers } = moss;
  for (let i = MARK_AT; i < numbers.length; i += PER_MARK) {
    if (numbers[i] === MARK.dab) numbers[i] = MARK.ragged;
  }
  for (const v of numbers) firm.paint.bags.leaves.numbers.push(v);
}
/** Where among its numbers a mark keeps its brush shape. */
const MARK_AT = 12;

/** Small flowers root in the joints of a warm wall. */
function rooted({ yard, spots, top, k }: Laid): void {
  const { draw } = yard;
  const row = (k * 3) % 2 < 1 ? R.violet : R.rose;
  for (let i = 2; i < spots.length - 2; i++) {
    if (fbm(i * 0.17 + k, 31, 2) <= 0.55 || draw() >= 0.6) continue;
    const [tx, tz] = tangent(spots, i);
    const e = draw() < 0.6 ? 1 : -1;
    const [x, z] = spots[i] as Spot;
    // The two sides are drawn apart, so that no flower stands in a row.
    const place = (): Vec3 => {
      const px = x - tz * e * (0.12 + 0.12 * draw()) + wobble(draw, 0.4) * tx;
      const y = of(top, i) + 0.06 - 0.4 * draw() * draw();
      const pz = z + tx * e * (0.12 + 0.12 * draw()) + wobble(draw, 0.4) * tz;
      return [px, y, pz];
    };
    tufted(yard, draw, place, normalized([-tz * e, 0.6, tx * e]), row);
  }
}

/** One tuft of flowers, with a leaf to every two of them. */
function tufted(
  { firm }: Yard,
  draw: Draw,
  place: () => Vec3,
  n: Vec3,
  row: number,
): void {
  const { leaves } = firm.paint.bags;
  for (let j = 0; j < 14; j++) {
    const p = place();
    if (j % 3 > 0) {
      blossom(firm, draw, { p, n, size: 0.022, row, tone: -0.04 });
      continue;
    }
    leaves.add({
      p,
      n: SUNUP,
      dir: [wobble(draw, 1), -0.6, wobble(draw, 1)],
      w: 0.07,
      h: 0.05,
      mark: oneOf(FINE, draw),
      row: R.leaf,
      tone: -0.1,
      face: 0.4,
      seed: draw(),
    });
  }
}

/** The end of a wall if stretch `i` has one, its capstone, and the turf on both sides. */
function stretched(laid: Laid, i: number): void {
  const { yard, spots, top } = laid;
  const { age, detail } = yard;
  const last = spots.length - 1;
  const way = tangent(spots, i);
  if (i === 0) endOf(laid, 0, -1, way, of(top, i));
  if (i === last - 1) endOf(laid, last, 1, way, of(top, i));
  if (detail > 1) return;
  capOf(laid, i, LOSS[age]);
  const [x, z] = spots[i] as Spot;
  for (const e of [-1, 1]) {
    turf(yard, {
      x: x - way[1] * e * 0.3,
      z: z + way[0] * e * 0.3,
      n: 2,
      wide: 0.13,
      tall: 0.19,
      wild: wildAt(age),
    });
  }
}

export function wall(yard: Yard, asked: Wall): void {
  const { firm, draw, age, detail } = yard;
  const { seed } = asked;
  const laid = planned(yard, asked);
  const { spots } = laid;
  const wild = wildAt(age);
  const body = bodyOf(laid);
  firm.paint.washes.push({
    ...body,
    row: R.stone,
    patch: 0.5,
    rough: 0.16,
  });
  coursesOf(laid, seed);
  for (let i = 0; i < spots.length - 1; i++) stretched(laid, i);
  mossed(laid, body.mesh, seed);
  if (age < 4 && detail < 2) rooted(laid);
  if (wild <= 0.6) return;
  for (const [x, z] of spots) {
    if (draw() >= 0.14) continue;
    wilds(yard, x + wobble(draw, 0.9), z + wobble(draw, 0.9), 1);
  }
}
