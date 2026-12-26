// Yards as flat numbers that all threads share. A large land has hundreds of them,
// each with dozens of plants, and a thread needs only the few it is asked about.

import { hashOf } from "@gaia/forms";
import { type Notes, NO_NOTES, type Point } from "@gaia/plan";
import type { Edge, Gate, Growth, Plant, Run, Spot, Yard } from "./yard.ts";

/** What there is to know of a yard without unpacking it. */
export type YardPlace = Pick<
  Yard,
  "id" | "x" | "z" | "radius" | "region" | "signs"
>;

export interface PackedYards {
  readonly places: readonly YardPlace[];
  /** All else of every yard, one after another. */
  readonly numbers: Float64Array;
  /** Where the numbers of each yard begin. */
  readonly starts: Int32Array;
}

const EDGES: readonly Edge[] = ["hedge", "wall", "picket", "rail", "wattle"];
const GROWTHS: readonly Growth[] = ["bush", "bramble", "nettles"];
const SIDES: readonly Plant["by"][] = ["path", "edge", "outside"];

const gateNumbers = ({ x, z, turn, half, of, hasArch }: Gate): number[] => [
  x,
  z,
  turn,
  half,
  EDGES.indexOf(of),
  Number(hasArch),
];
const runNumbers = ({ of, front, seed, points }: Run): number[] => [
  EDGES.indexOf(of),
  Number(front),
  seed,
  points.length,
  ...points.flat(),
];
const plantNumbers = ({ x, z, back, company, by, seed }: Plant): number[] => [
  x,
  z,
  back,
  company,
  SIDES.indexOf(by),
  seed,
];
const spotNumbers = ({ of, x, z, size, seed }: Spot): number[] => [
  GROWTHS.indexOf(of),
  x,
  z,
  size,
  seed,
];

/** Every list is led by its length. */
const listed = <T>(
  of: readonly T[],
  numbers: (one: T) => readonly number[],
): number[] => [of.length, ...of.flatMap(numbers)];

const numbersOf = (y: Yard): number[] => [
  Number(y.isHome),
  y.rank,
  y.care,
  y.turn,
  y.seed,
  ...listed(y.rim, (far) => [far]),
  ...listed(y.path ?? [], (p) => p),
  ...listed(y.gate === undefined ? [] : [y.gate], gateNumbers),
  ...listed(y.runs, runNumbers),
  ...listed(y.plants, plantNumbers),
  ...listed(y.spots, spotNumbers),
];

export function packedYards(yards: readonly Yard[]): PackedYards {
  const all = yards.map(numbersOf);
  const starts = [0];
  for (const { length } of all) {
    starts.push((starts.at(-1) as number) + length);
  }
  return {
    places: yards.map(({ id, x, z, radius, region, signs }) => ({
      id,
      x,
      z,
      radius,
      region,
      ...(signs === undefined ? {} : { signs }),
    })),
    numbers: Float64Array.from(all.flat()),
    starts: Int32Array.from(starts),
  };
}

/** Reads the numbers of a yard in the order in which they were written. */
class Reader {
  readonly #numbers: Float64Array;
  #at: number;

  constructor(numbers: Float64Array, at: number) {
    this.#numbers = numbers;
    this.#at = at;
  }

  next(): number {
    const own = this.#numbers[this.#at] as number;
    this.#at++;
    return own;
  }

  is(): boolean {
    return this.next() === 1;
  }

  word<T>(of: readonly T[]): T {
    return of[this.next()] as T;
  }

  list<T>(one: () => T): T[] {
    return Array.from({ length: this.next() }, one);
  }

  point(): Point {
    return [this.next(), this.next()];
  }
}

function unpacked({ places, numbers, starts }: PackedYards, i: number): Yard {
  const read = new Reader(numbers, starts[i] as number);
  const next = (): number => read.next();
  const point = (): Point => read.point();
  const own = {
    isHome: read.is(),
    rank: next(),
    care: next(),
    turn: next(),
    seed: next(),
    rim: read.list(next),
  };
  const path = read.list(point);
  const [gate] = read.list((): Gate => ({
    x: next(),
    z: next(),
    turn: next(),
    half: next(),
    of: read.word(EDGES),
    hasArch: read.is(),
  }));
  return {
    ...(places[i] as YardPlace),
    ...own,
    ...(path.length === 0 ? {} : { path }),
    ...(gate === undefined ? {} : { gate }),
    runs: read.list((): Run => ({
      of: read.word(EDGES),
      front: read.is(),
      seed: next(),
      points: read.list(point),
    })),
    plants: read.list((): Plant => ({
      x: next(),
      z: next(),
      back: next(),
      company: next(),
      by: read.word(SIDES),
      seed: next(),
    })),
    spots: read.list((): Spot => ({
      of: read.word(GROWTHS),
      x: next(),
      z: next(),
      size: next(),
      seed: next(),
    })),
  };
}

/** How many yards a thread keeps unpacked. One that has fallen out is unpacked again when it is asked for. */
const KEPT = 48;

/** Tells a yard from all others, whatever its place among them. */
export const yardNumber = ({ id }: Pick<YardPlace, "id">): number =>
  (hashOf(id) % 2 ** 18) * 2 ** 31 + (hashOf(`${id}/`) % 2 ** 31);

/** Gives a yard by its place among all of them. */
export function yardsOf(
  packed: PackedYards,
  notes: Notes,
): (i: number) => Yard {
  const known = new Map<number, Yard>();
  const numbers = packed.places.map(yardNumber);
  return (i) => {
    notes.whole("yard", numbers[i] as number);
    const had = known.get(i);
    if (had !== undefined) return had;
    const own = unpacked(packed, i);
    const [oldest] = known.keys();
    if (known.size === KEPT && oldest !== undefined) known.delete(oldest);
    known.set(i, own);
    return own;
  };
}

/** Where the gates of all yards stand. */
export function gatesOf(packed: PackedYards): readonly Point[] {
  const yardAt = yardsOf(packed, NO_NOTES);
  return packed.places.flatMap((_, i): Point[] => {
    const { gate } = yardAt(i);
    return gate === undefined ? [] : [[gate.x, gate.z]];
  });
}
