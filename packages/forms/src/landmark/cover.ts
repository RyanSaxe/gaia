// The small things a landmark is covered with, each painted once for a whole world
// in many variants and then placed: ivy, garlands, moss, ferns, bushes, bark, the
// grain of timber and the sprays of a tree. Everything placed waits until the whole landmark
// stands, because only then is it known how much of it the budget leaves.

import { type Vec3, add, dot, drawsFrom, scale, sub } from "@gaia/numbers";
import { type Draw, UP } from "../beds/chance.ts";
import { OUT } from "../home/laying.ts";
import { Marks, PER_MARK } from "../paint/marks.ts";
import {
  type Bag,
  MOST,
  Paint,
  type Parts,
  type Place,
  rankOf,
} from "../paint/paint.ts";
import { Planter, type Sown, plan } from "../shrub/sow.ts";
import { Matrix4, Quaternion, Vector3 } from "../three.ts";

/** Paints a thing round the origin. It knows only its key and variant, and draws from its own numbers. */
export type PaintsThing = (paint: Paint, draw: Draw, variant: number) => void;

/** A piece of a thing, no larger than a part. */
interface Piece {
  readonly key: string;
  readonly bag: Bag;
  readonly numbers: readonly number[];
}

/** The same about its own middle, and where that was. */
interface Centered extends Piece {
  readonly middle: Vec3;
}

/** One use of a piece that waits. The budget may still thin it and let its marks grow. */
export class Use {
  readonly paint: Paint;
  readonly bag: Bag;
  readonly count: number;
  readonly at: Place;
  full: number;
  mark: number;
  readonly #piece: Piece;
  readonly #variant: number;

  constructor(paint: Paint, piece: Piece, variant: number, at: Place) {
    this.paint = paint;
    this.bag = piece.bag;
    this.count = piece.numbers.length / PER_MARK;
    this.at = at;
    this.full = at.full ?? 1;
    this.mark = at.mark ?? at.size;
    this.#piece = piece;
    this.#variant = variant;
  }

  /** How many of its marks show. */
  get shown(): number {
    let shown = 0;
    for (let i = 0; i < this.count; i++) if (rankOf(i) < this.full) shown++;
    return shown;
  }

  /** Writes it into its paint. */
  settle(): void {
    const { key, numbers } = this.#piece;
    this.paint.part(key, this.#variant, (marks) => fill(marks, numbers), {
      ...this.at,
      full: this.full,
      mark: this.mark,
    });
  }
}

/** Puts these numbers in the place of all that a bag held. */
export function fill(marks: Marks, numbers: readonly number[]): void {
  marks.numbers.length = 0;
  for (const x of numbers) marks.numbers.push(x);
}

/** The bags that hold solid things, and not what only lies on them. */
export const PLACED_BAGS = ["leaves", "bloom", "solids", "canopy"] as const;

function hashOf(id: string): number {
  let h = 7;
  for (let i = 0; i < id.length; i++) {
    h = Math.imul(h ^ id.charCodeAt(i), 0x5bd1e995) ^ (h >>> 13);
  }
  return (h >>> 0) % 2147483;
}

const markOf = (numbers: readonly number[], i: number): readonly number[] =>
  numbers.slice(i * PER_MARK, (i + 1) * PER_MARK);

/** Halves marks along their longest side until every piece fits in one part. */
function split(
  numbers: readonly number[],
  least: number,
): (readonly number[])[] {
  const count = numbers.length / PER_MARK;
  if (count <= MOST && least <= 1) return [numbers];
  const many = Math.max(least, Math.ceil(count / MOST));
  const all = Array.from({ length: count }, (_, i) => i);
  const on = (i: number, axis: number): number =>
    numbers[i * PER_MARK + axis] as number;
  const spans = [0, 1, 2].map((axis) => {
    const of = all.map((i) => on(i, axis));
    const low = of.reduce((a, b) => Math.min(a, b), 1e9);
    return of.reduce((a, b) => Math.max(a, b), -1e9) - low;
  });
  const axis = spans.indexOf(Math.max(...spans));
  const first = Math.floor(many / 2);
  const order = all.toSorted((a, b) => on(a, axis) - on(b, axis));
  const cut = Math.round((count * first) / many);
  // Each piece keeps the order its marks were painted in, which decides what goes first when it is thinned.
  const gather = (of: readonly number[]): number[] =>
    of.toSorted((a, b) => a - b).flatMap((i) => markOf(numbers, i));
  return [
    ...split(gather(order.slice(0, cut)), first),
    ...split(gather(order.slice(cut)), many - first),
  ];
}

/** Moves marks so that their middle is the origin, and says where it was. */
function centered(
  numbers: readonly number[],
): Pick<Centered, "numbers" | "middle"> {
  const sum = new Vector3();
  for (let i = 0; i < numbers.length; i += PER_MARK) {
    sum.add(new Vector3().fromArray(numbers, i));
  }
  const middle = sum.multiplyScalar(PER_MARK / numbers.length).toArray();
  const by = (k: number): number => (k < 3 ? (middle[k] as number) : 0);
  return { numbers: numbers.map((x, i) => x - by(i % PER_MARK)), middle };
}

const things = new Map<string, readonly Centered[]>();
/** A thing in pieces, as its key and variant alone make it. */
function piecesOf(
  key: string,
  variant: number,
  paintIt: PaintsThing,
  parts: Parts,
): readonly Centered[] {
  const id = `${key}|${variant}`;
  const had = things.get(id);
  if (had !== undefined) return had;
  const paint = new Paint(parts);
  paintIt(paint, drawsFrom(hashOf(id)), variant);
  const pieces = PLACED_BAGS.flatMap((bag) => {
    const { numbers } = paint.bags[bag];
    if (numbers.length === 0) return [];
    return split(numbers, 1).map((own) => ({ bag, ...centered(own) }));
  }).map((piece, i, all) => ({
    ...piece,
    key: `landmark ${key}${all.length > 1 ? ` ${i}` : ""}`,
  }));
  things.set(id, pieces);
  return pieces;
}

const spin = (axis: Vec3, angle: number): Quaternion =>
  new Quaternion().setFromAxisAngle(new Vector3(...axis), angle);

/** How a thing turns away from a double of itself close by. */
export const ASIDE = {
  /** For what stands. */
  stands: spin(UP, 0.35),
  /** For what lies on a wall. */
  lies: spin(OUT, 0.35),
  /** Wood has a grain, so a piece of it can only be turned end for end, or as little as nobody sees. */
  grain: spin(OUT, Math.PI - 0.08),
} as const;

/** Turns the z of a part to `n` and its y as near to `up` as it goes, and then rolls it. */
export function facing(n: Vec3, roll: number, up?: Vec3): Quaternion {
  const usual: Vec3 = Math.abs(n[1]) > 0.95 ? [0, 0, -1] : UP;
  const z = new Vector3(...n);
  const x = new Vector3().crossVectors(new Vector3(...(up ?? usual)), z);
  x.normalize();
  const basis = new Matrix4().makeBasis(x, new Vector3().crossVectors(z, x), z);
  return new Quaternion()
    .setFromRotationMatrix(basis)
    .multiply(spin(OUT, roll));
}

type Look = Pick<Place, "tone" | "light" | "own">;

export interface Put extends Look {
  readonly p: Vec3;
  readonly turn?: Quaternion | number;
  readonly aside?: Quaternion;
  /** Scales the places of its marks, and the marks themselves where `mark` is left out. */
  readonly size?: number;
  readonly mark?: number;
  readonly full?: number;
  /** The ramp of its tinted marks, in every bag or in each. A bag that is left out of them is left out of the thing. */
  readonly rows: number | Readonly<Partial<Record<Bag, number | undefined>>>;
}

const PUT = { turn: 0, aside: ASIDE.stands, size: 1, full: 1 } as const;

/** Where a variant stands already. */
interface Standing {
  readonly p: Vector3;
  readonly turn: Quaternion;
}

const isDouble = (a: Standing, b: Standing): boolean =>
  a.p.distanceToSquared(b.p) < 1.2 && a.turn.angleTo(b.turn) < 0.15;

const turnBy = (turn: Quaternion | number): Quaternion =>
  typeof turn === "number" ? spin(UP, turn) : turn.clone();

/** Puts plants among the uses that wait, and not straight into the paint. */
class WaitingPlanter extends Planter {
  readonly #uses: Use[];

  constructor(paint: Paint, uses: Use[]) {
    super(paint);
    this.#uses = uses;
  }

  protected override put({ key, variant, strokes, at }: Sown): void {
    const numbers = plan(`numbers:${key}`, variant, () => {
      const marks = new Marks();
      for (const stroke of strokes) marks.add(stroke);
      return marks.numbers;
    });
    const piece = { key, bag: at.bag, numbers };
    this.#uses.push(new Use(this.paint, piece, variant, at));
  }
}

export class Cover {
  readonly uses: Use[] = [];
  readonly #parts: Parts;
  readonly #start: number;
  /** Which variant of each thing comes next, and where each variant stands. */
  readonly #turns = new Map<string, number>();
  readonly #standing = new Map<string, Standing[]>();

  constructor(start: number, parts: Parts) {
    this.#start = start;
    this.#parts = parts;
  }

  /** Gives a planter for a paint, whose plants wait here for the budget. */
  planter(paint: Paint): Planter {
    return new WaitingPlanter(paint, this.uses);
  }

  /** Hands out the variants of a key in turn, from a start of its own, so nothing stands beside its double. */
  next(key: string, of: number): number {
    const n = this.#turns.get(key) ?? Math.floor(this.#start * of);
    this.#turns.set(key, n + 1);
    return (n * (of > 16 ? 37 : 5)) % of;
  }

  /** Turns a thing aside until it is unlike every double of it close by. */
  #turned(
    id: string,
    p: Vec3,
    first: Quaternion,
    aside: Quaternion,
  ): Quaternion {
    const own = { p: new Vector3(...p), turn: first };
    const doubles = this.#standing.get(id) ?? [];
    for (let i = 0; i < 6; i++) {
      if (!doubles.some((o) => isDouble(o, own))) break;
      own.turn.multiply(aside);
    }
    doubles.push(own);
    this.#standing.set(id, doubles);
    return own.turn;
  }

  place(
    paint: Paint,
    key: string,
    variant: number,
    paintIt: PaintsThing,
    asked: Put,
  ): void {
    const { p, turn, aside, size, full, rows } = { ...PUT, ...asked };
    const { mark = size } = asked;
    if (full <= 0.02) return;
    const id = `${key}|${variant}`;
    const q = this.#turned(id, p, turnBy(turn), aside);
    for (const piece of piecesOf(key, variant, paintIt, this.#parts)) {
      const row = typeof rows === "number" ? rows : rows[piece.bag];
      if (row === undefined) continue;
      const middle = new Vector3(...scale(piece.middle, size));
      const at: Place = {
        ...lookOf(asked),
        bag: piece.bag,
        row,
        p: add(middle.applyQuaternion(q).toArray(), p),
        turn: q.toArray(),
        size,
        mark,
        full,
      };
      this.uses.push(new Use(paint, piece, variant, at));
    }
  }

  /** Writes everything that waits and still shows into its paints. */
  settle(): void {
    for (const use of this.uses) if (use.shown > 0) use.settle();
  }
}

const lookOf = ({ tone, light, own }: Look): Look => ({
  ...(tone === undefined ? {} : { tone }),
  ...(light === undefined ? {} : { light }),
  ...(own === undefined ? {} : { own }),
});

/** The one of a few sizes whose share is nearest to one, by its logarithm. */
export function nearest(
  of: readonly [number, ...number[]],
  shareOf: (size: number) => number,
): number {
  const off = (size: number): number => Math.abs(Math.log(shareOf(size)));
  return of.reduce((a, b) => (off(b) < off(a) ? b : a), of[0]);
}

/** Nearer to the middle more often than not, from -1 to 1. */
export const bell = (draw: Draw): number => draw() + draw() - 1;

/** The square of how far apart two places are. */
export const squared = (a: Vec3, b: Vec3): number => {
  const by = sub(a, b);
  return dot(by, by);
};
