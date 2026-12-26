// A square of ground while things are planted on it. Where a plant stands and what it
// is follow from its own place in the world alone, never from the square that asks.

import {
  type Paint,
  type Planter,
  R,
  type Turn,
  normalized,
  tipped,
} from "@gaia/forms";
import { type Vec3, clamp, totalOf } from "@gaia/numbers";
import type { Draw } from "../../relief/stones.ts";
import { COVERS, MANNERS, type Manner, type Row } from "../covers.ts";
import { type Square, dice, eachPlot, isIn, scattered } from "../dice.ts";
import { levelOf } from "../even.ts";
import { type Field, type Spot, byCare } from "../field.ts";
import { type At, ROUND, lookAt } from "../plants/put.ts";
import { type Earth, earthAt } from "../skin.ts";
import type { Ways } from "../ways/ways.ts";

/** A place where something may stand, read once for all that grows there. */
export interface Stand {
  readonly s: Spot;
  readonly e: Earth;
  /** 0 to 1 how far the ground is kept short or thinned here. */
  readonly low: number;
}

type Sown = "seeds" | "weeds" | "ferns" | "moss" | "heather" | "rushes";

/** How a part lies on the land. */
interface Lying extends At {
  readonly turn: Turn;
  readonly tone: number;
  readonly sag: number;
}

/** One kind of plant that is thrown over the ground. */
interface Throw {
  readonly of: Sown;
  /** Meters across a plot, which holds one at the most. */
  readonly gap: number;
  readonly salt: number;
  /** How worn a place it still stands in. */
  readonly bare: number;
  /** How much a place favors it, and the most that any does. */
  readonly favor: (g: Stand) => number;
  readonly most: number;
}

export const mannerOf = (s: Spot): Manner => MANNERS[s.cover];

/** The most of a kind that any ground bears. */
export const peakOf = (of: Sown | "stones"): number =>
  Math.max(...COVERS.flatMap((cover) => MANNERS[cover][of]));

export const meanOf = (all: readonly number[]): number =>
  totalOf(all) / all.length;

/** Any turn round. */
export const spin = (draw: Draw): number => draw() * ROUND;
/** Grass keeps the way the wind combs it, so it is turned by a little only. */
export const comb = (draw: Draw): number => (draw() - 0.5) * 0.8;

/** A look for a plant that was sown one to a gap, never the look of a plant beside it. */
export const lookOf = (
  { x, z }: Spot,
  gap: number,
  many: number,
  draw: Draw,
): number => lookAt(Math.floor(x / gap), Math.floor(z / gap), many, draw);

/** Visits the middle of a plot, with dice of its own and its place among the plots. */
type VisitPlot = (
  x: number,
  z: number,
  draw: Draw,
  i: number,
  j: number,
) => void;

export class Plot {
  readonly paint: Paint;
  readonly planter: Planter;
  readonly field: Field;
  readonly ways: Ways;
  readonly q: Square;
  readonly seed: number;

  constructor(paint: Paint, planter: Planter, ways: Ways, q: Square) {
    this.paint = paint;
    this.planter = planter;
    this.ways = ways;
    this.field = ways.field;
    this.q = q;
    this.seed = ways.field.ground.seed;
  }

  /** The place there, if anything may stand on it. `most` is how worn it may be. */
  stand(x: number, z: number, most = 0.12): Stand | undefined {
    if (this.ways.taken(x, z) > most) return undefined;
    const s = this.field.spot(x, z);
    if (s.closed > 0.5) return undefined;
    const low = clamp(Math.max(s.mown, 0.7 * s.shade, 1.4 * s.rock));
    return { s, e: earthAt(s), low };
  }

  /** Throws one kind of plant over the square. */
  sow(
    { of, gap, salt, bare, favor, most }: Throw,
    visit: (g: Stand, draw: Draw) => void,
  ): void {
    const share = gap * gap;
    const bound = peakOf(of) * share * most;
    scattered(this.q, this.seed, gap, salt, (x, z, draw) => {
      const roll = draw();
      if (roll >= bound) return;
      const g = this.stand(x, z, bare);
      if (g === undefined) return;
      const many = byCare(mannerOf(g.s)[of], g.s.quality) * share * favor(g);
      if (roll < many) visit(g, draw);
    });
  }

  /** Visits every plot of `gap` meters whose middle lies in the square. */
  plots(gap: number, salt: number, visit: VisitPlot): void {
    eachPlot(this.q, 0, gap, (i, j) => {
      const x = (i + 0.5) * gap;
      const z = (j + 0.5) * gap;
      if (isIn(this.q, x, z)) visit(x, z, dice(this.seed, i, j, salt), i, j);
    });
  }

  /** How a part lies on the land: tipped with it, bent as it bends over `reach` meters, turned by `yaw`, and lit as the painted ground is. */
  lying(
    s: Pick<Spot, "x" | "z" | "n" | "lifts">,
    reach: number,
    yaw: number,
    tone: number,
    row?: Row,
  ): Lying {
    const { height } = this.field.ground;
    const { x, z } = s;
    const y = height(x, z);
    const a = height(x + reach, z);
    const b = height(x - reach, z);
    const c = height(x, z + reach);
    const d = height(x, z - reach);
    const up: Vec3 = normalized([
      (b - a) / (2 * reach),
      1,
      (d - c) / (2 * reach),
    ]);
    return {
      p: [x, y, z],
      turn: tipped(up, yaw),
      light: s.n,
      sag: (y - (a + b + c + d) / 4) / (reach * reach),
      ...(row === undefined
        ? { tone }
        : { tone: tone + levelOf(s, row), row: R[row] }),
    };
  }
}
