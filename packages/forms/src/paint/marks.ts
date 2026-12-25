// A bag of brush marks, each one opaque dab of one flat color, anchored in space
// and lit once, at its center.

import type { Vec3 } from "@gaia/numbers";

/** Brush shapes, by their place on the sheet that every mark is drawn from. */
export const MARK = {
  dab: 0,
  clump: 1,
  leaves: 2,
  flat: 3,
  tuft: 4,
  blot: 5,
  petal: 6,
  puff: 7,
  birch: 8,
  dots: 9,
  lobed: 10,
  streak: 11,
  blot2: 12,
  blade: 13,
  blot3: 14,
  ragged: 15,
} as const;

export interface Mark {
  /** Its center, and the way the surface it lies on faces, for the light. */
  readonly p: Vec3;
  readonly n: Vec3;
  /** The way the brush moved. */
  readonly dir?: Vec3;
  /** Half its width and height, in meters. */
  readonly w: number;
  readonly h?: number;
  readonly mark: number;
  /** The ramp it is painted with, by number. */
  readonly row: number;
  /** Shifts its value. */
  readonly tone?: number;
  /** From -1 deep inside to 1 open. */
  readonly ao?: number;
  /** How far it sways, in meters. */
  readonly flex?: number;
  /** 0 lies on the surface, 1 turns to the eye. */
  readonly face?: number;
  /** Meters it is lifted toward the eye. */
  readonly lift?: number;
  /** How thick the twig is that this mark is, or sits on, in meters. It goes when that is under half a pixel wide. 0 is no twig. */
  readonly stem?: number;
  readonly seed?: number;
}

/** Numbers a mark is kept in. */
export const PER_MARK = 20;

/** A number of its own for each place. */
const seedAt = ([x, y, z]: Vec3): number =>
  Math.abs(Math.sin(x * 12.9898 + y * 37.719 + z * 78.233) * 43758.5453) % 1;

const acrossOf = (n: Vec3): Vec3 =>
  Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];

export class Marks {
  /** All marks one after another, each in `PER_MARK` numbers. */
  readonly numbers: number[] = [];

  get count(): number {
    return this.numbers.length / PER_MARK;
  }

  /** Drops the marks that do not stay, and makes the others larger to cover for them. */
  thin(stays: (i: number) => boolean, by = 1): void {
    const { count, numbers } = this;
    let kept = 0;
    for (let i = 0; i < count; i++) {
      if (!stays(i)) continue;
      const [from, to] = [i * PER_MARK, kept * PER_MARK];
      numbers.copyWithin(to, from, from + PER_MARK);
      for (const half of [3, 7]) {
        numbers[to + half] = (numbers[to + half] as number) * by;
      }
      kept++;
    }
    numbers.length = kept * PER_MARK;
  }

  add({
    p,
    n,
    dir = acrossOf(n),
    w,
    h = w,
    mark,
    row,
    tone = 0,
    ao = 1,
    flex = 0,
    face = 0.5,
    lift = 0,
    stem = 0,
    seed = seedAt(p),
  }: Mark): void {
    this.numbers.push(p[0], p[1], p[2], w, n[0], n[1], n[2], h);
    this.numbers.push(dir[0], dir[1], dir[2], flex, mark, row, tone, ao);
    this.numbers.push(face, lift, seed, stem);
  }
}
