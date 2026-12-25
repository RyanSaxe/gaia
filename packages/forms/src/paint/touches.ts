// Companies: like touches that lie close together, gathered and laid as one shared
// part. A painter first decides every touch by itself. Here near ones are
// gathered, and each company is laid as a part of the same width, number, size and
// value. What cannot be gathered well stays as single touches.

import {
  type Stream,
  TAU,
  type Vec3,
  add,
  along,
  cross,
  dot,
  onto,
  scale,
  sub,
  unit,
} from "@gaia/numbers";
import { about, cubeOf } from "../cubes.ts";
import { SUN, taken } from "./light.ts";
import type { Mark, Marks } from "./marks.ts";
import { type Bag, type Paint, rankOf } from "./paint.ts";
import { lying, normalized } from "./turns.ts";

/** One touch of a brush that may still join others. */
export interface Dab extends Mark {
  /** How far it stands off the face it lies on. */
  readonly rise?: Vec3;
}

/** Lays one touch as a mark of its own. */
export function dab(marks: Marks, { rise, dir, ...d }: Dab): void {
  marks.add({
    ...d,
    p: rise === undefined ? d.p : add(d.p, rise),
    ...(dir === undefined ? {} : { dir: normalized(dir) }),
  });
}

export interface Company {
  readonly marks: readonly Dab[];
  readonly p: Vec3;
  readonly n: Vec3;
  /** The radius of an even disc that would hold it. */
  readonly wide: number;
  /** The mean half width of its touches. */
  readonly size: number;
  /** How far its touches stand off its own plane. */
  readonly bent: number;
}

const ORIGIN: Vec3 = [0, 0, 0];

const mean = (of: readonly Dab[], f: (d: Dab) => number): number =>
  of.reduce((sum, d) => sum + f(d), 0) / of.length;

const sumOf = (of: readonly Dab[], f: (d: Dab) => Vec3): Vec3 =>
  of.reduce((sum, d) => add(sum, f(d)), ORIGIN);

const middleOf = (of: readonly Dab[]): Vec3 =>
  scale(
    sumOf(of, (d) => d.p),
    1 / of.length,
  );

/** A place that touches gather round. */
interface Seat {
  readonly p: Vec3;
  readonly n: Vec3;
}

/** Seats filed by the cube they lie in, so a touch asks only those about it. */
class Seats {
  readonly all: Seat[] = [];
  readonly #reach: number;
  readonly #at = new Map<number, number[]>();

  constructor(reach: number, seats: readonly Seat[] = []) {
    this.#reach = reach;
    for (const seat of seats) this.add(seat);
  }

  #cube(p: Vec3): Vec3 {
    const [x, y, z] = p;
    const reach = this.#reach;
    return [
      Math.floor(x / reach),
      Math.floor(y / reach),
      Math.floor(z / reach),
    ];
  }

  add(seat: Seat): number {
    const i = this.all.push(seat) - 1;
    const key = cubeOf(...this.#cube(seat.p));
    const had = this.#at.get(key);
    if (had === undefined) this.#at.set(key, [i]);
    else had.push(i);
    return i;
  }

  /** The nearest seat within `most` meters that faces about the same way, or -1. A seat above or below counts as far. */
  nearest(p: Vec3, n: Vec3, most: number): number {
    let best = most * most;
    let at = -1;
    for (const seats of about(this.#at, ...this.#cube(p))) {
      for (const i of seats) {
        const seat = this.all[i] as Seat;
        if (dot(seat.n, n) < 0.93) continue;
        const by = sub(seat.p, p);
        const off = dot(by, seat.n);
        const far = dot(by, by) + 8 * off * off;
        if (far >= best) continue;
        best = far;
        at = i;
      }
    }
    return at;
  }
}

function companyOf(marks: readonly Dab[], n: Vec3): Company {
  const p = middleOf(marks);
  let flat = 0;
  let bent = 0;
  for (const d of marks) {
    const o = sub(d.p, p);
    const off = dot(o, n);
    bent = Math.max(bent, Math.abs(off));
    flat += dot(o, o) - off * off;
  }
  const wide = Math.sqrt((2 * flat) / marks.length);
  return { marks, p, n, wide, size: mean(marks, (d) => d.w), bent };
}

/** Gathers touches into companies about `reach` across. Touches that face different ways never share one. */
export function companies(
  all: readonly Dab[],
  reach: number,
  facing: (d: Dab) => Vec3 = (d): Vec3 => d.n,
): Company[] {
  let seats = new Seats(reach);
  for (const d of all) {
    const n = facing(d);
    if (seats.nearest(d.p, n, reach * 0.8) < 0) seats.add({ p: d.p, n });
  }
  const gathered = (): Dab[][] => {
    const held: Dab[][] = seats.all.map(() => []);
    for (const d of all) {
      const n = facing(d);
      const near = seats.nearest(d.p, n, reach);
      const at = near < 0 ? seats.add({ p: d.p, n }) : near;
      (held[at] ??= []).push(d);
    }
    return held;
  };
  // Twice each place moves to the middle of what it holds, which leaves them round and evenly filled.
  for (let turn = 0; turn < 2; turn++) {
    const full = gathered().filter((h) => h.length > 0);
    seats = new Seats(
      reach,
      full.map((h) => ({ p: middleOf(h), n: unit(sumOf(h, facing)) })),
    );
  }
  return gathered().flatMap((marks, i) =>
    marks.length > 0 ? [companyOf(marks, (seats.all[i] as Seat).n)] : [],
  );
}

/** The order in which a fuller and fuller use of a part shows its marks, so the first ones can be spread evenly. */
const ranked = (count: number): number[] =>
  Array.from({ length: count }, (_, i) => i).toSorted(
    (a, b) => rankOf(a) - rankOf(b),
  );

/** `count` places in a disc one meter in radius. Any share of the part covers the disc evenly. */
export function spread(
  count: number,
  draw: () => number,
): (readonly [x: number, z: number])[] {
  const a = draw();
  const b = draw();
  const out: (readonly [number, number])[] = [];
  for (const [k, i] of ranked(count).entries()) {
    const d = Math.sqrt((k * 0.7548776662 + a) % 1);
    const t = ((k * 0.569840291 + b) % 1) * TAU;
    out[i] = [Math.cos(t) * d, Math.sin(t) * d];
  }
  return out;
}

/** Hands out variants of parts so that no neighbor has the same. One belongs to each paint. */
export class Unlike {
  readonly #had = new Map<string, Map<number, number>>();

  /** One of `count` variants that nothing within a stride has. */
  pick(
    key: string,
    p: Vec3,
    stride: number,
    count: number,
    draw: () => number,
  ): number {
    let had = this.#had.get(key);
    if (had === undefined) this.#had.set(key, (had = new Map()));
    const [x, y, z] = p.map((v) => Math.floor(v / stride)) as [
      number,
      number,
      number,
    ];
    const used = about(had, x, y, z);
    let own = Math.floor(draw() * count);
    for (let i = 0; i < count && used.includes(own); i++) {
      own = (own + 7) % count;
    }
    had.set(cubeOf(x, y, z), own);
    return own;
  }
}

/** A paint and the variants that lie on it. */
export interface Canvas {
  readonly paint: Paint;
  readonly unlike: Unlike;
}

/** How open paint lies on a face is part of a mark, and a placement cannot change it. So a part that lies on stone is painted at each of these. */
const OPEN = [0.52, 0.64, 0.76, 0.88, 1] as const;

/** A family of parts that lie on a face. */
export interface Look {
  readonly key: string;
  /** How many marks a full part has. */
  readonly count: number;
  /** Variants for each openness, at most 25. */
  readonly variants: number;
  readonly bag: Bag;
  /** Paints a disc one meter in radius whose marks are about one meter in half width and take their size from the placement. The sun stands over x. */
  readonly paintIt: (marks: Marks, draw: () => number, ao: number) => void;
}

/** The two ramps most of a company has, and the share of the second. */
interface Ramps {
  readonly row: number;
  readonly into?: number;
  readonly share?: number;
}

function rampsOf(marks: readonly Dab[]): Ramps {
  const many = new Map<number, number>();
  for (const { row } of marks) many.set(row, (many.get(row) ?? 0) + 1);
  const [[row, first], second] = [...many].toSorted(
    (a, b) => b[1] - a[1] || a[0] - b[0],
  ) as [[number, number], [number, number]?];
  if (second === undefined) return { row };
  return { row, into: second[0], share: second[1] / (first + second[1]) };
}

export interface Lying extends Ramps {
  readonly p: Vec3;
  readonly n: Vec3;
  readonly wide: number;
  readonly size: number;
  /** The openness and tone of a mark that lies there. The part takes the same value in the sun. */
  readonly ao: number;
  readonly tone: number;
  readonly full: number;
  /** The way it takes the sun, where that is not the way it lies. */
  readonly faces?: Vec3;
}

/** What a part's x is turned toward, and how far it strays from that. */
interface Way {
  readonly rand: Stream;
  readonly way: Vec3;
  readonly stray: number;
}

/** Lays one part on a face. */
export function layOn(
  { paint, unlike }: Canvas,
  look: Look,
  { p, n, wide, size, ao, tone, faces, ...rest }: Lying,
  { rand, way, stray }: Way,
): void {
  const open = 0.5 + 0.5 * ao;
  const off = (i: number): number => Math.abs((OPEN[i] as number) - open);
  const level = OPEN.reduce((a, _, i) => (off(i) < off(a) ? i : a), 0);
  const own = OPEN[level] as number;
  const { key, variants } = look;
  const variant = unlike.pick(key, p, wide * 1.6, variants, () => rand.next());
  const x = onto(way, n);
  const askew = along(x, cross(n, x), rand.range(-stray, stray));
  paint.part(
    key,
    level * variants + variant,
    (marks, draw) => look.paintIt(marks, draw, own * 2 - 1),
    {
      ...rest,
      bag: look.bag,
      p,
      turn: lying(n, askew),
      size: wide,
      mark: size,
      tone: tone + (open - own) * taken(faces ?? n),
      ...(faces === undefined ? {} : { light: faces, own: 0 }),
    },
  );
}

/** The value a touch has in the sun. */
const valueOf = (d: Dab): number =>
  (0.5 + 0.5 * (d.ao ?? 1)) * taken(d.n) + (d.tone ?? 0);

export interface Laying {
  readonly rand: Stream;
  /** The fewest touches that make a part. */
  readonly least: number;
  /** The company as it may lie, or nothing where it cannot. */
  readonly fits?: (c: Company) => Company | undefined;
  /** Whether its touches take the sun by a facing of their own, which is not that of the ground they lie on. */
  readonly isCalm?: boolean;
}

/**
 * Lays companies that lie on a face. Each keeps its place, facing, width, number,
 * size, ramps, and value in the sun. Those too few, too bent or, by `fits`, too
 * near an edge to be a part are given back.
 */
export function layFlat(
  canvas: Canvas,
  all: readonly Company[],
  look: Look,
  { rand, least, fits = (c): Company => c, isCalm = false }: Laying,
): Dab[] {
  return all.flatMap((own): readonly Dab[] => {
    const isPart =
      own.marks.length >= least &&
      own.bent <= 0.75 * own.size &&
      own.wide >= 0.5 * own.size;
    const c = isPart ? fits(own) : undefined;
    if (c === undefined) return own.marks;
    const { marks, n } = c;
    const many = marks.length / look.count;
    const ao = mean(marks, (d) => d.ao ?? 1);
    const faces = isCalm ? unit(sumOf(marks, (d) => d.n)) : n;
    const rise =
      c.bent * 0.35 +
      mean(marks, (d) => (d.rise === undefined ? 0 : dot(d.rise, n)));
    layOn(
      canvas,
      look,
      {
        p: along(c.p, n, rise),
        n,
        wide: c.wide,
        size: c.size * Math.max(1, Math.sqrt(many)),
        full: Math.min(1, many),
        ao,
        tone: mean(marks, valueOf) - (0.5 + 0.5 * ao) * taken(faces),
        ...(isCalm ? { faces } : {}),
        ...rampsOf(marks),
      },
      { rand, way: SUN, stray: 0.5 },
    );
    return [];
  });
}
