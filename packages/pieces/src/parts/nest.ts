// The marks of a shared part, and fewer ones that stand for them from afar. Four
// marks that lie together have one parent, four parents have one again, until one
// mark stands for the whole part. A parent covers the outline of its leaves as
// densely as they do, and lies along them where they make a long shape.

import { PER_MARK, TINT, rankOf } from "@gaia/forms";
import { type Vec3, clamp, length } from "@gaia/numbers";
import { Box } from "../box.ts";
import { LARGEST } from "../codes.ts";
import { listIn } from "../lists.ts";

/** Marks as painted. A parent has the half-size that covers its outline for its width, and the one that paints as much as its leaves for its height. */
type Numbers = Float32Array<ArrayBuffer>;

/** One mark of a part as it is packed. */
export interface Nested {
  readonly numbers: Numbers;
  /** The painted mark it is, or takes its brush from. */
  readonly from: number;
  /** Of a painted mark, which parent it has. Of a parent, how much longer than wide it is, in quarters of a doubling. */
  readonly code: number;
}

export interface Nest {
  /** How many levels of parents lie over the painted marks. */
  readonly levels: number;
  /** The marks that stand for others, the coarsest level first. Nothing stands where a parent has no leaves. */
  readonly parents: readonly (Nested | undefined)[];
  /** The painted marks, by their rank. */
  readonly leaves: readonly Nested[];
  /** Some parts have a parent larger than a size can say. All sizes and lifts of such a part are divided by this, but for the widths of its parents. */
  readonly shrink: number;
}

/** The share of its square that each brush shape paints, by its number, counted on the sheet. The page's shader has the same. Merged marks go by the rougher numbers in merge.ts. */
export const FILL = [
  0.4, 0.39, 0.18, 0.23, 0.09, 0.24, 0.34, 0.38, 0.25, 0.17, 0.35, 0.15, 0.42,
  0.21, 0.2, 0.28,
] as const;
/** What a parent takes from all its leaves by how much they paint: its place, the way it faces and its openness. */
const BLENDED = [0, 1, 2, 4, 5, 6, 15] as const;
/** A mark seen from every side. */
const ROUND = 1;

export const at = (d: Numbers, mark: number, k: number): number =>
  d[mark * PER_MARK + k] as number;
export const fillOf = (d: Numbers, mark: number): number =>
  FILL[at(d, mark, 12) & 15] as number;
/** The surface that a mark paints. */
export const areaOf = (d: Numbers, mark: number): number =>
  4 * at(d, mark, 3) * at(d, mark, 7) * fillOf(d, mark);

/** A mirrored mark has a width below zero. Sizes are packed without a sign, so its brush is turned round instead. */
function withoutMirrors(painted: ArrayLike<number>): Numbers {
  const d = Float32Array.from(painted);
  for (let o = 0; o < d.length; o += PER_MARK) {
    if ((d[o + 3] as number) >= 0) continue;
    for (const k of [3, 8, 9, 10]) d[o + k] = -(d[o + k] as number);
  }
  return d;
}

/** Halves marks along the longest side of their box, again and again, until each has one of so many places. */
function placed(
  d: Numbers,
  marks: readonly number[],
  places: number,
): readonly (number | undefined)[] {
  if (places === 1) return [marks[0]];
  const box = new Box();
  for (const i of marks) box.hold(at(d, i, 0), at(d, i, 1), at(d, i, 2));
  const size = box.size(0);
  const axis = size.indexOf(Math.max(...size));
  const sorted = marks.toSorted((a, b) => at(d, a, axis) - at(d, b, axis));
  const half = Math.ceil(sorted.length / 2);
  return [
    ...placed(d, sorted.slice(0, half), places / 2),
    ...placed(d, sorted.slice(half), places / 2),
  ];
}

/** How paint is strewn about its middle: along each axis, and between each two of them. */
type Strewn = readonly [
  xx: number,
  yy: number,
  zz: number,
  xy: number,
  xz: number,
  yz: number,
];

/** The way in which paint is strewn farthest, and how far it is strewn along that and across it. */
function longestOf([xx, yy, zz, xy, xz, yz]: Strewn): {
  readonly way: Vec3;
  readonly along: number;
  readonly across: number;
} {
  let way: Vec3 = [xx + 1e-9, yy + 2e-9, zz + 3e-9];
  let along = 0;
  for (let i = 0; i < 24; i++) {
    const [x, y, z] = way;
    const [nx, ny, nz] = [
      xx * x + xy * y + xz * z,
      xy * x + yy * y + yz * z,
      xz * x + yz * y + zz * z,
    ];
    along = Math.hypot(nx, ny, nz) || 1e-12;
    way = [nx / along, ny / along, nz / along];
  }
  const rest = Math.max(along * 1e-4, (xx + yy + zz - along) / 2);
  return { way, along: Math.sqrt(along), across: Math.sqrt(rest) };
}

/** How the paint of some leaves is strewn about a place, with what each reaches itself. */
function strewnOf(
  d: Numbers,
  leaves: readonly number[],
  [mx, my, mz]: Vec3,
  paint: number,
): Strewn {
  const sums = [0, 0, 0, 0, 0, 0];
  for (const i of leaves) {
    const share = areaOf(d, i) / paint;
    const [x, y, z] = [at(d, i, 0) - mx, at(d, i, 1) - my, at(d, i, 2) - mz];
    const [u, v, w] = [at(d, i, 8), at(d, i, 9), at(d, i, 10)];
    const wide = at(d, i, 7) ** 2 / 4;
    const long = at(d, i, 3) ** 2 / 4 - wide;
    const l = u * u + v * v + w * w || 1;
    const own = [
      x * x + wide + (long * u * u) / l,
      y * y + wide + (long * v * v) / l,
      z * z + wide + (long * w * w) / l,
      x * y + (long * u * v) / l,
      x * z + (long * u * w) / l,
      y * z + (long * v * w) / l,
    ];
    for (const [k, v2] of own.entries()) {
      sums[k] = (sums[k] as number) + v2 * share;
    }
  }
  return sums as unknown as Strewn;
}

/** Deals colors out to the parents of a level by area. What one parent paints too much of a color or too little is made up for by the next, so each level as a whole shows as much of every color as the leaves do. */
class Colors {
  readonly #owed = new Map<number, number>();

  /** The ramp for a parent of these leaves. */
  next(d: Numbers, leaves: readonly number[], paint: number): number {
    const owed = this.#owed;
    for (const i of leaves) {
      const row = at(d, i, 13);
      owed.set(row, (owed.get(row) ?? 0) + areaOf(d, i));
    }
    const due = (i: number): number => owed.get(at(d, i, 13)) as number;
    const row = at(
      d,
      leaves.reduce((a, b) => (due(b) > due(a) ? b : a)),
      13,
    );
    owed.set(row, (owed.get(row) as number) - paint);
    return row;
  }
}

/**
 * Half the side of a parent's mark. Strewn marks hide one another the more, the
 * denser they lie: with `spread` it would cover all of the outline its leaves lie
 * in, and with `paint` it would paint as much as they do if none hid another. The
 * page's shader has the same.
 */
export const parentHalf = (spread: number, paint: number): number =>
  spread * Math.sqrt(1 - Math.exp(-((paint / Math.max(1e-6, spread)) ** 2)));

/** Decides which marks of a tinted part take the second color of a placement. The page's shader has the same. */
export const colorRank = (i: number): number => (i * 0.7548776662 + 0.25) % 1;

/** The leaf that a parent takes its brush from: the one that paints most in its color, or, where a placement may give the marks a second color, the one whose turn it is. */
function modelFor(
  d: Numbers,
  colored: readonly number[],
  row: number,
  k: number,
): number {
  const off = (i: number): number =>
    row === TINT ? Math.abs(colorRank(i) - rankOf(k)) : -areaOf(d, i);
  return colored.reduce((a, b) => (off(b) < off(a) ? b : a));
}

/** 0 for a few strewn marks, whose outline says nothing, to 1 for marks that fill theirs well enough for one mark to take its shape. */
export const shapeliness = (filled: number): number =>
  clamp((filled - 0.1) / 0.3);

/** The mark that stands for some leaves, the `k`th of its level. */
function parentOf(
  d: Numbers,
  leaves: readonly number[],
  k: number,
  colors: Colors,
): Nested {
  const mean = new Float64Array(PER_MARK);
  let paint = 0;
  for (const i of leaves) {
    const area = areaOf(d, i);
    paint += area;
    for (const f of BLENDED) mean[f] = (mean[f] as number) + at(d, i, f) * area;
  }
  const sum = (f: number): number => mean[f] as number;
  const middle: Vec3 = [sum(0) / paint, sum(1) / paint, sum(2) / paint];
  const facing: Vec3 = [sum(4), sum(5), sum(6)];
  const row = colors.next(d, leaves, paint);
  const colored = leaves.filter((i) => at(d, i, 13) === row);
  let [tone, toned] = [0, 0];
  for (const i of colored) {
    tone += at(d, i, 14) * areaOf(d, i);
    toned += areaOf(d, i);
  }
  const from = modelFor(d, colored, row, k);
  const { way, along, across } = longestOf(strewnOf(d, leaves, middle, paint));
  const outline = 4 * Math.PI * along * across;
  const filled = 1 - Math.exp(-paint / outline);
  const long = (along / across) ** shapeliness(filled);
  const code = clamp(Math.round(4 * Math.log2(long)), 1, 15);
  const numbers = d.slice(from * PER_MARK, (from + 1) * PER_MARK);
  numbers.set(middle);
  numbers[3] = Math.sqrt(outline / (4 * fillOf(d, from)));
  numbers.set(
    facing.map((v) => v / (length(facing) || 1)),
    4,
  );
  numbers[7] = Math.sqrt(paint / (4 * fillOf(d, from)));
  numbers[14] = tone / toned;
  numbers[15] = sum(15) / paint;
  if (code > 2) {
    // It lies along its leaves and is seen from every side.
    numbers.set(way, 8);
    numbers[16] = ROUND;
  }
  return { numbers, from, code };
}

/** The most levels of marks over marks. */
export const DEEP = 3;
/** How often marks can be put together, four to one, until one is left. */
export const levelsOf = (marks: number): number =>
  marks <= 1
    ? 0
    : Math.min(DEEP, Math.ceil(Math.log(marks) / Math.log(4) - 1e-9));

/** Puts parents over the marks of a part. */
export function nestOf(painted: ArrayLike<number>): Nest {
  const d = withoutMirrors(painted);
  const count = d.length / PER_MARK;
  const levels = levelsOf(count);
  const all = Array.from({ length: count }, (_, i) => i);
  const order = placed(d, all, 4 ** levels);
  const parents = [...Array(levels).keys()].flatMap((level) => {
    const colors = new Colors();
    const under = new Map<number, number[]>();
    for (const [place, i] of order.entries()) {
      const k = Math.trunc(place / 4 ** (levels - level));
      if (i !== undefined) listIn(under, k).push(i);
    }
    return Array.from({ length: 4 ** level }, (_, k) => {
      const leaves = under.get(k);
      return leaves && parentOf(d, leaves, k, colors);
    });
  });
  const leaves = all
    .toSorted((a, b) => rankOf(a) - rankOf(b))
    .map((from): Nested => {
      const numbers = d.slice(from * PER_MARK, (from + 1) * PER_MARK);
      const parent = Math.trunc(order.indexOf(from) / 4);
      return { numbers, from, code: levels === 0 ? 0 : parent };
    });
  const largest = parents.reduce(
    (most, parent) => Math.max(most, parent?.numbers[7] ?? 0),
    0,
  );
  const shrink = 2 ** Math.max(0, Math.ceil(Math.log2(largest / LARGEST)));
  // The width of a parent goes by how large a part is placed, and all else here by how large its marks are.
  for (const { numbers } of leaves) {
    numbers[3] = (numbers[3] as number) / shrink;
  }
  for (const mark of [...parents, ...leaves]) {
    if (mark === undefined) continue;
    const { numbers } = mark;
    for (const k of [7, 17]) numbers[k] = (numbers[k] as number) / shrink;
  }
  return { levels, parents, leaves, shrink };
}
