// Chimneys: warm stone, brick or washed plaster, with something climbing one side.

import { type Vec3, drawsFrom, fbm, lerp, smooth } from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import { boxOf, coneOf, cylinderOf, discOf } from "../bodies.ts";
import { R } from "../paint/light.ts";
import { Matrix4 } from "../three.ts";
import { climbOver } from "./climbing.ts";
import type { Stack } from "./draft.ts";
import type { Joiner } from "./joiner.ts";
import { type Fitting, masonry } from "./masonry.ts";
import type { Site } from "./site.ts";
import { frameAt, outOf, placeIn, within } from "./space.ts";
import { oak } from "./timber.ts";

class Chimney {
  readonly #site: Site;
  readonly #stack: Stack;
  readonly #i: number;
  readonly #draw: Draw;
  /** Where it stands on the ground of the house. */
  readonly #at: Vec3;
  /** Whether the roof about it has gone, so that it stands alone. */
  readonly #isBare: boolean;
  /** Its foot, its height, and how wide and deep it is. */
  readonly #y: number;
  readonly #h: number;
  readonly #w: number;
  readonly #d: number;
  readonly #row: number;
  readonly #joiner: Joiner;

  constructor(site: Site, stack: Stack, i: number) {
    const { on: v, x, z } = stack;
    const { seed, plan, t } = site;
    this.#site = site;
    this.#stack = stack;
    this.#i = i;
    this.#draw = drawsFrom(seed + 480 + i);
    this.#at = placeIn(v.frame, x, 0, z);
    this.#isBare = site.ruinOf(v).gone > 0.3;
    const roof = v.roofY(x, z);
    this.#y = this.#isBare ? -0.4 : roof - 0.8;
    this.#h = Math.max(1.2, v.top - this.#y + 0.65 + 0.4 * this.#draw());
    const size = plan.weight === 1 ? 0.88 : 1;
    this.#w = (i > 0 ? 0.72 : 0.94) * size;
    this.#d = (i > 0 ? 0.62 : 0.76) * size;
    // Rain has washed the plaster off a stack that stands alone.
    const plaster = this.#isBare ? R.stone : site.like.wall;
    this.#row = { brick: R.clay, stone: R.stone, plaster }[t.stack];
    this.#joiner = site.joiner(this.#frame(roof, this.#leaning()));
  }

  /** How far an old one leans, in radians. */
  #leaning(): number {
    const { worn } = this.#site.care;
    if (worn <= 0.4) return 0;
    return (this.#draw() < 0.5 ? -1 : 1) * (0.05 + 0.05 * worn);
  }

  /** An old stack leans from where it leaves the roof. */
  #frame(roof: number, lean: number): Matrix4 {
    const [x, , z] = this.#at;
    const upright = frameAt(x, 0, z, this.#stack.on.turn % (Math.PI / 2));
    if (lean === 0) return upright;
    return within(
      upright,
      new Matrix4().makeTranslation(0, roof, 0),
      new Matrix4().makeRotationZ(lean),
      new Matrix4().makeTranslation(0, -roof, 0),
    );
  }

  /** How much climbs it at a point. */
  readonly #climbAt = ([x, y, z]: Vec3): number => {
    const { like, care, seed } = this.#site;
    if (like.climb < -0.3) return 0;
    const drift = fbm(x * 1.1 + z + seed, y * 0.65, 3) - 0.5;
    return (
      0.3 +
      0.5 * like.green +
      0.22 * care.wild -
      0.6 * smooth(this.#y + 0.6, this.#y + this.#h * 1.05, y) +
      0.12 * smooth(-0.3, 0.4, x - this.#at[0]) +
      drift * 1.5
    );
  };

  /** Draws the four faces of a block of masonry over the heights `y`. `keepOn` says for each face where a stone may lie. */
  #faced(
    [wide, deep]: readonly [number, number],
    y: readonly [number, number],
    seed: number,
    keepOn: (frame: Matrix4) => NonNullable<Fitting["keep"]>,
  ): void {
    const isBrick = this.#site.t.stack === "brick";
    for (let f = 0; f < 4; f++) {
      const [across, out] = f % 2 > 0 ? [deep, wide] : [wide, deep];
      const frame = within(
        this.#joiner.frame,
        frameAt(0, 0, 0, (f * Math.PI) / 2),
        frameAt(0, 0, out / 2, 0),
      );
      masonry(
        this.#site,
        { frame, x: [-across / 2, across / 2], y, z: 0.012, seed: seed + f },
        {
          course: isBrick ? 0.1 : 0.19,
          long: isBrick ? 0.22 : 0.34,
          row: this.#row,
          tone: -0.03,
          draw: 0.85,
          hasQuoins: !isBrick,
          keep: keepOn(frame),
        },
      );
    }
  }

  wash(): void {
    const { paint, like, seed } = this.#site;
    const h = this.#h;
    const sheet = boxOf(this.#w, h, this.#d, 4, Math.ceil(h / 0.22), 4)
      .shifted(0, this.#y + h / 2, 0)
      .under(this.#joiner.frame);
    const mix = new Float32Array(sheet.count);
    const tone = new Float32Array(sheet.count);
    for (let j = 0; j < sheet.count; j++) {
      const p = sheet.place(j);
      mix[j] = smooth(0.44, 0.7, this.#climbAt(p));
      const drift = fbm(p[0] * 1.3 + p[2], p[1] * 1.2 + seed, 2) - 0.5;
      tone[j] = lerp(-0.04, -0.12 + 0.25 * drift, mix[j] as number);
    }
    paint.washes.push({
      mesh: sheet,
      row: this.#row,
      second: { row: like.mass, mix },
      tone,
      patch: 1.1,
      rough: 0.14,
    });
  }

  /** The breast and its hearth, standing alone: broad below, drawn in by sloping shoulders, black where the fire was. */
  hearth(): void {
    if (!this.#isBare) return;
    const site = this.#site;
    const draw = this.#draw;
    const joiner = this.#joiner;
    const row = this.#row;
    const [cw, cd] = [this.#w, this.#d];
    const h = Math.min(this.#h * 0.55, this.#stack.on.h - 0.1);
    const [bw, bd] = [cw * 1.75, cd * 1.2];
    joiner.box([0, h / 2 - 0.3, 0], [bw, h + 0.6, bd], row, -0.06);
    this.#faced(
      [bw, bd],
      [0, h],
      site.seed + 470 + this.#i * 9,
      () =>
        (x, y): boolean =>
          Math.abs(x) > cw * 0.55 || y > 1.5,
    );
    for (let k = 0; k < 5; k++) {
      const share = (k + 0.7) / 5;
      const size: Vec3 = [lerp(bw, cw, share), 0.17, lerp(bd, cd, share)];
      const at: Vec3 = [0, h + 0.08 + k * 0.16, 0];
      joiner.box(at, size, row, -0.02 - 0.02 * (k % 2));
    }
    const front = bd / 2;
    joiner.box([0, 0.62, front + 0.005], [cw * 0.98, 1.24, 0.02], R.bark, -0.3);
    joiner.box([0, 0.1, front + 0.16], [cw * 1.5, 0.2, 0.4], row, 0.02);
    oak(
      site,
      joiner,
      [-bw * 0.46, 1.34, front + 0.02],
      [bw * 0.46, 1.36, front + 0.02],
      0.24,
      { bow: 0.01, taper: 1 },
    );
    const n = outOf(joiner.frame);
    const dir = joiner.way(0.1, 1, 0);
    for (let k = 0; k < 16; k++) {
      const y = 1.45 + 1.5 * draw() ** 1.4;
      const x = wobble(draw, cw) * 0.7 * (1 - (y - 1.4) * 0.25);
      const p = joiner.at(x, y, front + 0.03);
      const soot = -0.3 + 0.12 * (y - 1.4);
      site.stain(draw, p, n, dir, [0.34, 0.2], R.bark, soot, 0.02);
    }
  }

  /** Its head, and the pots on it. Gives back where they open. */
  head(): Vec3[] {
    const { care } = this.#site;
    const joiner = this.#joiner;
    const top = this.#y + this.#h;
    const [w, d] = [this.#w, this.#d];
    const neck: Vec3 = [w + 0.09, 0.1, d + 0.09];
    joiner.box([0, top - 0.32, 0], neck, this.#row, 0.03);
    joiner.box([0, top + 0.04, 0], [w + 0.18, 0.14, d + 0.18], R.stone, 0.05);
    return [-0.2, 0.2].flatMap((x) => {
      if (this.#draw() <= 0.55 * care.worn) return [];
      const pot = cylinderOf(0.1, 0.12, 0.36, 10).shifted(x, top + 0.28, 0);
      joiner.add(pot, R.clay, 0.04);
      const mouth = discOf(0.08, 10)
        .turnedX(-Math.PI / 2)
        .shifted(x, top + 0.463, 0);
      joiner.add(mouth, R.dark);
      return [joiner.at(x, top + 0.46, 0)];
    });
  }

  /** Its courses. No stones are drawn over the climber. */
  courses(): void {
    const { t, seed } = this.#site;
    if (t.stack === "plaster" && !this.#isBare) return;
    this.#faced(
      [this.#w, this.#d],
      [Math.max(this.#y, -0.2), this.#y + this.#h - 0.4],
      seed + 481 + this.#i * 9,
      (frame) =>
        (x, y): boolean =>
          this.#climbAt(placeIn(frame, x, y, 0)) < 0.56,
    );
  }

  leaves(): void {
    const site = this.#site;
    const { like, seed } = site;
    if (like.climb <= -0.3) return;
    const { frame } = this.#joiner;
    if (this.#isBare) this.#leavesBelow();
    const sheet = boxOf(this.#w + 0.02, this.#h, this.#d + 0.02)
      .shifted(0, this.#y + this.#h / 2, 0)
      .under(frame);
    climbOver(site, sheet, {
      per: 560,
      seed: seed + 500 + this.#i,
      size: 0.056,
      fray: 0.4,
      contrast: 0.7,
      cover: this.#climbAt,
    });
  }

  #leavesBelow(): void {
    const site = this.#site;
    const { seed } = site;
    const { h } = this.#stack.on;
    const [ox, , oz] = this.#at;
    const sheet = boxOf(this.#w * 1.77, h, this.#d * 1.22)
      .shifted(0, h / 2 - 0.2, 0)
      .under(this.#joiner.frame);
    climbOver(site, sheet, {
      per: 420,
      seed: seed + 505 + this.#i,
      size: 0.06,
      fray: 0.3,
      contrast: 0.8,
      cover: ([x, y, z]) => {
        const drift = fbm(x * 1.3 + z * 1.1 + seed, y * 0.9, 3) - 0.5;
        const out = Math.hypot(x - ox, z - oz);
        return (
          0.42 +
          0.3 * smooth(1.4, 0, y) +
          0.24 * smooth(-0.5, 0.6, x - ox) -
          0.3 * smooth(0.9, 0.2, out) +
          drift * 1.3
        );
      },
    });
  }
}

/** Whether another roof stands over the place of a stack. */
function isCovered({ plan }: Site, { on: v, x, z }: Stack): boolean {
  const at = placeIn(v.frame, x, 0, z);
  return plan.volumes.some((o) => {
    if (o === v || !o.hasOwnRoof) return false;
    const [ox, , oz] = placeIn(o.back, ...at);
    return o.within(ox, oz, 0.2) && o.roofY(ox, oz) > v.top + 0.3;
  });
}

/** The pipe of a stove. Gives back where it opens, or undefined when the roof has gone. */
function pipe(site: Site, { on: v, x, z }: Stack): Vec3 | undefined {
  if (site.ruinOf(v).gone > 0.3) return undefined;
  const [px, , pz] = placeIn(v.frame, x, 0, z);
  const roof = v.roofY(x, z);
  const joiner = site.joiner();
  const tube = cylinderOf(0.07, 0.07, v.top - roof + 1, 10);
  joiner.add(tube.shifted(px, (v.top + roof) / 2 + 0.2, pz), R.dark, 0.1);
  const cap = coneOf(0.15, 0.12, 10).shifted(px, v.top + 0.8, pz);
  joiner.add(cap, R.dark, 0.12);
  return [px, v.top + 0.76, pz];
}

/** Builds the chimneys, and gives back one smoke vent per stack or stovepipe. */
export function raiseChimneys(site: Site): Vec3[] {
  return site.plan.stacks.flatMap((stack, i) => {
    if (isCovered(site, stack)) return [];
    if (stack.isPipe) {
      const mouth = pipe(site, stack);
      return mouth === undefined ? [] : [mouth];
    }
    const work = new Chimney(site, stack, i);
    work.wash();
    work.hearth();
    const pots = work.head();
    work.courses();
    work.leaves();
    return pots.slice(0, 1);
  });
}
