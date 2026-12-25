// How a plant is put together from shared parts. A plan is what one variant of a
// part looks like. It is made once, from its key and variant alone, and a flower
// head and its stem are two bags of one plan put down by one placement, so they
// can never come apart.

import {
  type Vec3,
  add,
  cross,
  dot,
  drawsFrom,
  scale,
  sub,
} from "@gaia/numbers";
import { ACROSS, type Draw } from "../beds/chance.ts";
import type { Mark } from "../paint/marks.ts";
import {
  MOST,
  type Paint,
  type Place,
  hashOf,
  rankOf,
} from "../paint/paint.ts";
import type { Turn } from "../paint/turns.ts";
import { Matrix4, Quaternion, Vector3 } from "../three.ts";

/** A mark of a plan. */
export interface Stroke extends Mark {
  /** Whether it is among the first to take a second ramp. */
  readonly near?: boolean;
}

/** Whatever takes marks: a bag of a paint, or a list of strokes for a plan. */
export interface Taker {
  add(mark: Stroke): void;
}

/** Strokes gathered for a plan. */
export class Strokes implements Taker {
  readonly all: Stroke[] = [];

  add(mark: Stroke): void {
    this.all.push(mark);
  }
}

/** The bags most plants are painted in. Those of a paint fit too, so one painter can paint into either. */
export interface Bags {
  readonly leaves: Taker;
  readonly bloom: Taker;
  readonly grass: Taker;
}
export type Sheet = Readonly<Record<keyof Bags, Strokes>>;

export const sheet = (): Sheet => ({
  leaves: new Strokes(),
  bloom: new Strokes(),
  grass: new Strokes(),
});

/** Marks in a plan keep their true normal. This placement turns them all across the sun by as much as `calm(n, k)` would each. */
export const lit = (
  k: number,
): { readonly light: Vec3; readonly own: number } => ({
  light: ACROSS,
  own: k / (k + 0.85),
});

const plans = new Map<string, unknown>();
/** What a variant of a plan looks like. The key must say all that `make` depends on, because it is made once for all who ask. */
export function plan<T>(
  key: string,
  variant: number,
  make: (draw: Draw, variant: number) => T,
): T {
  const id = `${key}|${variant}`;
  if (!plans.has(id)) {
    plans.set(id, make(drawsFrom(hashOf(id) % 2147483647), variant));
  }
  return plans.get(id) as T;
}

/** A mark takes the second ramp of its part while this is under the part's `share`. */
const turnOf = (i: number): number => (i * 0.7548776662 + 0.25) % 1;

const orders = {
  /** The order in which a fuller and fuller part shows its marks. */
  shown: { by: rankOf, known: new Map<number, readonly number[]>() },
  /** The order in which they turn to the second ramp. */
  turned: { by: turnOf, known: new Map<number, readonly number[]>() },
} as const;

function orderOf(count: number, which: keyof typeof orders): readonly number[] {
  const { by, known } = orders[which];
  const had = known.get(count);
  if (had !== undefined) return had;
  const order = Array.from({ length: count }, (_, i) => i).toSorted(
    (a, b) => by(a) - by(b),
  );
  known.set(count, order);
  return order;
}

/** The share that turns exactly `many` of `count` marks. */
export function shareOf(many: number, count: number): number {
  if (many <= 0) return 0;
  if (many >= count) return 1;
  const order = orderOf(count, "turned");
  const at = (i: number): number => turnOf(order[i] as number);
  return (at(many - 1) + at(many)) / 2;
}

/** Orders strokes so that the first of a plan are the last to go, and those marked `near` are the ones a second ramp takes. */
function laid(strokes: readonly Stroke[]): readonly Stroke[] {
  const count = strokes.length;
  const out: (Stroke | undefined)[] = Array.from({ length: count });
  const turned = orderOf(count, "turned");
  for (const [i, stroke] of strokes.filter((s) => s.near).entries()) {
    out[turned[i] as number] = stroke;
  }
  const free = orderOf(count, "shown").filter((i) => out[i] === undefined);
  for (const [i, stroke] of strokes.filter((s) => !s.near).entries()) {
    out[free[i] as number] = stroke;
  }
  return out as Stroke[];
}

/** The marks of a plan at the place they are to stand. */
export interface Sown {
  readonly key: string;
  readonly variant: number;
  readonly strokes: readonly Stroke[];
  readonly at: Place;
}

/** A variant that stands somewhere, and the way it is turned if that matters. */
interface Standing {
  readonly p: Vec3;
  readonly turn: Turn | undefined;
}

const quaternion = (turn: Turn): Quaternion => new Quaternion(...turn);

/** How unlike a variant looks to its twins about it: endless if it has none. */
function unlikeness(
  twins: readonly Standing[],
  turn: Turn | undefined,
): number {
  if (twins.length === 0) return Infinity;
  if (turn === undefined) return 0;
  const own = quaternion(turn);
  return Math.min(
    ...twins.map((twin) => quaternion(twin.turn as Turn).angleTo(own)),
  );
}

/** Puts plans down on a paint, and remembers which variants stand where, so that no two neighbors are the same. */
export class Planter {
  readonly paint: Paint;
  readonly #standing = new Map<string, Standing[]>();

  constructor(paint: Paint) {
    this.paint = paint;
  }

  /** Puts down the strokes of a plan. A list longer than one part may hold becomes several, laid through each other. */
  sow(
    key: string,
    variant: number,
    strokes: readonly Stroke[],
    at: Place,
  ): void {
    const many = Math.ceil(strokes.length / MOST);
    for (let c = 0; c < many; c++) {
      const id = c > 0 ? `${key}/${c}` : key;
      const own = plan(`laid:${id}`, variant, () =>
        laid(strokes.filter((_, i) => i % many === c)),
      );
      this.put({ key: id, variant, strokes: own, at });
    }
  }

  protected put({ key, variant, strokes, at }: Sown): void {
    this.paint.part(
      key,
      variant,
      (marks) => {
        for (const stroke of strokes) marks.add(stroke);
      },
      at,
    );
  }

  /** One of `few` variants, and not one that already stands within `apart` meters. Where all of them do, the one that is turned most unlike its twin. */
  unlike(
    key: string,
    p: Vec3,
    few: readonly number[],
    draw: Draw,
    apart: number,
    turn?: Turn,
  ): number {
    const start = Math.trunc(draw() * few.length);
    let variant = few[start] as number;
    let best = -1;
    for (let i = 0; i < few.length && best < Infinity; i++) {
      const other = few[(start + i) % few.length] as number;
      const twins = (this.#standing.get(`${key}|${other}`) ?? []).filter(
        (twin) => {
          const by = sub(twin.p, p);
          return dot(by, by) < apart * apart;
        },
      );
      const far = unlikeness(twins, turn);
      if (far <= best) continue;
      variant = other;
      best = far;
    }
    const id = `${key}|${variant}`;
    const had = this.#standing.get(id);
    if (had === undefined) this.#standing.set(id, [{ p, turn }]);
    else had.push({ p, turn });
    return variant;
  }
}

/** The places in a list of the `many` numbers nearest to `x`, the nearest first. */
export const nearestFew = (
  all: readonly number[],
  x: number,
  many: number,
): number[] =>
  all
    .map((_, i) => i)
    .toSorted(
      (a, b) =>
        Math.abs((all[a] as number) - x) - Math.abs((all[b] as number) - x),
    )
    .slice(0, many);

/** The place in a list of the number nearest to `x`. */
export const nearest = (all: readonly number[], x: number): number =>
  nearestFew(all, x, 1)[0] as number;

/** `n` numbers one after another. */
export const run = (from: number, n: number): number[] =>
  Array.from({ length: n }, (_, i) => from + i);

const asTurn = ({ x, y, z, w }: Quaternion): Turn => [x, y, z, w];

/** A yaw so that a part's x points along the angle `a`, after it is leaned over by `tilt` toward its x. */
export function yawed(a: number, tilt = 0): Turn {
  const yaw = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -a);
  if (tilt === 0) return asTurn(yaw);
  const lean = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), -tilt);
  return asTurn(yaw.multiply(lean));
}

/** How many of `count` marks a part shows. */
export function standing(count: number, full = 1): number {
  let sum = 0;
  for (let i = 0; i < count; i++) if (rankOf(i) < full) sum++;
  return sum;
}

/** The `many` variants that face nearest to `d`. */
export function facing(ways: readonly Vec3[], d: Vec3, many: number): number[] {
  const best: (readonly [to: number, i: number])[] = [];
  for (const [i, way] of ways.entries()) {
    const to = dot(way, d);
    const last = best.at(-1);
    if (last !== undefined && best.length === many && to <= last[0]) continue;
    let at = best.length;
    while (at > 0 && (best[at - 1] as (typeof best)[number])[0] < to) at--;
    best.splice(at, 0, [to, i]);
    if (best.length > many) best.pop();
  }
  return best.map(([, i]) => i);
}

/** `n` ways spread evenly from straight up down to the height `low`. */
export const fanned = (n: number, low: number): readonly Vec3[] =>
  Array.from({ length: n }, (_, i): Vec3 => {
    const y = 1 - ((1 - low) * (i + 0.5)) / n;
    const q = Math.sqrt(1 - y * y);
    return [Math.cos(i * 2.39996) * q, y, Math.sin(i * 2.39996) * q];
  });

/** The turn that takes y to `d` and z to `side`, which stands at a right angle to it. */
export function framed(d: Vec3, side: Vec3): Turn {
  const [x, y, z] = [cross(d, side), d, side].map((v) => new Vector3(...v)) as [
    Vector3,
    Vector3,
    Vector3,
  ];
  const basis = new Matrix4().makeBasis(x, y, z);
  return asTurn(new Quaternion().setFromRotationMatrix(basis));
}

/** The turn that takes one way to another. */
export const between = (from: Vec3, to: Vec3): Turn =>
  asTurn(
    new Quaternion().setFromUnitVectors(
      new Vector3(...from),
      new Vector3(...to),
    ),
  );

/** A turn after another. */
export const after = (second: Turn, first: Turn): Turn =>
  asTurn(quaternion(second).multiply(quaternion(first)));

export const turned = (a: Vec3, turn: Turn): Vec3 =>
  new Vector3(...a).applyQuaternion(quaternion(turn)).toArray();

/** Where a point of a plan stands once it is placed. */
export const placedAt = (
  q: Vec3,
  {
    p,
    turn,
    size,
  }: { readonly p: Vec3; readonly turn: Turn; readonly size: number },
): Vec3 => add(turned(scale(q, size), turn), p);

/** The turn that leans whatever it is put before by `tilt` toward the angle `a`. */
export const leaned = (a: number, tilt: number): Turn =>
  asTurn(
    new Quaternion().setFromAxisAngle(
      new Vector3(Math.sin(a), 0, -Math.cos(a)),
      tilt,
    ),
  );
