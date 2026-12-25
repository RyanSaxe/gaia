// Trees and bushes grown once at the origin and stamped many times. A tree is painted
// three times over the same wood, `close` for the first meadows and with fewer,
// broader strokes `near` and `far`. Each of those is a whole tree, for the front of a
// wood, and its top alone, to show over the front.

import {
  MARK,
  Marks,
  PER_MARK,
  R,
  SUN,
  crowns,
  limbOf,
  normalized,
} from "@gaia/forms";
import { type Vec3, add, drawsFrom, lerp, scale } from "@gaia/numbers";
import type { Draw } from "../relief/stones.ts";
import { type Bough, HABITS, frameOf } from "../trees.ts";

/** A tree or its top alone. */
export interface Stock {
  /** Its strokes, in numbers of 32 bits. */
  readonly strokes: Float32Array;
  readonly wood: readonly Bough[];
  /** The height from which its wood shows. */
  readonly from: number;
}

/** A whole tree and its top. */
type Both = readonly [whole: Stock, top: Stock];
export type Range = "close" | "near" | "far";
export type TreeKind = "broad" | "birch" | "fir";

interface GrownTree extends Readonly<Record<Range, Both>> {
  readonly h: number;
}
export type GrownBush = Readonly<Record<Range, Float32Array>>;
export interface Nursery extends Readonly<
  Record<TreeKind, readonly GrownTree[]>
> {
  readonly bush: readonly GrownBush[];
}

/** Which strokes stay when a plant is thinned. */
interface Thinned {
  readonly many: number;
  /** Only those above this height, in meters. */
  readonly above?: number;
  /** How much broader they get than they would have to be to cover as much as all of them did. */
  readonly more?: number;
}

/** Some of a plant's strokes, broadened so that they cover as much as all of them did. */
function thinned(
  strokes: readonly number[],
  draw: Draw,
  { many, above = -9, more = 1 }: Thinned,
): number[] {
  const n = Math.trunc(many);
  const all: number[] = [];
  for (let i = 0; i < strokes.length; i += PER_MARK) {
    if ((strokes[i + 1] as number) > above) all.push(i);
  }
  for (let i = all.length - 1; i > 0; i--) {
    const j = Math.trunc(draw() * (i + 1));
    [all[i], all[j]] = [all[j] as number, all[i] as number];
  }
  const wide = more * Math.sqrt(Math.max(1, all.length / n));
  return all.slice(0, n).flatMap((i) => {
    const one = strokes.slice(i, i + PER_MARK);
    one[3] = (one[3] as number) * wide;
    one[7] = (one[7] as number) * wide;
    return one;
  });
}

/** The strokes of a tree `h` meters tall. Its head stands in the sun and its foot in the shade of its neighbors. */
function shaded(strokes: readonly number[], h: number): Float32Array {
  const d = [...strokes];
  for (let k = 0; k < d.length; k += PER_MARK) {
    const up = (d[k + 1] as number) / h;
    d[k + 14] = (d[k + 14] as number) + 0.12 * (up - 0.6);
    if (d[k + 12] === MARK.leaves) d[k + 12] = MARK.birch;
  }
  return Float32Array.from(d);
}

/** Grows things one after another from one stream of draws. */
class Growing {
  readonly #draw: Draw;
  readonly #seed: number;

  constructor(seed: number) {
    this.#seed = seed;
    this.#draw = drawsFrom(seed);
  }

  /** A top keeps the wood from a little below its leaves, so what shows over the front still hangs on something, and no bare poles show under it. */
  #both(h: number, strokes: readonly number[], wood: readonly Bough[]): Both {
    const whole = { strokes: shaded(strokes, h), wood, from: -9 };
    const top = thinned(strokes, this.#draw, {
      many: (0.45 * strokes.length) / PER_MARK,
      above: 0.42 * h,
      more: 1.1,
    });
    return [
      whole,
      {
        strokes: shaded(top, h),
        wood: wood.filter((w) => w.top > 0.5 * h),
        from: 0.42 * h,
      },
    ];
  }

  /** A tree in leaf. `leaves` are how many strokes it has at each range, and how large they are. */
  leafy(
    habit: (typeof HABITS)[keyof typeof HABITS],
    seed: number,
    leaves: readonly (readonly [many: number, size: number])[],
    look: {
      readonly row: number;
      readonly tone: number;
      readonly form: number;
    },
  ): GrownTree {
    const { h } = habit;
    const frame = (sides: number): ReturnType<typeof frameOf> =>
      frameOf(drawsFrom(seed), habit, [0, 0, 0], h, sides);
    const lobes = frame(4).masses.map(({ c, r }) => ({ c, r, m: c }));
    const heart = scale(
      lobes.reduce<Vec3>((sum, { c }) => add(sum, c), [0, 0, 0]),
      1 / lobes.length,
    );
    /** Leaves that would lie inside a neighboring mass are left out, so more are asked for until about as many stand. */
    const paint = ([many, size]: readonly [number, number]): number[] => {
      let bag = new Marks();
      let ask = many;
      for (let k = 0; k < 3; k++) {
        bag = new Marks();
        crowns.bank(bag, lobes, heart, ask, seed, {
          size,
          ...look,
          low: -0.95,
          share: 0.36,
          wide: 1.8,
          ragged: 0.16,
        });
        ask *= many / bag.count;
      }
      return bag.numbers;
    };
    const [close, near, far] = leaves.map(paint) as [
      number[],
      number[],
      number[],
    ];
    return {
      h,
      close: this.#both(h, close, frame(6).wood),
      near: this.#both(h, near, frame(4).wood),
      far: this.#both(h, far, frame(3).wood),
    };
  }

  fir(i: number, tip: readonly number[]): GrownTree {
    const h = 13;
    const bag = new Marks();
    const look = { h, n: 330, tone: 0.05, row: R.deep };
    crowns.fir(bag, this.#seed + i * 13, look);
    const d = bag.numbers;
    const by = (k: number, much: number): void => {
      d[k] = (d[k] as number) * much;
    };
    // Broad strokes would blunt it, so its boughs spread at the foot and draw in to a point.
    for (let k = 0; k < d.length; k += PER_MARK) {
      const up = (d[k + 1] as number) / h;
      const out = lerp(1.3, 0.75, up);
      const size = lerp(1.15, 0.5, up);
      by(k, out);
      by(k + 2, out);
      by(k + 3, size);
      by(k + 7, size);
    }
    const at = (many: number, more: number, sides: number): Both => {
      const strokes = thinned(d, this.#draw, { many, more });
      return this.#both(h, [...strokes, ...tip], firWood(h, i, sides));
    };
    return {
      h,
      close: at(330, 0.9, 6),
      near: at(170, 0.85, 4),
      far: at(100, 0.8, 3),
    };
  }

  bush(i: number): GrownBush {
    const draw = this.#draw;
    const lobes = [0, 1, 2].map((k) => {
      const c: Vec3 = [
        (k - 1) * 1.5 + draw() - 0.5,
        0.35 + 0.5 * draw(),
        draw() - 0.5,
      ];
      const r: Vec3 = [1.1 + 0.5 * draw(), 0.8 + 0.5 * draw(), 1.1];
      return { c, r, m: c };
    });
    const leaves = (many: number, size: number, form: number): number[] => {
      const bag = new Marks();
      const look = { size, row: R.leaf, form, low: -0.3 };
      crowns.bank(bag, lobes, [0, 0, 0], many, this.#seed + i, look);
      return bag.numbers;
    };
    const broad = leaves(70, 0.36, 1.5);
    const fine = leaves(150, 0.27, 1.8);
    const some = (thin: Thinned): Float32Array =>
      Float32Array.from(thinned(broad, draw, thin));
    return {
      near: some({ many: 32, more: 0.95 }),
      far: some({ many: 18 }),
      close: Float32Array.from(fine),
    };
  }
}

/** The stem of a fir to its very tip, and boughs that sag from it under their needles. */
function firWood(h: number, i: number, sides: number): Bough[] {
  const stem = [-0.5, h * 0.35, h * 0.7, h * 0.97].map((y): Vec3 => [0, y, 0]);
  const thick = (t: number): number => 0.014 * h * (0.08 + 0.92 * (1 - t));
  const { surface } = limbOf(stem, thick, { sides });
  return [
    { surface, row: R.bark, tone: -0.14, top: h },
    ...Array.from({ length: 24 }, (_, k): Bough => {
      const f = (k + 0.5) / 24;
      const a = k * 2.39996 + i;
      const y = h * lerp(0.14, 0.96, 1 - (1 - f) ** 1.2);
      const long =
        0.95 * h * (0.205 * (1 - f) ** 0.86 + 0.022) * lerp(1.3, 0.75, y / h);
      const line = [0, 0.5, 1].map((t): Vec3 => [
        Math.cos(a) * long * t,
        y - 0.42 * long * t + 0.2 * long * t ** 3,
        Math.sin(a) * long * t,
      ]);
      const bough = limbOf(
        line,
        (t) => 0.004 * h * (1 - 0.8 * t) * (1 - 0.6 * f),
        { sides: 3 },
      );
      return { surface: bough.surface, row: R.bark, tone: -0.16, top: y };
    }),
  ];
}

/** The two strokes that end every fir in a point. */
function tipOf(): readonly number[] {
  const tip = new Marks();
  for (const [y, w, h] of [
    [12.9, 0.95, 0.2],
    [12.1, 0.8, 0.5],
  ] as const) {
    tip.add({
      p: [0, y, 0],
      n: normalized([SUN[0], 0.6, SUN[2]]),
      dir: [0, 1, 0],
      w,
      h,
      mark: MARK.streak,
      row: R.deep,
      tone: 0.02,
      face: 1,
      seed: 0.3,
    });
  }
  return tip.numbers;
}

const times = <T>(n: number, make: (i: number) => T): T[] =>
  Array.from({ length: n }, (_, i) => make(i));

export function nurseryOf(seed: number): Nursery {
  const growing = new Growing(seed);
  const oaks = { row: R.oak, tone: 0.07, form: 2 };
  const birches = { row: R.birch, tone: 0.06, form: 1.4 };
  const broad = times(6, (i) =>
    growing.leafy(
      i % 2 === 1 ? HABITS.lime : HABITS.oak,
      seed + i * 17,
      [
        [640, 0.3],
        [330, 0.42],
        [200, 0.55],
      ],
      oaks,
    ),
  );
  const birch = times(5, (i) =>
    growing.leafy(
      HABITS.birch,
      seed + i * 31,
      [
        [720, 0.21],
        [400, 0.3],
        [250, 0.4],
      ],
      birches,
    ),
  );
  const tip = tipOf();
  const fir = times(5, (i) => growing.fir(i, tip));
  return { broad, birch, fir, bush: times(4, (i) => growing.bush(i)) };
}
