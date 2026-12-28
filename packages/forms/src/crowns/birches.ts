// Birches grow as a small family from one foot: stems that lean apart, one
// thick, one thin and bent, fine drooping twigs, and airy sprays of young leaves
// that hang before the stems with sky between.

import {
  TAU,
  type Vec3,
  add,
  along,
  drawsFrom,
  lerp,
  mix,
  oneOf,
  scale,
} from "@gaia/numbers";
import type { Ground, Spot } from "../beds/plot.ts";
import { type Line, curve, pointOn } from "../lines.ts";
import { R, SUN } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { Paint, type Parts } from "../paint/paint.ts";
import { normalized } from "../paint/turns.ts";
import { foliage } from "./foliage.ts";
import { type Lobe, middleOf } from "./lobes.ts";
import { birchBark, boughOf, leaving, shadedAway } from "./wood.ts";

export interface Birches extends Spot {
  readonly h: number;
  /** How many stems it has. Left out, the seed decides. */
  readonly stems?: number;
  readonly leaves: number;
  /** Whether it is only ever seen from across a yard. */
  readonly isFar?: boolean;
}

/** One stem of the family. */
interface Stem {
  readonly line: Line;
  /** The height of the ground it stands on. */
  readonly y: number;
  readonly stout: number;
  readonly high: number;
  /** How thick it is at its foot. */
  readonly foot: number;
  /** The way it leans, as an angle. */
  readonly a: number;
  readonly isThin: boolean;
}

/** Leaves of a birch one stands before, and of one across a yard. */
const NEAR = {
  tone: 0.12,
  form: 1.05,
  size: 0.05,
  spray: 0.26,
  per: 30,
  air: 0.33,
  loose: 0.12,
  droop: 0.7,
  broad: 0.05,
  fill: 0.03,
  flex: 0.035,
} as const;
const FAR = {
  tone: 0.17,
  form: 0.6,
  size: 0.1,
  spray: 0.36,
  per: 20,
  air: 0.2,
  loose: 0.1,
  droop: 0.6,
  broad: 0.1,
} as const;

class Family {
  readonly paint: Paint;
  readonly #lobes: Lobe[] = [];
  readonly #nodes: Vec3[] = [];
  readonly #draw: () => number;
  readonly #ground: Ground;
  readonly #seed: number;
  readonly #asked: Birches;
  readonly #count: number;
  readonly #isNear: boolean;

  constructor(seed: number, ground: Ground, asked: Birches, parts: Parts) {
    this.paint = new Paint(parts);
    this.#draw = drawsFrom(seed);
    this.#seed = seed;
    this.#ground = ground;
    this.#asked = asked;
    this.#count = asked.stems ?? 2 + Math.trunc(this.#draw() * 3);
    this.#isNear = asked.isFar !== true;
  }

  grown(): Paint {
    const first = this.#draw() * TAU;
    for (let i = 0; i < this.#count; i++) {
      const stem = this.#stem(i, first);
      const arms = this.#isNear ? 10 : 7;
      const at = Array.from({ length: arms }, (_, k) =>
        lerp(stem.isThin ? 0.42 : 0.33, 0.97, k / (arms - 1)),
      );
      this.#bole(i, stem, at);
      for (const [k, t] of at.entries()) this.#arm(stem, t, k);
    }
    this.#leaves();
    return this.paint;
  }

  /** How stout a stem is against the others. The first is the stout one, and the last of several is thin and bent. */
  #stoutness(i: number, isThin: boolean): number {
    if (i === 0) return 1.38;
    return isThin ? 0.56 : 0.78 + 0.3 * this.#draw();
  }

  #height(i: number, isThin: boolean): number {
    if (i === 0) return 1.04;
    return isThin ? 0.72 : 0.8 + 0.18 * this.#draw();
  }

  /** How far a stem leans, in degrees: from 4.5 for the stout one to 14 for the thin one, which bows out and turns up again. One that stands alone hardly leans. */
  #leaning(i: number, isThin: boolean): number {
    if (this.#count === 1) return 3;
    if (i === 0) return 4.5;
    return isThin ? 14 : lerp(7, 12, this.#draw());
  }

  #stem(i: number, first: number): Stem {
    const draw = this.#draw;
    const count = this.#count;
    const { x, z, h } = this.#asked;
    const isThin = count > 1 && i === count - 1;
    const stout = this.#stoutness(i, isThin);
    const a = first + (i * TAU) / count + (draw() - 0.5) * 0.8;
    const gap = count > 1 ? 0.17 + 0.16 * draw() : 0;
    const px = x + Math.cos(a) * gap;
    const pz = z + Math.sin(a) * gap;
    const y = this.#ground.height(px, pz);
    const high = h * this.#height(i, isThin);
    const lean = Math.tan(this.#leaning(i, isThin) * (Math.PI / 180)) * high;
    const foot = (this.#isNear ? 0.13 : 0.1) * Math.sqrt(high / 9) * stout;
    const bow = (isThin ? 0.05 : 0.018) * high * (draw() < 0.5 ? -1 : 1);
    const side: Vec3 = [-Math.sin(a), 0, Math.cos(a)];
    const points = [0, 0.22, 0.48, 0.74, 1].map((t) => {
      const o = lean * t ** (isThin ? 0.8 : 1.15);
      const by =
        bow * Math.sin(Math.PI * t * 1.35) + 0.05 * Math.sin(t * 9 + i * 2);
      return along(
        [px + Math.cos(a) * o, y - 0.15 + high * t, pz + Math.sin(a) * o],
        side,
        by,
      );
    });
    return { line: curve(points, 22), y, stout, high, foot, a, isThin };
  }

  #bole(
    i: number,
    { line, y, stout, foot }: Stem,
    at: readonly number[],
  ): void {
    const isNear = this.#isNear;
    const thick = (t: number, turn: number): number =>
      foot *
      (0.1 +
        0.9 * (1 - t) ** 0.8 +
        0.7 * Math.exp(-t * 26) * (0.75 + 0.25 * Math.cos(turn * 4 + i)));
    const bole = shadedAway(boughOf(line, thick, isNear ? 14 : 7));
    this.paint.wood.add(bole, R.white, -0.05);
    birchBark(this.paint, bole, {
      per: isNear ? 760 : 45,
      seed: this.#seed + i,
      foot: y,
      forks: at.map((t) => pointOn(line, t)[1]),
      size: isNear ? Math.sqrt(stout) : 1.7,
    });
  }

  #arm(stem: Stem, t: number, k: number): void {
    const draw = this.#draw;
    const isNear = this.#isNear;
    const { line, high, foot, a } = stem;
    const o =
      high *
      ((isNear ? 0.2 : 0.15) * (1.12 - t) ** 0.7 + 0.02) *
      (0.75 + 0.5 * draw());
    const b = k * 2.4 + a + draw() * 0.6;
    const c = add(pointOn(line, t), [
      Math.cos(b) * o,
      o * 0.5,
      Math.sin(b) * o,
    ]);
    const steps = isNear ? 14 : 7;
    const arm = leaving(draw, line, t, c, { sway: 0.06, steps });
    const thick = (u: number): number =>
      foot * (1 - t * 0.72) * 0.42 * (0.12 + 0.88 * (1 - u));
    this.paint.wood.add(
      boughOf(arm, thick, 6, { inside: 0.1 }),
      t > 0.72 ? R.bark : R.white,
      -0.13,
    );
    const w = high * (0.075 + 0.02 * draw());
    this.#nodes.push(...arm.slice(2));
    this.#lobes.push({ c, r: [w, w * 0.6, w], m: c });
    this.#twigs(arm, c, w, b);
    if (!isNear) return;
    this.#weeping(arm, b);
  }

  /** Twigs from an arm, each with a lobe of leaves at its end. */
  #twigs(arm: Line, c: Vec3, w: number, b: number): void {
    const draw = this.#draw;
    const isNear = this.#isNear;
    const count = isNear ? 4 : 3;
    for (let j = 0; j < count; j++) {
      const u = j * 1.7 + b;
      const end = add(c, [
        Math.cos(u) * w * 0.9,
        w * (0.35 * draw() - 0.5),
        Math.sin(u) * w * 0.9,
      ]);
      const how = { lift: 0.18, steps: isNear ? 6 : 4 };
      const twig = leaving(draw, arm, 0.5 + 0.12 * j, end, how);
      this.#nodes.push(...twig.slice(1));
      this.paint.wood.add(
        boughOf(twig, (v) => lerp(0.012, 0.004, v), isNear ? 4 : 3),
        R.bark,
        -0.06,
      );
      this.#lobes.push({ c: end, r: scale([w, w * 0.55, w], 0.55), m: c });
    }
  }

  /** Weeping sprays: a thread of a twig, with young leaves strung along it. */
  #weeping(arm: Line, b: number): void {
    const draw = this.#draw;
    for (let j = 0; j < 3; j++) {
      const u = b + (j - 1) * 0.9 + draw() * 0.4;
      const long = 0.4 + 0.6 * draw();
      const top = pointOn(arm, 0.6 + 0.2 * j);
      const low = add(top, [
        Math.cos(u) * 0.55 * long,
        -long,
        Math.sin(u) * 0.55 * long,
      ]);
      const bend = add(mix(top, low, 0.35), [
        Math.cos(u) * 0.14,
        0.14 * long,
        Math.sin(u) * 0.14,
      ]);
      const line = curve([top, bend, low], 7);
      this.#nodes.push(...line.slice(1));
      this.paint.wood.add(
        boughOf(line, (v) => lerp(0.007, 0.002, v), 3),
        R.bark,
        0.06,
      );
      for (let m = 0; m < 24; m++) this.#youngLeaf(line, m);
    }
  }

  #youngLeaf(line: Line, m: number): void {
    const draw = this.#draw;
    const s = 0.042 * (0.75 + 0.5 * draw());
    this.paint.bags.canopy.add({
      p: add(pointOn(line, 0.1 + 0.9 * (m / 23) ** 0.7), [
        (draw() - 0.5) * 0.1,
        (draw() - 0.55) * 0.07,
        (draw() - 0.5) * 0.1,
      ]),
      n: normalized([
        SUN[0] + (draw() - 0.5) * 0.4,
        0.8,
        SUN[2] + (draw() - 0.5) * 0.4,
      ]),
      dir: [draw() - 0.5, -1, draw() - 0.5],
      w: s,
      h: s * 0.85,
      mark: oneOf([MARK.birch, MARK.birch, MARK.leaves], draw),
      row: R.birch,
      tone: 0.2 + 0.04 * (draw() - 0.5),
      ao: 1,
      face: 0.6,
      seed: draw(),
      flex: 0.05,
    });
  }

  #tieTwig(from: Vec3, to: Vec3): void {
    const line = curve([from, mix(from, to, 0.5), to], 2);
    this.paint.wood.add(
      boughOf(line, (v) => lerp(0.008, 0.003, v), 3),
      R.bark,
      -0.06,
    );
  }

  #leaves(): void {
    const lobes = this.#lobes;
    const { canopy, far } = this.paint.bags;
    foliage(
      this.#isNear ? canopy : far,
      lobes,
      middleOf(lobes),
      this.#asked.leaves,
      this.#seed * 7 + 3,
      { ...(this.#isNear ? NEAR : FAR), row: R.birch, under: R.leaf },
      lobes.map((lobe) => [lobe.c, lobe]),
      {
        nodes: this.#nodes,
        draw: (from, to) => this.#tieTwig(from, to),
      },
    );
  }
}

export const birches = (
  seed: number,
  ground: Ground,
  asked: Birches,
  parts: Parts,
): Paint => new Family(seed, ground, asked, parts).grown();
