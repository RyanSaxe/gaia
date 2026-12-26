// The marks of a thing as they stand in space, read back from its packed uses of
// parts, each part at the coarsest level whose marks are still small enough.

import { type Bag, PER_MARK, rankOf } from "@gaia/forms";
import type { Vec3 } from "@gaia/numbers";
import { folded } from "../codes.ts";
import type { Blend } from "../countries.ts";
import {
  FACES,
  HEAD,
  LIFTS,
  type Library,
  OPENS,
  SWAYS,
  TINTED,
  UPRIGHT,
} from "../parts/library.ts";
import { colorRank, parentHalf } from "../parts/nest.ts";
import { type Placements, partSize } from "../placements.ts";

/** Marks of one bag that take the same colors, `PER_MARK` numbers each. */
export interface Company {
  readonly bag: Bag;
  readonly colors?: Blend | undefined;
  readonly marks: Float32Array<ArrayBuffer>;
}

const table = (of: (code: number) => number): Float64Array =>
  Float64Array.from({ length: 256 }, (_, code) => of(code));
/** What a size of a part, and one of a mark, stands for. */
const PART = table(partSize);
const HALF = table((code) => (code === 0 ? 0 : 0.002 * 2 ** (code / 24)));

type Turn = readonly [x: number, y: number, z: number, w: number];

function wayFrom(code: number): Vec3 {
  const u = ((code & 255) / 255) * 2 - 1;
  const v = (((code >>> 8) & 255) / 255) * 2 - 1;
  const y = 1 - Math.abs(u) - Math.abs(v);
  const [x, z] = folded(u, v, y);
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
}

function spun(v: Vec3, [x, y, z, w]: Turn): Vec3 {
  const cx = y * v[2] - z * v[1] + w * v[0];
  const cy = z * v[0] - x * v[2] + w * v[1];
  const cz = x * v[1] - y * v[0] + w * v[2];
  return [
    v[0] + 2 * (y * cz - z * cy),
    v[1] + 2 * (z * cx - x * cz),
    v[2] + 2 * (x * cy - y * cx),
  ];
}

const signed = (word: number, shift: number): number => {
  const v = (word >>> shift) & 255;
  return v > 127 ? v - 256 : v;
};

/** A use of a part, read back. */
interface Use {
  readonly part: number;
  readonly at: Vec3;
  readonly turn: Turn;
  readonly size: number;
  readonly mark: number;
  readonly tone: number;
  readonly full: number;
  readonly light: Vec3;
  readonly own: number;
  readonly sag: number;
  readonly row: number;
  readonly into: number;
  readonly share: number;
  readonly colors?: Blend | undefined;
}

function useAt({ words, low, size }: Placements, i: number): Use {
  const word = (k: number): number => words[i * 6 + k] as number;
  const [w0, w1, w2] = [word(0), word(1), word(2)];
  const [w3, w4, w5] = [word(3), word(4), word(5)];
  const turn = [0, 8, 16, 24].map((shift) => signed(w2, shift));
  const long = Math.hypot(...turn) || 1;
  const hasColors = ((w5 >>> 28) & 1) === 1;
  return {
    part: w1 >>> 16,
    at: [
      low[0] + ((w0 & 65_535) / 65_535) * size[0],
      low[1] + ((w0 >>> 16) / 65_535) * size[1],
      low[2] + ((w1 & 65_535) / 65_535) * size[2],
    ],
    turn: turn.map((v) => v / long) as unknown as Turn,
    size: PART[w3 & 255] as number,
    mark: PART[(w3 >>> 8) & 255] as number,
    tone: (((w3 >>> 16) & 255) / 255) * 1.28 - 0.64,
    full: (w3 >>> 24) / 255,
    light: wayFrom(w4 & 65_535),
    own: ((w4 >>> 16) & 15) / 15,
    sag: (((w4 >>> 20) & 255) / 255) ** 2 * 12,
    row: w5 & 63,
    into: (w5 >>> 6) & 63,
    share: ((w5 >>> 12) & 255) / 255,
    ...(hasColors && {
      colors: [(w5 >>> 20) & 15, (w5 >>> 24) & 15, (w4 >>> 28) / 15] as const,
    }),
  };
}

/** One part of the library, as one use of it shows it. */
class Shown {
  readonly #marks: Uint32Array;
  readonly #head: Float32Array;
  readonly #use: Use;
  readonly #finest: number;

  constructor({ marks, heads }: Library, use: Use) {
    this.#marks = marks;
    this.#head = heads.subarray(use.part * HEAD, (use.part + 1) * HEAD);
    this.#use = use;
    this.#finest = this.#told(7);
  }

  #told(k: number): number {
    return this.#head[k] as number;
  }

  /** Where the first mark of a level lies. */
  #first(level: number): number {
    return this.#told(3) + (4 ** level - 1) / 3;
  }

  /** Half the sides of a mark, in meters. */
  #halves(level: number, mark: number): readonly [number, number] {
    const { size, mark: larger, full } = this.#use;
    const w0 = this.#marks[mark * 4] as number;
    const w1 = this.#marks[mark * 4 + 1] as number;
    const a = HALF[(w1 >>> 16) & 255] as number;
    const b = HALF[w1 >>> 24] as number;
    if (level === this.#finest) return [a * larger, b * larger];
    const half = parentHalf(a * size, b * larger * Math.sqrt(full));
    const long = Math.sqrt(2 ** ((w0 >>> 28) / 4));
    return [half * long, half / long];
  }

  /** The coarsest level whose marks are no larger than `most`. */
  level(most: number): number {
    for (let level = 0; level < this.#finest; level++) {
      const [a, b] = this.#halves(level, this.#first(level));
      if (Math.sqrt(a * b) <= most) return level;
    }
    return this.#finest;
  }

  /** Adds the marks of a level to a list. */
  add(level: number, to: number[]): void {
    const isFinest = level === this.#finest;
    const { full } = this.#use;
    const first = this.#first(level);
    const count = isFinest ? this.#told(9) : 4 ** level;
    for (let mark = first; mark < first + count; mark++) {
      const w1 = this.#marks[mark * 4 + 1] as number;
      if (((w1 >>> 16) & 255) === 0) continue;
      const painted = ((this.#marks[mark * 4 + 3] as number) >>> 17) & 63;
      if (isFinest && full < 0.999 && rankOf(painted) >= full) continue;
      this.#put(level, mark, painted, to);
    }
  }

  #ramp(code: number, painted: number): number {
    if (code < TINTED) return code;
    const { share, into, row } = this.#use;
    return share > 0 && colorRank(painted) < share ? into : row;
  }

  #place(w0: number, w1: number): Vec3 {
    const along = (code: number, most: number, a: 0 | 1 | 2): number =>
      this.#told(a) + (code / most) * this.#told(4 + a);
    const { turn, size } = this.#use;
    const at = spun(
      [
        along(w0 & 16_383, 16_383, 0),
        along((w0 >>> 14) & 16_383, 16_383, 1),
        along(w1 & 65_535, 65_535, 2),
      ],
      turn,
    );
    return [at[0] * size, at[1] * size, at[2] * size];
  }

  #facing(code: number): Vec3 {
    const { turn, own, light } = this.#use;
    const n = spun(wayFrom(code), turn);
    const [x, y, z] = [
      n[0] * own + light[0] * (1 - own),
      n[1] * own + light[1] * (1 - own),
      n[2] * own + light[2] * (1 - own),
    ];
    const long = Math.hypot(x, y, z) || 1;
    return [x / long, y / long, z / long];
  }

  #put(level: number, mark: number, painted: number, to: number[]): void {
    const word = (k: number): number => this.#marks[mark * 4 + k] as number;
    const [w0, w1, w2, w3] = [word(0), word(1), word(2), word(3)];
    const { at, turn, mark: larger, tone, sag } = this.#use;
    const [x, y, z] = this.#place(w0, w1);
    const [nx, ny, nz] = this.#facing(w2 & 65_535);
    const moved = w2 >>> 16;
    const way: Vec3 =
      moved === UPRIGHT ? [0, 0, 0] : spun(wayFrom(moved), turn);
    const [wide, high] = this.#halves(level, mark);
    const said = (steps: readonly number[], shift: number): number =>
      steps[(w3 >>> shift) & (steps.length - 1)] as number;
    to.push(
      at[0] + x,
      at[1] + y - sag * (x * x + z * z),
      at[2] + z,
      wide,
      nx,
      ny,
      nz,
      high,
      way[0],
      way[1],
      way[2],
      said(SWAYS, 26),
      w3 & 15,
      this.#ramp((w3 >>> 4) & 63, painted),
      (((w3 >>> 10) & 127) / 127) * 1.28 - 0.64 + tone,
      said(OPENS, 30),
      said(FACES, 23),
      said(LIFTS, 28) * larger,
      0,
      0,
    );
  }
}

/** The marks of packed uses, by bag and colors. No mark is larger than `most` unless it was painted so. */
export function marksOf(
  placements: Placements,
  library: Library,
  most: number,
): Company[] {
  const found = new Map<
    string,
    {
      readonly bag: Bag;
      readonly colors: Blend | undefined;
      readonly list: number[];
    }
  >();
  for (const { bag, start, count } of placements.runs) {
    for (let i = start; i < start + count; i++) {
      const use = useAt(placements, i);
      const key = `${bag}|${use.colors?.join()}`;
      const own = found.get(key) ?? { bag, colors: use.colors, list: [] };
      found.set(key, own);
      const part = new Shown(library, use);
      part.add(part.level(most), own.list);
    }
  }
  return [...found.values()].map(({ bag, colors, list }) => ({
    bag,
    colors,
    marks: Float32Array.from(list),
  }));
}
export const count = ({ marks }: Pick<Company, "marks">): number =>
  marks.length / PER_MARK;
