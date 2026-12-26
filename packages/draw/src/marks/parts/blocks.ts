// What has to be known of a use of parts to choose how many marks it shows. Uses lie
// sorted by their place, so some in a row are neighbors: a block. All of a block show
// as many marks.

import { PART_STEPS, type Placements, type Run } from "@gaia/pieces";
import { HEAD_NUMBERS, LEVELS } from "../heads.ts";

/** Numbers told of a block: its ball 4, the size of its marks if all lay on the finest level, its largest mark (below zero where many are long), the largest that stands for a whole part, its thickest blade, its finest level, and its most marks. */
export const FACTS = 10;

/** The sizes that a byte tells (`partSize`). */
const SIZE = Float32Array.from(
  { length: 256 },
  (_, code) => 0.01 * 2 ** (code / PART_STEPS),
);
/** Words of a use, and of a mark in the library. */
const USE = 6;
const MARK = 4;
/** The share of its half size that the ball of a coarse mark has. */
const COARSE = 0.65;
/** A mark is long from about three times as high as wide on. Sizes are told in 24 steps to a doubling. */
const LONG = 40;

/** What the library says of its parts. */
export interface Library {
  readonly heads: Float32Array;
  /** For each part 1 where most of its marks are long. Clumps have none. */
  readonly long?: Uint8Array;
}

const levelsIn = (heads: Float32Array, h: number): number =>
  (heads[h + 7] as number) & (LEVELS - 1);

/** Which parts have mostly long marks, such as blades. */
export function longOnes(marks: Uint32Array, heads: Float32Array): Uint8Array {
  const long = new Uint8Array(Math.floor(heads.length / HEAD_NUMBERS));
  for (let part = 0; part < long.length; part++) {
    const h = part * HEAD_NUMBERS;
    const coarse = (4 ** levelsIn(heads, h) - 1) / 3;
    const first = (heads[h + 3] as number) + coarse;
    const count = heads[h + 9] as number;
    let [some, thin] = [0, 0];
    for (let k = first; k < first + count; k++) {
      const sizes = marks[k * MARK + 1] as number;
      const [wide, high] = [(sizes >>> 16) & 255, sizes >>> 24];
      if (wide === 0 || high === 0) continue;
      some++;
      if (Math.abs(wide - high) > LONG) thin++;
    }
    if (some > 0 && thin * 3 >= some) long[part] = 1;
  }
  return long;
}

type Said = Pick<Placements, "low" | "size" | "words">;

/** Grows while it is told of one use after another. */
class Block {
  readonly #low = [1e9, 1e9, 1e9];
  readonly #high = [-1e9, -1e9, -1e9];
  #finer = 0;
  #mark = 0.004;
  #size = 0;
  #stem = 0.002;
  #levels = 0;
  #marks = 1;
  #long = 0;
  #uses = 0;

  hold(
    { low, size, words }: Said,
    { heads, long }: Library,
    o: number,
    isBunch: boolean,
  ): void {
    const [xy, zPart] = [words[o] as number, words[o + 1] as number];
    const said = words[o + 3] as number;
    const part = zPart >>> 16;
    const h = part * HEAD_NUMBERS;
    const reach = SIZE[said & 255] as number;
    const scale = SIZE[(said >>> 8) & 255] as number;
    const steps = [xy & 65_535, xy >>> 16, zPart & 65_535];
    for (const a of [0, 1, 2] as const) {
      const at = low[a] + (steps[a] as number) * (size[a] / 65_535);
      this.#low[a] = Math.min(this.#low[a] as number, at - reach);
      this.#high[a] = Math.max(this.#high[a] as number, at + reach);
    }
    const levels = levelsIn(heads, h);
    const marks = heads[h + 9] as number;
    const mark = (heads[h + 8] as number) * scale;
    // All flowers of a bunch are seen as long as the patch that they paint together.
    const stem = isBunch
      ? mark * Math.sqrt((marks * (said >>> 24)) / 255)
      : (heads[h + 11] as number) * scale;
    this.#finer = Math.max(this.#finer, mark * 2 ** levels);
    this.#mark = Math.max(this.#mark, mark);
    this.#size = Math.max(this.#size, reach);
    this.#stem = Math.max(this.#stem, stem);
    this.#levels = Math.max(this.#levels, levels);
    this.#marks = Math.max(this.#marks, marks);
    this.#long += long?.[part] ?? 0;
    this.#uses++;
  }

  facts({ most }: Run): readonly number[] {
    const [x0, y0, z0] = this.#low as [number, number, number];
    const [x1, y1, z1] = this.#high as [number, number, number];
    const isLong = this.#long * 4 >= this.#uses;
    // Blocks with nearly as many marks as the run has at most are drawn like those.
    const marks = this.#marks > 0.75 * most ? most : this.#marks;
    return [
      (x0 + x1) / 2,
      (y0 + y1) / 2,
      (z0 + z1) / 2,
      Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2,
      this.#finer,
      isLong ? -this.#mark : this.#mark,
      Math.max(this.#mark, this.#size * COARSE),
      this.#stem,
      this.#levels,
      Math.min(marks, most),
    ];
  }
}

/** The blocks of a run, so many uses each. */
export function blocksOf(
  placements: Said,
  run: Run,
  library: Library,
  each: number,
): Float32Array {
  const count = Math.ceil(run.count / each);
  const facts = new Float32Array(count * FACTS);
  const end = run.start + run.count;
  for (let b = 0; b < count; b++) {
    const block = new Block();
    const from = run.start + b * each;
    for (let i = from; i < Math.min(from + each, end); i++) {
      block.hold(placements, library, i * USE, run.bag === "bloom");
    }
    facts.set(block.facts(run), b * FACTS);
  }
  return facts;
}
