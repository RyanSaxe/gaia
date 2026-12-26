// One mark for many. It covers what they cover together, so it is as wide and as
// high as they are strewn, and it has their mean light and the color of most.

import { type Bag, PER_MARK } from "@gaia/forms";
import type { Vec3 } from "@gaia/numbers";
import { areaOf, at, fillOf, shapeliness } from "../parts/nest.ts";

export type Marks = Float32Array<ArrayBuffer>;
/** Marks by their numbers. */
export type Few = Uint32Array<ArrayBuffer>;

/** What the marks belong to: the crown of a tree, a bed of flowers, or the rest: houses, gardens, shrubs, stones and the land. */
export type Sort = "crown" | "bed" | "rest";

/** How marks are joined. */
export interface Joining {
  /** How much wider than high the groups are. A crown is read by its tiers, a bed by its stems: joined sideways, slim flowers would become a ball. */
  readonly flat: number;
  /** Whether marks become one, which may ask whether they lie close. If they do not, the largest stands for all. */
  readonly joins: (isClose: boolean) => boolean;
  /** Whether what they paint stays as it is, for a thing that follows on its own parts, which keep their paint. */
  readonly isWhole: boolean;
  /** Half the size of a mark for afar, in meters. */
  readonly mark: number;
}

const TIERS = 2.5;
const STEMS = 0.3;

function flatnessOf(sort: Sort, bag: Bag): number {
  if (sort === "crown") return TIERS;
  return sort === "bed" || bag === "bloom" ? STEMS : 1;
}

/**
 * The marks of a crown join wherever they are, but the leaves at the ends of its
 * boughs take the sun one by one, and joined would be bright dashes. On walls and in
 * gardens one mark for strewn ones would be a spot where there is nothing, and one
 * for the stones of a wall a wall without stones.
 */
export const joiningOf = (sort: Sort, bag: Bag, mark: number): Joining => ({
  flat: flatnessOf(sort, bag),
  joins:
    sort === "crown"
      ? (): boolean => bag !== "leaves"
      : (isClose): boolean => isClose && bag !== "solids",
  isWhole: sort === "rest",
  mark,
});

/** A brush that paints only a quarter of its picture still fills the outline of an ivy, stretched so far. */
const WHOLE_REACH = 3.5;
/** How far past its marks one that stands for them may reach. */
const REACH = 1.35;
/** How much of the outline they lie in marks have to paint for one to stand for them, unless that is itself about as small as a mark for afar. Fewer are strewn, as the flowers of a creeper are, and one mark for all would be a spot where there is nothing. */
const CLOSE = 0.15;
/** Marks nearly as wide as high keep the way their brush moved. */
const ROUND = 1.25;

/** What a parent takes from its marks by how much they paint: place, facing, tone, openness, lift and sway. */
const BLENDED = [0, 1, 2, 4, 5, 6, 14, 15, 17, 11] as const;
const COLORS = 64;

/** Sums over some marks, kept from one call to the next because there are millions of them. */
const sums = new Float64Array(PER_MARK);
const byColor = new Float64Array(COLORS);
const sum = (k: number): number => sums[k] as number;

/** Adds up the marks, and gives their paint and the one whose color has just become the most when it was last overtaken. */
function added(
  d: Marks,
  few: Few,
): { readonly paint: number; readonly best: number } {
  sums.fill(0);
  byColor.fill(0);
  let [paint, best, most] = [0, 0, 0];
  for (const i of few) {
    const area = areaOf(d, i);
    paint += area;
    for (const k of BLENDED) sums[k] = (sums[k] as number) + at(d, i, k) * area;
    const color = at(d, i, 13);
    const own = (byColor[color] as number) + area;
    byColor[color] = own;
    if (own <= most) continue;
    most = own;
    best = i;
  }
  return { paint, best };
}

/** One of the marks, the likelier the more it paints, so an ivy of two colors keeps both. The place decides. */
function anyOf(d: Marks, few: Few, [x, y, z]: Vec3, paint: number): number {
  const place = x * 12.9898 + y * 78.233 + z * 37.719;
  let left = paint * (Math.abs(Math.sin(place) * 43758.5453) % 1);
  for (const i of few) {
    left -= areaOf(d, i);
    if (left <= 0) return i;
  }
  return few[few.length - 1] as number;
}

/** How far paint lies from a place, to a side, seen from any, and in height. */
function strewn(
  d: Marks,
  few: Few,
  [x, y, z]: Vec3,
  paint: number,
): readonly [across: number, up: number] {
  let [across, up] = [0, 0];
  for (const i of few) {
    const area = areaOf(d, i);
    const wide = at(d, i, 3) ** 2 / 4;
    const high = at(d, i, 7) ** 2 / 4;
    const [u, v, w] = [at(d, i, 8), at(d, i, 9), at(d, i, 10)];
    const steep = u ** 2 + v ** 2 + w ** 2 < 0.01 ? 0 : v ** 2;
    const level = ((at(d, i, 0) - x) ** 2 + (at(d, i, 2) - z) ** 2) / 2;
    across += area * (level + wide * (1 - steep) + high * steep);
    up += area * ((at(d, i, 1) - y) ** 2 + wide * steep + high * (1 - steep));
  }
  return [Math.sqrt(across / paint), Math.sqrt(up / paint)];
}

/** Half the sides of a mark that covers what so much paint covers, strewn like that. */
function sizeOf(
  [wide, high]: readonly [number, number],
  {
    paint,
    fill,
    isWhole,
  }: {
    readonly paint: number;
    readonly fill: number;
    readonly isWhole: boolean;
  },
): {
  readonly across: number;
  readonly up: number;
  readonly side: number;
  readonly filled: number;
} {
  const outline = 4 * Math.PI * wide * high;
  // Strewn marks hide one another the more, the denser they lie.
  const filled = 1 - Math.exp(-paint / outline);
  const covered = isWhole ? Math.min(paint, outline) : outline * filled;
  const flat = (wide / high) ** (shapeliness(filled) / 2);
  const middle = Math.sqrt(wide * high);
  const [across, up] = [middle * flat, middle / flat];
  const side = Math.min(
    isWhole ? WHOLE_REACH : 2 * REACH,
    Math.sqrt(covered / fill / (4 * across * up)),
  );
  return { across, up, side, filled };
}

/** Writes the mark that stands for `few` into `out`, and says whether they lie close. */
export function parentOf(
  d: Marks,
  few: Few,
  { mark, isWhole }: Pick<Joining, "mark" | "isWhole">,
  out: Marks,
  where = 0,
): boolean {
  const first = few[0] as number;
  if (few.length === 1) {
    out.set(d.subarray(first * PER_MARK, (first + 1) * PER_MARK), where);
    return true;
  }
  const { paint, best } = added(d, few);
  const middle: Vec3 = [sum(0) / paint, sum(1) / paint, sum(2) / paint];
  const model = isWhole ? anyOf(d, few, middle, paint) : best;
  const own = (k: number): number => at(d, model, k);
  const spread = strewn(d, few, middle, paint);
  const fill = fillOf(d, model);
  const size = sizeOf(spread, { paint, fill, isWhole });
  const { across, up, side, filled } = size;
  const long = Math.hypot(sum(4), sum(5), sum(6)) || 1;
  const isRound = Math.max(across / up, up / across) < ROUND;
  const even = Math.sqrt(across * up);
  out.set(
    [
      ...middle,
      side * (isRound ? even : across),
      sum(4) / long,
      sum(5) / long,
      sum(6) / long,
      side * (isRound ? even : up),
      ...(isRound ? [own(8), own(9), own(10)] : [0, 0, 0]),
      sum(11) / paint,
      own(12),
      own(13),
      sum(14) / paint,
      sum(15) / paint,
      own(16),
      sum(17) / paint,
      0,
      0,
    ],
    where,
  );
  return filled >= CLOSE || 2 * Math.max(...spread) <= 2 * mark;
}

/** Writes the largest of some marks where it stands, and the others go. If their paint is to stay it has that of them all, but no side more than twice as long. */
export function largestOf(
  d: Marks,
  few: Few,
  isWhole: boolean,
  out: Marks,
  where: number,
): void {
  const size = (i: number): number => at(d, i, 3) * at(d, i, 7);
  let best = few[0] as number;
  let paint = 0;
  for (const i of few) {
    paint += size(i) * fillOf(d, i);
    if (size(i) > size(best)) best = i;
  }
  out.set(d.subarray(best * PER_MARK, (best + 1) * PER_MARK), where);
  if (!isWhole) return;
  const side = Math.min(2, Math.sqrt(paint / (size(best) * fillOf(d, best))));
  for (const half of [3, 7]) {
    out[where + half] = (out[where + half] as number) * side;
  }
}
