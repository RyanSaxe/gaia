// Brush marks in 24 bytes each. They lie one after another as twelve numbers of 16
// bits, so that the page can lay them into a picture and read any of them by its
// number.
//
//   0-2  place, in the box of all of them
//   3    seed 14, or where some sit on twigs: seed 8, twig 8
//   4    half its width 14, stands upright 1, brush shape's sixth bit 1
//   5    half its height 14, brush shape's fourth and fifth bit 2
//   6,7  the way it faces 2 x 11, with the rest of its shape and its ramp
//   8,9  the way the brush moved 2 x 11, with its tone 10
//   10   openness 8, how far it turns to the eye 8
//   11   lift 8, sway 8

import { PER_MARK } from "@gaia/forms";
import { type Vec3, drawsFrom } from "@gaia/numbers";
import { Box } from "./box.ts";
import { folded, stepsOf } from "./codes.ts";

/** Marks as painted, `PER_MARK` numbers each. */
export interface Strokes {
  readonly count: number;
  readonly numbers: Float32Array;
}

export interface PackedMarks {
  readonly count: number;
  /** Whole rows of 256 marks. */
  readonly words: Uint16Array;
  readonly low: Vec3;
  readonly size: Vec3;
  /** What the largest step of each stands for, in meters. */
  readonly most: {
    readonly radius: number;
    readonly lift: number;
    readonly flex: number;
    readonly stem: number;
  };
  readonly tone: { readonly low: number; readonly span: number };
  /** Of marks sorted by how far off they can be seen: that distance, at 64 places among them. */
  readonly reach?: Float32Array;
}

const WORDS = 12;
const ROW = 256;
const FINE = 16_383;
const BINS = 64;
/** What a direction without one is packed as. */
const NO_WAY = [1024, 1024] as const;

/** Blades of the ground fade between these many pixels, so that no ring shows where they end. */
export const COVER = { least: 1.5, grow: 1.5, leave: 0.5 } as const;

/** How the marks of a bag are put in order. */
export type Order =
  | { readonly by: "reach"; readonly isCover?: boolean }
  /** Soft washes lie on each other, so chance decides which one is on top. */
  | { readonly by: "chance"; readonly seed: number };

/** What all marks of a bag are measured by. */
interface Ranges {
  readonly low: Vec3;
  readonly size: Vec3;
  readonly most: PackedMarks["most"];
  readonly tone: PackedMarks["tone"];
}

const at = (numbers: Float32Array, i: number): number => numbers[i] as number;

function rangesOf({ count, numbers }: Strokes): Ranges {
  const box = new Box();
  let [radius, lift, flex, stem] = [0.02, 0.01, 0.01, 0];
  let [low, high] = [1e9, -1e9];
  for (let s = 0; s < count * PER_MARK; s += PER_MARK) {
    box.hold(at(numbers, s), at(numbers, s + 1), at(numbers, s + 2));
    const half = Math.max(
      Math.abs(at(numbers, s + 3)),
      Math.abs(at(numbers, s + 7)),
    );
    radius = Math.max(radius, half);
    flex = Math.max(flex, at(numbers, s + 11));
    lift = Math.max(lift, at(numbers, s + 17));
    stem = Math.max(stem, at(numbers, s + 19));
    low = Math.min(low, at(numbers, s + 14));
    high = Math.max(high, at(numbers, s + 14));
  }
  return {
    low: box.low,
    size: box.size(1e-4),
    most: { radius, lift, flex, stem },
    tone: { low, span: Math.max(1e-3, high - low) },
  };
}

/** The place and size of a mark in the steps it is packed in. The page thins by a rank it finds from these, so whoever asks for the rank must round first. */
function rounded(
  numbers: Float32Array,
  s: number,
  { low, size, most }: Ranges,
): {
  readonly place: Vec3;
  readonly seed: number;
  readonly wide: number;
  readonly high: number;
} {
  const along = (a: 0 | 1 | 2): number =>
    stepsOf((at(numbers, s + a) - low[a]) / size[a], 65_535);
  return {
    place: [along(0), along(1), along(2)],
    seed: stepsOf(at(numbers, s + 18), FINE),
    wide: stepsOf(Math.abs(at(numbers, s + 3)) / most.radius, FINE),
    high: stepsOf(Math.abs(at(numbers, s + 7)) / most.radius, FINE),
  };
}

/** A rank between 0 and 1 that mixes a mark's seed with its place. The page's shader does the same sum. */
function rankOf(seed: number, [x, y, z]: Vec3): number {
  const mixed = seed ^ (x & FINE) ^ ((y * 7) & FINE) ^ ((z * 13) & FINE);
  let h = mixed & FINE;
  h = Math.imul((h ^ (h >>> 7)) & FINE, 9283) & FINE;
  h = Math.imul((h ^ (h >>> 7)) & FINE, 5471) & FINE;
  return (h + 0.5) / 16_384;
}

/** How far off a blade of the ground is still drawn. */
function coverReach(radius: number, share: number): number {
  const { least, grow, leave } = COVER;
  const farthest = (radius * least) / (leave * 0.7);
  return share * grow ** 2 <= 1
    ? farthest
    : Math.min(radius / Math.sqrt(share), farthest);
}

/** Sorts marks so that whatever shows at some distance is a run from the start. */
function byReach(
  { count, numbers }: Strokes,
  ranges: Ranges,
  isCover: boolean,
): { readonly order: Int32Array; readonly reach: Float32Array } {
  const reaches = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const { place, seed, wide, high } = rounded(numbers, i * PER_MARK, ranges);
    const radius = Math.max(wide, high) * (ranges.most.radius / FINE);
    const share = Math.max(rankOf(seed, place) - 0.004, 1e-6) / 1.3;
    reaches[i] = isCover
      ? coverReach(radius, share)
      : radius / Math.sqrt(share);
  }
  const order = Int32Array.from(reaches, (_, i) => i).toSorted(
    (a, b) => at(reaches, b) - at(reaches, a),
  );
  const reach = Float32Array.from({ length: BINS }, (_, k) => {
    const f = k / BINS;
    const i = Math.min(count - 1, Math.floor(count * f * f));
    return at(reaches, order[i] as number);
  });
  return { order, reach };
}

function byChance(count: number, seed: number): Int32Array {
  const order = Int32Array.from({ length: count }, (_, i) => i);
  const draw = drawsFrom(seed);
  for (let i = count - 1; i > 0; i--) {
    const j = Math.trunc(draw() * (i + 1));
    [order[i], order[j]] = [order[j] as number, order[i] as number];
  }
  return order;
}

/** A direction as a place on an unfolded octahedron, 11 bits each way. */
function wayCode(x: number, y: number, z: number): readonly [number, number] {
  const l = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
  const [a, b] = folded(x / l, y / l, z);
  return [stepsOf(a * 0.5 + 0.5, 2047), stepsOf(b * 0.5 + 0.5, 2047)];
}

/** Writes the mark that begins at `s` into the twelve words from `o` on. */
function write(
  words: Uint16Array,
  o: number,
  numbers: Float32Array,
  s: number,
  ranges: Ranges,
): void {
  const { most, tone } = ranges;
  const of = (k: number): number => at(numbers, s + k);
  const { place, seed, wide, high } = rounded(numbers, s, ranges);
  // A mirrored mark has a width below zero. A size is kept without its sign, so the brush is turned round.
  const turned = of(3) < 0 ? -1 : 1;
  const [dx, dy, dz] = [of(8) * turned, of(9) * turned, of(10) * turned];
  const isUpright = dx * dx + dy * dy + dz * dz < 0.01;
  const [wayX, wayY] = isUpright ? NO_WAY : wayCode(dx, dy, dz);
  const [outX, outY] = wayCode(of(4), of(5), of(6));
  const shape = Math.round(of(12)) & 63;
  const row = Math.round(of(13)) & 127;
  const value = stepsOf((of(14) - tone.low) / tone.span, 1023);
  const open = of(15) < 0 ? 0 : 1 + stepsOf(of(15), 254);
  words.set(place, o);
  words[o + 3] =
    most.stem > 0
      ? stepsOf(of(18), 255) | (stepsOf(of(19) / most.stem, 255) << 8)
      : seed;
  words[o + 4] = wide | (Number(isUpright) << 14) | ((shape >> 5) << 15);
  words[o + 5] = high | (((shape >> 3) & 3) << 14);
  words[o + 6] = outX | ((shape & 7) << 11) | ((row >> 5) << 14);
  words[o + 7] = outY | ((row & 31) << 11);
  words[o + 8] = wayX | ((value & 31) << 11);
  words[o + 9] = wayY | ((value >> 5) << 11);
  words[o + 10] = open | (stepsOf(of(16), 255) << 8);
  words[o + 11] =
    stepsOf(of(17) / most.lift, 255) | (stepsOf(of(11) / most.flex, 255) << 8);
}

/** Where the marks of a bag lie, in meters. */
export function* placesOf({
  count,
  words,
  low,
  size,
}: PackedMarks): Generator<Vec3> {
  for (let o = 0; o < count * WORDS; o += WORDS) {
    const along = (a: 0 | 1 | 2): number =>
      low[a] + ((words[o + a] as number) / 65_535) * size[a];
    yield [along(0), along(1), along(2)];
  }
}

export function packMarks(strokes: Strokes, how: Order): PackedMarks {
  const { count, numbers } = strokes;
  const ranges = rangesOf(strokes);
  const sorted =
    how.by === "reach"
      ? byReach(strokes, ranges, how.isCover ?? false)
      : { order: byChance(count, how.seed) };
  const rows = Math.max(1, Math.ceil(count / ROW));
  const words = new Uint16Array(rows * ROW * WORDS);
  for (const [i, from] of sorted.order.entries()) {
    write(words, i * WORDS, numbers, from * PER_MARK, ranges);
  }
  return {
    count,
    words,
    ...ranges,
    ...("reach" in sorted ? { reach: sorted.reach } : {}),
  };
}

/** How large the usual mark is, in meters. */
export function usualRadius({ count, numbers }: Strokes): number {
  const step = Math.max(1, Math.trunc(count / 1024));
  const radii: number[] = [];
  for (let i = 0; i < count; i += step) {
    const s = i * PER_MARK;
    radii.push(Math.max(at(numbers, s + 3), at(numbers, s + 7)));
  }
  radii.sort((a, b) => a - b);
  return radii[Math.trunc(radii.length * 0.55)] || 0.06;
}
