// A tree grown from a seed and a plan: a stem that flares into roots and divides
// until its last twigs end inside leaves, and a crown of a few big masses, each
// a turn of light made of small sprays close in value.

import {
  TAU,
  type Vec3,
  add,
  along,
  drawsFrom,
  lerp,
  mix,
  scale,
  smooth,
  sub,
} from "@gaia/numbers";
import { gapOf } from "../beds/chance.ts";
import type { Ground, Spot } from "../beds/plot.ts";
import { type Line, curve } from "../lines.ts";
import { R } from "../paint/light.ts";
import { Paint, type Parts } from "../paint/paint.ts";
import { normalized } from "../paint/turns.ts";
import type { Surface } from "../surface.ts";
import { foliage } from "./foliage.ts";
import { type Lobe, type Mass, lobesOf, middleOf, times } from "./lobes.ts";
import { PLANS, type Plan } from "./plans.ts";
import { bark, boughOf, leaving, moss } from "./wood.ts";

/** One primary limb of a grown tree, with its centerline and exact bark radius along it. */
export interface BoughLine {
  readonly line: Line;
  readonly radiusAt: (t: number) => number;
}

export interface TreeAsked extends Spot {
  /** One of the usual kinds, or a plan of one's own. */
  readonly kind: keyof typeof PLANS | ((draw: () => number) => Plan);
  /** At 1 it is 9 to 14 m tall, by its kind. */
  readonly scale: number;
  /** About how many leaves its crown has, and half the width of one. */
  readonly leaves: number;
  readonly size?: number;
  readonly row?: number;
  /** Optional collector filled with each emitted primary limb centerline and radius profile. */
  readonly boughs?: BoughLine[];
}

/** A limb of a tree: the line it runs along, and how thick it leaves the stem. */
interface Limb {
  readonly line: Line;
  readonly thick: number;
}

class Tree {
  readonly paint: Paint;
  readonly #seed: number;
  readonly #draw: () => number;
  readonly #plan: Plan;
  readonly #ground: Ground;
  readonly #at: Vec3;
  readonly #scale: number;
  readonly #stem: Line;
  /** The reach of all masses together, which its girth follows. */
  readonly #load: number;
  readonly #lobes: Lobe[] = [];
  readonly #tips: [tip: Vec3, of: Lobe][] = [];
  readonly #nodes: Vec3[] = [];
  readonly #boughs: BoughLine[] | undefined;

  constructor(
    seed: number,
    ground: Ground,
    { x, z, kind, scale: s, boughs }: TreeAsked,
    parts: Parts,
  ) {
    this.paint = new Paint(parts);
    this.#seed = seed;
    this.#draw = drawsFrom(seed);
    this.#ground = ground;
    this.#at = [x, ground.height(x, z), z];
    this.#scale = s;
    this.#boughs = boughs;
    this.#plan = (typeof kind === "string" ? PLANS[kind] : kind)(this.#draw);
    const [foot, ...rest] = this.#plan.stem.map((p) => this.#put(p));
    this.#stem = curve([sub(foot as Vec3, [0, 0.05, 0]), ...rest], 30);
    this.#load = this.#loadAbove(-1);
  }

  /** Where a place of the plan is on this tree. */
  #put(p: Vec3): Vec3 {
    return add(scale(p, this.#scale), this.#at);
  }

  #loadAbove(t: number): number {
    return this.#plan.masses.reduce(
      (sum, mass) => sum + (mass.t > t ? mass.r[0] ** 2 : 0),
      0,
    );
  }

  /** How thick the stem is there, by all it still has to carry. */
  #girth(t: number): number {
    let sum = 0;
    for (let i = -2; i <= 2; i++) {
      sum += Math.sqrt(this.#loadAbove(t + i * 0.09) / this.#load);
    }
    const carried = (sum / 5) ** 0.6 * (1 - t) ** 0.35;
    return (
      this.#plan.girth * this.#scale * (0.05 + 0.95 * carried) * (1 - 0.12 * t)
    );
  }

  #bole(): void {
    const draw = this.#draw;
    const s = this.#scale;
    const y = this.#at[1];
    const tall = (this.#stem.at(-1) as Vec3)[1] - y;
    const flutes = 5 + Math.trunc(draw() * 3);
    const turned = draw() * TAU;
    const thick = (t: number, h: number): number => {
      const up = (t * tall) / s;
      const waves = h * flutes + turned;
      const toe =
        (0.5 + 0.5 * Math.cos(waves + 1.3 * Math.sin(h + turned))) ** 1.6;
      return (
        this.#girth(t) *
        (1 +
          0.05 * Math.cos(waves) * smooth(5, 1, up) +
          0.22 * Math.exp(-up * 1.5) +
          this.#plan.roots * toe * Math.exp(-up * 4.2))
      );
    };
    const bole = boughOf(this.#stem, thick, 40, {
      settle: (p, t) => {
        const low = Math.exp((-t * tall * 3) / s);
        const fall = (this.#ground.height(p[0], p[2]) - y) * low;
        return [p[0], p[1] + (fall - (t === 0 ? 0.45 : 0)), p[2]];
      },
    });
    this.paint.wood.add(bole, R.bark);
    this.#nodes.push(...this.#stem.slice(Math.trunc(this.#stem.length * 0.45)));
    const top = y + tall * 0.92;
    const seed = this.#seed;
    bark(this.paint, bole, { per: 700, seed, shows: (p) => p[1] <= top });
    moss(this.paint, bole, seed, y, s);
  }

  /** The limb that carries a mass, with a bough to each of its lobes. */
  #mass(mass: Mass): void {
    const { lobes: count, tight, girth, lift } = this.#plan;
    const own = lobesOf(
      this.#draw,
      mass,
      count,
      this.#scale,
      (p) => this.#put(p),
      tight,
    );
    this.#lobes.push(...own);
    const [first, ...rest] = own as [Lobe, ...Lobe[]];
    const share = mass.r[0] / Math.sqrt(this.#load);
    const thick = Math.min(
      girth * this.#scale * share * 1.15,
      this.#girth(mass.t) * 0.92,
    );
    const isTop = mass.t > 0.95;
    const line = isTop
      ? this.#stem.slice(-6)
      : leaving(this.#draw, this.#stem, mass.t, first.c, { lift, steps: 18 });
    const limb = { line, thick };
    if (!isTop) this.#limb(limb, first);
    this.#nodes.push(...line.slice(Math.trunc(line.length * 0.35)));
    this.#tips.push([first.c, first]);
    this.#spurs(line, first, isTop ? 0.3 : 0.52);
    for (const [i, lobe] of rest.entries()) {
      this.#bough(limb, 0.56 + (0.4 * i) / own.length, lobe);
    }
  }

  #limb({ line, thick }: Limb, { c }: Lobe): void {
    const radiusAt = (t: number): number =>
      thick * (0.2 + 0.8 * (1 - t) ** 0.8 + 0.18 * Math.exp(-t * 14));
    this.#boughs?.push({ line, radiusAt });
    const limb: Surface = boughOf(line, radiusAt, 12, { inside: 0.12 });
    this.paint.wood.add(limb, R.bark, -0.03);
    const from = line[0] as Vec3;
    const until = gapOf(from, c) * 0.52;
    bark(this.paint, limb, {
      per: 300,
      seed: this.#seed + this.#lobes.length,
      axis: normalized(sub(line[9] as Vec3, line[2] as Vec3)),
      size: 0.7,
      shows: (p) => gapOf(p, from) <= until,
    });
  }

  /** A bough into a lobe, and its twigs, each with a spray of leaves at its tip. */
  #bough({ line, thick }: Limb, t: number, lobe: Lobe): void {
    const draw = this.#draw;
    const how = { lift: 0.08, sway: 0.07, steps: 12 };
    const bough = leaving(draw, line, t, lobe.c, how);
    this.paint.wood.add(
      boughOf(bough, (u) => thick * 0.4 * (0.1 + 0.9 * (1 - u) ** 0.9), 7),
      R.bark,
      -0.13,
    );
    this.#nodes.push(...bough.slice(2));
    this.#tips.push([lobe.c, lobe]);
    this.#spurs(bough, lobe, 0.3);
  }

  /** Five radiating twigs from a branch into its lobe. */
  #spurs(parent: Line, lobe: Lobe, from: number): void {
    const draw = this.#draw;
    const on = normalized(
      sub(
        parent.at(-1) as Vec3,
        parent[Math.max(0, parent.length - 5)] as Vec3,
      ),
    );
    const step = (0.9 - from) / 5;
    for (let k = 0; k < 5; k++) {
      const a = k * 2.4 + draw();
      const v = lerp(-0.45, 0.7, draw());
      const e = Math.sqrt(1 - v * v);
      const way: Vec3 = [Math.cos(a) * e, v, Math.sin(a) * e];
      const out = times(normalized(along(way, on, 0.9)), lobe.r);
      const tip = add(scale(out, 0.78), lobe.c);
      this.#tips.push([tip, lobe]);
      const twig = leaving(draw, parent, from + step * k, tip, {
        lift: 0.1,
        sway: 0.05,
        steps: 7,
      });
      this.#nodes.push(...twig.slice(1));
      this.paint.wood.add(
        boughOf(twig, (u) => this.#scale * lerp(0.02, 0.005, u), 4),
        R.bark,
        -0.09,
      );
    }
  }

  #tieTwig(from: Vec3, to: Vec3): void {
    const mid = add(mix(from, to, 0.5), [0, 0.04 * gapOf(from, to), 0]);
    const line = curve([from, mid, to], 2);
    this.paint.wood.add(
      boughOf(
        line,
        (u) => Math.max(0.004, this.#scale * lerp(0.011, 0.004, u)),
        3,
      ),
      R.bark,
      -0.1,
    );
  }

  grown({ leaves, size, row = R.crown }: TreeAsked): Paint {
    this.#bole();
    for (const mass of this.#plan.masses) this.#mass(mass);
    const lobes = this.#lobes;
    const s = this.#scale;
    const heart = sub(middleOf(lobes, "m"), [0, 0.6 * s, 0]);
    foliage(
      this.paint.bags.canopy,
      lobes,
      heart,
      leaves,
      this.#seed * 31 + 5,
      {
        row,
        under: row,
        size: size ?? 0.06 * Math.sqrt(s),
        spray: 0.33 * Math.sqrt(s),
        per: 42,
        air: this.#plan.air ?? 0.22,
      },
      this.#tips,
      {
        nodes: this.#nodes,
        draw: (from, to) => this.#tieTwig(from, to),
      },
    );
    return this.paint;
  }
}

/** One whole tree that stands on its ground. */
export const crownTree = (
  seed: number,
  ground: Ground,
  asked: TreeAsked,
  parts: Parts,
): Paint => new Tree(seed, ground, asked, parts).grown(asked);
