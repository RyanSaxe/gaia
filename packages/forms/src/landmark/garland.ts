// Leaves that crowd along a line, lit on top, with strands that hang from it on stems
// of their own. Where somebody looks after them roses open among them.

import {
  TAU,
  type Vec3,
  add,
  drawsFrom,
  fbm,
  lerp,
  mix,
  oneOf,
  smooth,
  sub,
} from "@gaia/numbers";
import { type Draw, UP, gapOf, strayed, wobble } from "../beds/chance.ts";
import { R } from "../paint/light.ts";
import { MARK, type Marks } from "../paint/marks.ts";
import { TINT } from "../paint/paint.ts";
import { normalized } from "../paint/turns.ts";
import { type PaintsThing, bell, nearest } from "./cover.ts";
import type { Site } from "./site.ts";

const FOLIAGE = [MARK.birch, MARK.leaves, MARK.ragged, MARK.leaves] as const;
const anyWay = (draw: Draw): Vec3 =>
  normalized([draw() - 0.5, draw() - 0.5, draw() - 0.5]);

/** Which green a leaf takes: mossy now and then, and dark where it lies low. */
function greenOf(draw: Draw, up: number): number {
  if (draw() < 0.16) return R.moss;
  return draw() < 0.2 + (1 - up) * 0.5 ? R.deep : TINT;
}

const TUFT = 28;
/** Leaves along a line that runs in x, one unit wide and `long` units to each side, with light gathered on top. */
const tuft =
  (long: number): PaintsThing =>
  ({ bags: { leaves } }, draw) => {
    for (let i = 0; i < TUFT; i++) {
      const up = draw();
      const size = 0.075 * (0.65 + 0.7 * draw());
      leaves.add({
        p: [bell(draw) * long, (up - 0.35) * 0.9, draw() - 0.5],
        n: anyWay(draw),
        dir: [draw() - 0.5, draw() - 0.9, draw() - 0.5],
        w: size,
        h: size * 0.85,
        mark: oneOf(FOLIAGE, draw),
        row: greenOf(draw, up),
        tone: lerp(-0.12, 0.09, up),
        face: 0.5,
        lift: 0.03,
        seed: draw(),
        flex: 0.012,
      });
    }
  };

const STEP = 0.081;
/** How many steps a strand may have. */
const STRANDS = [3, 6, 10, 16, 26] as const;

/** The leaves about one step of a strand, smaller and fewer toward its end. */
function strandLeaves(leaves: Marks, draw: Draw, at: Vec3, f: number): void {
  for (let i = 0; i < (f < 0.5 ? 3 : 2); i++) {
    const up = draw() * (0.8 - 0.6 * f);
    const size = 0.075 * (0.65 + 0.7 * draw()) * (1.15 - 0.45 * f);
    const k = 0.075 * 2.2 * (1.15 - f);
    leaves.add({
      p: add(at, strayed(draw, k, STEP, k)),
      n: anyWay(draw),
      dir: [draw() - 0.5, draw() - 0.9, draw() - 0.5],
      w: size,
      h: size * 0.85,
      mark: oneOf(FOLIAGE, draw),
      row: greenOf(draw, up),
      tone: lerp(-0.12, 0.09, up) - 0.06 * f,
      ao: 1 - f * 0.3,
      face: 0.5,
      lift: 0.03,
      seed: draw(),
      flex: 0.012,
    });
  }
}

/** A strand of `steps` steps that hangs from the origin on a stem of its own. */
const strand =
  (steps: number): PaintsThing =>
  ({ bags: { leaves } }, draw) => {
    const sway = draw() * 9;
    let last: Vec3 = [0, 0, 0];
    for (let j = 1; j <= steps; j++) {
      const y = j * STEP;
      const f = j / (steps + 0.5);
      const at: Vec3 = [
        0.07 * Math.sin(y * 3 + sway) * f,
        -y,
        0.05 * Math.cos(y * 2.3 + sway) * f,
      ];
      leaves.add({
        p: mix(last, at, 0.5),
        n: UP,
        dir: normalized(sub(at, last)),
        w: STEP * 0.75,
        h: 0.011,
        mark: MARK.streak,
        row: R.deep,
        tone: -0.12,
        face: 0.7,
        lift: 0.01,
        seed: draw(),
        flex: 0.012,
      });
      strandLeaves(leaves, draw, at, f);
      last = at;
    }
  };

interface Garland {
  /** How thick its leaves stand, how wide it is and how far strands hang from it, in meters. */
  readonly per?: number;
  readonly wide?: number;
  readonly drop?: number;
  /** How large a leaf is. */
  readonly size?: number;
  /** How much of the line stays bare. */
  readonly bare?: number;
  readonly row?: number;
  /** Where in its pattern it thins. Garlands that go on from one another share it. */
  readonly drift?: number;
}

const GARLAND = {
  per: 120,
  wide: 0.2,
  drop: 0.35,
  size: 0.075,
  bare: 0.35,
  row: R.ivy,
} as const;
const OUTWARD: Vec3 = [-0.2, 0.7, 0.5];
const LIGHT = { light: normalized(OUTWARD), own: 0.3 };

/** A line of points that one can go along, in meters. */
class Path {
  readonly long: number;
  readonly #points: readonly Vec3[];
  readonly #ends = [0];

  constructor(points: readonly Vec3[]) {
    this.#points = points;
    let long = 0;
    for (let i = 1; i < points.length; i++) {
      long += gapOf(points[i - 1] as Vec3, points[i] as Vec3);
      this.#ends.push(long);
    }
    this.long = long;
  }

  at(u: number): readonly [p: Vec3, way: Vec3] {
    const ends = this.#ends;
    const last = ends.length - 1;
    let i = 1;
    while (i < last && (ends[i] as number) < u) i++;
    const from = ends[i - 1] as number;
    const k = (u - from) / Math.max(1e-6, (ends[i] as number) - from);
    const [a, b] = [this.#points[i - 1] as Vec3, this.#points[i] as Vec3];
    return [mix(a, b, k), sub(b, a)];
  }
}

class Hanging {
  readonly #site: Site;
  readonly #how: Required<Garland>;
  readonly #seed: number;
  readonly #draw: Draw;
  readonly #path: Path;

  constructor(
    site: Site,
    points: readonly Vec3[],
    seed: number,
    asked: Garland,
  ) {
    this.#site = site;
    this.#how = { ...GARLAND, drift: seed, ...asked };
    this.#seed = seed;
    this.#draw = drawsFrom(seed);
    this.#path = new Path(points);
  }

  #thinAt([x, y, z]: Vec3): number {
    return fbm((x + z * 0.9) * 0.8 + this.#how.drift, y * 0.8 + z * 0.3, 2);
  }

  /** The leaves along the line itself. */
  crowd(): void {
    const { per, wide, bare, drop } = this.#how;
    const draw = this.#draw;
    const long = per * 0.62 * wide > TUFT * 0.6 ? 1 : 3;
    const count = Math.max(1, Math.round(this.#path.long / (long * wide)));
    const step = this.#path.long / count;
    for (let i = 0; i < count; i++) {
      const [on, way] = this.#path.at((i + 0.5 + wobble(draw, 0.3)) * step);
      const thin = this.#thinAt(on);
      const lush = smooth(bare, bare + 0.16, thin);
      const leaves = per * 0.62 * step * lush;
      const p = add(on, [0, -(0.06 * Math.min(1, drop)), 0]);
      for (let want = leaves / TUFT; want > 0.03; want -= 1) {
        this.#tuft(long, p, way, Math.min(1, want), thin);
      }
      if (this.#site.isTended && this.#how.row === R.ivy) {
        for (let c = 0; c < leaves; c++) this.#roses(i, step);
      }
    }
  }

  #tuft(long: 1 | 3, p: Vec3, way: Vec3, full: number, thin: number): void {
    const { wide, size, row } = this.#how;
    const draw = this.#draw;
    const { cover, paint } = this.#site;
    const key = `tuft ${long}`;
    cover.place(paint, key, cover.next(key, 96), tuft(long), {
      p,
      turn:
        -Math.atan2(way[2], way[0]) +
        (draw() < 0.5 ? Math.PI : 0) +
        wobble(draw, 0.3),
      size: wide,
      mark: size / 0.075,
      full,
      rows: row,
      tone: (thin - 0.5) * 0.2,
      ...LIGHT,
    });
  }

  /** Two roses, if any open there. They come in drifts. */
  #roses(i: number, step: number): void {
    const { paint, isThriving, rose } = this.#site;
    const { wide, size } = this.#how;
    const draw = this.#draw;
    const [on] = this.#path.at((i + draw()) * step);
    const drift = fbm((on[0] + on[2]) / 1.4 + this.#seed * 3, on[1], 2);
    const share = (isThriving ? 0.32 : 0.12) * smooth(0.5, 0.62, drift);
    if (draw() > share) return;
    const p = add(on, [
      wobble(draw, wide),
      (draw() - 0.35) * wide,
      wobble(draw, wide),
    ]);
    const [x, y, z] = OUTWARD;
    for (let k = 0; k < 2; k++) {
      paint.bags.bloom.add({
        p: add(p, [
          wobble(draw, 0.16) + x * 0.05,
          0.05 + 0.08 * draw(),
          wobble(draw, 0.16) + z * 0.05,
        ]),
        n: normalized([x + wobble(draw, 0.4), y, z + wobble(draw, 0.4)]),
        dir: [draw() - 0.5, draw() - 0.5, draw() - 0.5],
        w: size * (0.4 + 0.2 * draw()),
        h: size * 0.42,
        mark: MARK.petal,
        row: rose,
        tone: -0.04 + wobble(draw, 0.14),
        face: 0.6,
        lift: 0.03,
        seed: draw(),
        flex: 0.01,
      });
    }
  }

  strands(): void {
    const { per, wide, drop, bare, size, row } = this.#how;
    const draw = this.#draw;
    const { cover, paint } = this.#site;
    const { long } = this.#path;
    for (let c = 0; c < long * Math.min(15, per * 0.1); c++) {
      const [on] = this.#path.at(draw() * long);
      const thin = this.#thinAt(on);
      const lush = 1.5 * smooth(bare, 0.75, thin) * (0.35 + 0.65 * draw());
      const hang = drop * (0.25 + lush);
      if (thin < bare + 0.07 + 0.06 * draw()) continue;
      const p = add(on, [
        wobble(draw, wide) * 0.8,
        0,
        wobble(draw, wide) * 0.8,
      ]);
      const own = (0.055 + size * 0.35) / STEP;
      const steps = hang / (own * STEP);
      if (steps < 1) continue;
      const form = nearest(STRANDS, (n) => n / steps);
      const key = `strand ${form}`;
      cover.place(paint, key, cover.next(key, 48), strand(form), {
        p,
        turn: draw() * TAU,
        size: hang / (form * STEP),
        mark: size / 0.075,
        rows: row,
        tone: (thin - 0.5) * 0.2,
        ...LIGHT,
      });
    }
  }
}

export function garland(
  site: Site,
  points: readonly Vec3[],
  seed: number,
  asked: Garland,
): void {
  if (points.length < 2) return;
  const hanging = new Hanging(site, points, seed, asked);
  hanging.crowd();
  if ((asked.drop ?? GARLAND.drop) >= 0.2) hanging.strands();
}
