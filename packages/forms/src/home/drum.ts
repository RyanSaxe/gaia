// A round tower: a drum of wall, turns of windows, and a hat.

import { type Vec3, clamp, drawsFrom, fbm, lerp, smooth } from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import { coneOf, cylinderOf, sphereOf, torusOf, turnedOf } from "../bodies.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { scatter } from "../scatter.ts";
import { type Surface, gridOf } from "../surface.ts";
import type { Matrix4 } from "../three.ts";
import { climbOver, garland } from "./climbing.ts";
import { footOf, isLushOf } from "./creeper.ts";
import { type Field, carved, rooted } from "./fields.ts";
import { footing } from "./framing.ts";
import { Joiner } from "./joiner.ts";
import { ROUND } from "./laying.ts";
import { masonry } from "./masonry.ts";
import { layRoof } from "./roof.ts";
import type { Roofing } from "./roofing.ts";
import { allFacing, flipped, reshaped } from "./sheets.ts";
import type { Roofed, Site } from "./site.ts";
import { frameAt, outOf, placeIn, steps, wayIn } from "./space.ts";
import type { Drum } from "./volumes.ts";
import { type State, glaze } from "./window.ts";

/** Half round. */
const HALF = ROUND / 2;
/** How many flat faces its coat is painted on. */
const FACETS = 18;

/** An opening in the drum: where it is round the axis, how far it reaches to either side, and from where to where. */
interface Slot {
  readonly a: number;
  readonly half: number;
  readonly low: number;
  readonly high: number;
}

/** How far round the axis two angles are apart. */
const turnBetween = (a: number, b: number): number =>
  Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

class Tower {
  readonly #roofing: Roofing;
  readonly #site: Site;
  readonly #v: Drum;
  readonly #seed: number;
  readonly #joiner: Joiner;
  readonly #isRuin: boolean;
  /** How the broken top runs, and the draws that go on from there. */
  readonly #o: number;
  readonly #draw: Draw;
  readonly #slots: Slot[] = [];
  readonly #hasDoor: boolean;

  constructor(roofing: Roofing, v: Drum, seed: number) {
    const { site } = roofing;
    this.#roofing = roofing;
    this.#site = site;
    this.#v = v;
    this.#seed = seed;
    this.#joiner = site.joiner(v.frame);
    this.#isRuin = site.isBroken(v);
    this.#draw = drawsFrom(seed);
    this.#o = this.#draw() * 50;
    this.#hasDoor = site.plan.door.wall === v;
    if (this.#hasDoor) {
      this.#slots.push({ a: 0, half: 0.5, low: 0, high: 2.05 });
    }
  }

  /** A point round the axis. */
  #ring(a: number, y: number, radius: number): Vec3 {
    return this.#joiner.at(Math.sin(a) * radius, y, Math.cos(a) * radius);
  }

  /** How high the wall still is. */
  #topAt(a: number): number {
    const { h } = this.#v;
    if (!this.#isRuin) return h;
    const [sin, cos, o] = [Math.sin(a), Math.cos(a), this.#o];
    const low = h * (0.4 + 0.5 * fbm(sin * 0.5 + o, cos * 0.5, 2));
    const ragged = 0.4 * (fbm(sin * 3 + o, cos * 3, 2) - 0.5);
    const { broke } = this.#site.ruinOf(this.#v);
    const down = smooth(0.05, 0.6, broke);
    return Math.max(0.5, lerp(h, Math.min(h, low + ragged), down));
  }

  #isSeen(p: Vec3): boolean {
    return !this.#site.hides(p, this.#v);
  }

  /** A frame on the wall, whose z points out of it. */
  #frameAt(a: number): Matrix4 {
    const { radius, frame } = this.#v;
    const { elements: e } = frame;
    return frameAt(
      e[12] + Math.sin(a) * radius,
      0,
      e[14] + Math.cos(a) * radius,
      a,
    );
  }

  /** Turns of windows. A hut has two, one beside its door and one behind. */
  windows(roofs: readonly Roofed[]): void {
    const { isHut } = this.#site;
    const n = isHut ? 5 : 9;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * ROUND + (isHut ? Math.PI / n : 0.25);
      const { h, hangs, from } = this.#v;
      let y = hangs ? from + 0.75 : 0.95;
      for (let f = 0; y + 1.5 < h; f++) {
        const isPlace = isHut ? i === 0 || i === 3 : (i + f) % 2 === 0;
        if (isPlace) this.#window(a, y, f, roofs);
        y += this.#site.t.floor;
      }
    }
  }

  #window(a: number, y: number, f: number, roofs: readonly Roofed[]): void {
    const site = this.#site;
    const { isHut, care } = site;
    const { h: high, radius } = this.#v;
    const w = isHut ? 0.5 : 0.72;
    const h = isHut ? 0.75 : Math.min(1.3, high - y - 0.45);
    const frame = this.#frameAt(a);
    if (h < 0.6 || !this.#isFree(frame, y, h, roofs)) return;
    if (this.#isRuin && y + h > this.#topAt(a) - 0.2) return;
    const how = {
      kind: "arch",
      ny: 2,
      hasBox: care.tended > 0.5 && f > 0,
      isSmall: isHut,
    } as const;
    glaze(site, frame, { x: 0, y, w, h }, how, this.#state());
    this.#slots.push({
      a,
      half: (w * 0.42) / radius + 0.06,
      low: y - 0.3,
      high: y + h + 0.2,
    });
  }

  /** Whether no other volume and no other roof comes near a window. */
  #isFree(
    frame: Matrix4,
    y: number,
    h: number,
    roofs: readonly Roofed[],
  ): boolean {
    const points = [-0.1, 0.5, 1.1].flatMap((b) =>
      [-0.5, 0.5].map((s) => placeIn(frame, s, y + b * h, 0.25)),
    );
    if (points.some((p) => this.#site.hides(p, this.#v, 0.25))) return false;
    return !roofs.some(
      (roof) =>
        roof !== this.#v &&
        points.some((p) => {
          const [x, , z] = placeIn(roof.back, ...p);
          const top = roof.roofY(x, z);
          return top > p[1] - 0.3 && top < p[1] + 0.6;
        }),
    );
  }

  #state(): State {
    const { care } = this.#site;
    if (this.#isRuin || care.broken > 0.8) {
      return this.#draw() < 0.35 ? "boarded" : "broken";
    }
    return care.worn > 0.4 ? "dull" : "whole";
  }

  /** How much of the climber there is on the wall. */
  #creeper(): (p: Vec3) => number {
    const { like, seed } = this.#site;
    const { from, h, radius, back } = this.#v;
    const foot = Math.max(0, from);
    const much = like.climb + (isLushOf(this.#site) ? 0.1 : 0.04);
    const field: Field = rooted(
      (a, y) => {
        if (!this.#isSeen(this.#ring(a, y, radius + 0.02))) return 0;
        const drift = fbm(
          Math.sin(a) * 1.6 + seed,
          y * 0.7 + Math.cos(a) * 1.6,
          4,
        );
        let g =
          much +
          0.25 * smooth(1.6, 0.1, y) +
          0.3 * smooth(1.2, 0.1, this.#topAt(a) - y) +
          (drift - 0.5) * 1.3;
        for (const { a: b, half, low, high } of this.#slots) {
          const aside = (turnBetween(a, b) - half) * radius;
          g = Math.min(g, 0.42 + 1.2 * Math.max(aside, low - y, y - high));
        }
        return g;
      },
      [-HALF, HALF],
      [foot, h],
      0.09,
      (a, y) => y < 0.3 || this.#topAt(a) - y < 0.35,
    );
    return (p) => {
      const [x, y, z] = placeIn(back, ...p);
      const isBare = y < foot || like.climb < -0.3;
      return isBare ? 0 : field(Math.atan2(x, z), y);
    };
  }

  /** Whether a point lies in the way through an opening of a ruin. */
  #isInWay(p: Vec3): boolean {
    if (!this.#isRuin) return false;
    const [x, y, z] = placeIn(this.#v.back, ...p);
    return this.#slots.some(
      ({ a, half, low, high }) =>
        y > low + (low > 0 ? 0.3 : -2) &&
        y < high - 0.1 &&
        turnBetween(Math.atan2(x, z), a) < half,
    );
  }

  /** The wall as a sheet. */
  #sheet(): Surface {
    const { from, radius } = this.#v;
    const up = this.#isRuin ? 0 : 0.35;
    const whole = reshaped(
      cylinderOf(1, 1, 1, 64, 26, true).shifted(0, 0.5, 0),
      ([x, y, z]) => {
        const a = Math.atan2(x, z);
        return this.#ring(a, lerp(from, this.#topAt(a), y), radius);
      },
    ).relit();
    return carved(
      whole,
      (p) =>
        !this.#site.hides([p[0], p[1] + up, p[2]], this.#v, -0.12) &&
        !this.#isInWay(p),
    );
  }

  /** The inner face of a ruin, and the broken top between. */
  #thickness(sheet: Surface): void {
    const { washes } = this.#site.paint;
    const { radius, back } = this.#v;
    const k = 1 - 0.28 / radius;
    const inner = reshaped(sheet, (p) => {
      const [x, y, z] = placeIn(back, ...p);
      return this.#joiner.at(x * k, y, z * k);
    });
    washes.push({
      mesh: flipped(inner),
      row: R.stone,
      shift: -0.18,
      patch: 1,
      rough: 0.2,
    });
    const top = gridOf(
      (u, w) => {
        const a = lerp(-HALF, HALF, u);
        return this.#ring(a, this.#topAt(a) - 0.01, radius - 0.28 * w);
      },
      64,
      1,
    );
    washes.push({
      mesh: carved(
        allFacing(top, [0, 1, 0]),
        (p) => !this.#site.hides(p, this.#v, -0.12) && !this.#isInWay(p),
      ),
      row: R.stone,
      patch: 0.7,
      rough: 0.2,
    });
  }

  get #row(): number {
    const { coat } = this.#site.t;
    if (coat === "stone" || this.#isRuin) return R.stone;
    return coat === "logs" ? R.bark : this.#site.like.wall;
  }

  /** The wall, its coat and what climbs it. */
  walls(): void {
    const site = this.#site;
    const { like } = site;
    const grownAt = this.#creeper();
    const sheet = this.#sheet();
    if (this.#isRuin) this.#thickness(sheet);
    this.#wash(sheet, grownAt);
    this.#facets(grownAt);
    if (this.#v.hangs) this.#corbel();
    else if (site.t.framed && !this.#isRuin) this.#bands();
    if (like.climb < -0.3) return;
    climbOver(site, sheet, {
      per: 500,
      seed: this.#seed + 3,
      size: 0.06,
      fray: 0.22,
      olive: 0.2,
      cover: grownAt,
    });
  }

  #wash(sheet: Surface, grownAt: (p: Vec3) => number): void {
    const { paint, like, care, seed } = this.#site;
    const { h } = this.#v;
    const row = this.#row;
    const mix = new Float32Array(sheet.count);
    const tone = new Float32Array(sheet.count);
    for (let i = 0; i < sheet.count; i++) {
      const p = sheet.place(i);
      // Under the leaves only, for this mesh is too coarse to draw their edge.
      mix[i] = smooth(0.55, 0.85, grownAt(p));
      const bare =
        -0.04 -
        0.1 * smooth(1.1, 0, h - p[1]) -
        0.1 * care.worn * smooth(1.4, 0, p[1]);
      tone[i] = lerp(bare, -0.22, mix[i] as number);
    }
    paint.washes.push({
      mesh: sheet,
      row,
      second: { row: like.mass, mix },
      tone,
      patch: 2.2,
      rough: 0.1,
    });
    scatter(sheet, 6, this.#seed + 5, (p, n, draw) => {
      if (p[1] < 0.2 || !this.#isSeen(p) || grownAt(p) > 0.6) return;
      const b = fbm(p[0] / 1.5 + p[2] + seed, p[1] / 1.3, 3);
      const s = 0.2 + 0.25 * draw();
      this.#site.stain(
        draw,
        p,
        n,
        [0, 1, 0],
        [s, s * 0.6],
        draw() < 0.14 ? R.cream : row,
        -0.03 + (b - 0.5) * 0.2,
        0.012,
      );
    });
  }

  /** It is painted as facets, each with the coat of a wall. */
  #facets(grownAt: (p: Vec3) => number): void {
    const site = this.#site;
    const { coat } = site.t;
    const { radius, from, h, hangs } = this.#v;
    const w = 2 * radius * Math.tan(Math.PI / FACETS);
    const isSeen = (p: Vec3): boolean => this.#isSeen(p);
    for (let i = 0; i < FACETS; i++) {
      const a = (i / FACETS) * ROUND;
      const frame = this.#frameAt(a);
      const isBare = (x: number, y: number): boolean =>
        y < this.#topAt(a) - 0.08 &&
        !this.#isSlot(a + x / radius, y) &&
        isSeen(placeIn(frame, x, y, 0.05)) &&
        grownAt(placeIn(frame, x, y, 0)) < 0.62;
      if (!hangs) {
        const gap = this.#hasDoor && i === 0 ? ([0, 0.6] as const) : undefined;
        footing(site, frame, w, isSeen, gap);
      }
      if (coat === "stone" || this.#isRuin) {
        const y = [Math.max(0, from), h] as const;
        const x = [-w / 2, w / 2] as const;
        const seed = this.#seed + i;
        masonry(
          site,
          { frame, x, y, z: 0.02, seed },
          {
            course: 0.21,
            long: 0.4,
            tone: -0.05,
            draw: 0.86,
            vary: 0.2,
            keep: isBare,
          },
        );
      } else if (coat === "boards") this.#boards(frame, w, i, isBare);
    }
  }

  #isSlot(a: number, y: number): boolean {
    return this.#slots.some(
      ({ a: b, half, low, high }) =>
        turnBetween(a, b) < half + 0.02 && y > low + 0.1 && y < high + 0.05,
    );
  }

  #boards(
    frame: Matrix4,
    w: number,
    i: number,
    isBare: (x: number, y: number) => boolean,
  ): void {
    const { care, like, paint } = this.#site;
    const { solids } = paint.bags;
    const { from, h } = this.#v;
    const draw = drawsFrom(this.#seed + i);
    const lies = {
      n: outOf(frame),
      dir: wayIn(frame, 1, 0, 0),
      row: like.wall,
      face: 0,
    };
    const foot = Math.max(footOf(this.#site), from) + 0.1;
    for (let y = foot; y < h - 0.1; y += 0.17) {
      if (!isBare(0, y)) continue;
      if (draw() < 0.4 * care.worn) {
        solids.add({
          ...lies,
          p: placeIn(frame, 0, y, 0.02),
          w: w * 0.49,
          h: 0.28,
          mark: MARK.flat,
          tone: -0.07 + wobble(draw, 0.06),
          lift: 0.01,
          seed: draw(),
        });
      }
      solids.add({
        ...lies,
        p: placeIn(frame, 0, y - 0.085, 0.03),
        w: w * 0.48,
        h: 0.012,
        mark: MARK.streak,
        tone: -0.2,
        lift: 0.016,
        seed: draw(),
      });
    }
  }

  /** A corbel that swells out from the corner that carries it, with a rolled lip under the floor. */
  #corbel(): void {
    const { radius, from } = this.#v;
    const row = this.#site.t.coat === "logs" ? R.timber : R.stone;
    const outline = steps(12, (k): readonly [number, number] => [
      radius * lerp(0.16, 1.03, Math.sin(k * 1.5708) ** 0.85),
      lerp(-1.25, 0, k) + from,
    ]);
    this.#joiner.add(turnedOf(outline, 28), row, -0.05);
    const lip = torusOf(radius * 1.02, 0.06, 7, 32)
      .turnedX(Math.PI / 2)
      .shifted(0, from + 0.02, 0);
    this.#joiner.add(lip, row);
  }

  /** The beams at its floors. */
  #bands(): void {
    const { radius, h } = this.#v;
    const { floor } = this.#site.t;
    const wide = radius * 1.02;
    for (let y = floor + 0.2; y < h - 0.5; y += floor) {
      const band = cylinderOf(wide, wide, 0.17, 28, 1, true);
      this.#joiner.add(band.shifted(0, y, 0), R.timber);
    }
  }

  /** What grows along a ring round it. */
  #garland(
    at: (a: number) => Vec3,
    how: Readonly<Record<"per" | "drop" | "bare", number>> & {
      readonly n: Vec3;
    },
  ): void {
    const line = steps(40, (k) => at(k * ROUND));
    garland(this.#site, line, this.#seed + 4, { ...how, self: this.#v });
  }

  /** Its hat, or the ivy that hangs over its broken top. */
  hat(): void {
    const v = this.#v;
    const site = this.#site;
    const { gone } = site.ruinOf(v);
    if (this.#isRuin) {
      this.#garland((a) => this.#ring(a, this.#topAt(a), v.radius), {
        per: 230,
        drop: 0.5,
        bare: 0.36,
        n: [0, 1, 0],
      });
    }
    if (gone > 0.6) return;
    layRoof(this.#roofing, {
      at: (t, k) =>
        this.#ring(
          lerp(-HALF, HALF, t),
          v.onSlope(k),
          Math.max(0.03, k ** 1.1 * v.reach),
        ),
      uv: (p) => {
        const [x, , z] = placeIn(v.back, ...p);
        const out = Math.hypot(x, z) / v.reach;
        return [Math.atan2(x, z) / ROUND + 0.5, clamp(out ** (1 / 1.1))];
      },
      seed: this.#seed,
      self: v,
      long: v.reach * 6.28,
      deep: Math.hypot(v.reach, v.rise),
      nu: 48,
      nv: 20,
      isRound: true,
      give: 0.5,
      gone,
      green: site.like.green * 0.8,
      thick: site.t.thick * 0.8,
    });
    const { green } = site.like;
    if (green <= 0.1) return;
    this.#garland((a) => this.#ring(a, v.onSlope(1), v.reach), {
      per: 200,
      drop: 0.3,
      bare: 0.62 - green * 0.4,
      n: [0, 0.7, 0.3],
    });
  }

  /** A bundle of straw on its tip, or a ball and a vane. */
  tip(): void {
    const { isHut, care, t } = this.#site;
    const { top } = this.#v;
    const joiner = this.#joiner;
    if (this.#site.ruinOf(this.#v).gone > 0.6) return;
    if (care.broken > 0.8 || (isHut && care.tended < 0.9)) return;
    if (t.cover === "thatch") {
      const bundle = coneOf(0.22, 0.4, 12).shifted(0, top + 0.2, 0);
      joiner.add(bundle, R.straw, -0.05);
      return;
    }
    if (care.broken >= 0.2) return;
    const k = isHut ? 0.6 : 1;
    const pole = cylinderOf(0.025, 0.035, 1.3 * k, 6);
    joiner.add(pole.shifted(0, top + 0.55 * k, 0), R.dark, 0.05);
    const ball = sphereOf(0.1 * k, 12, 8).shifted(0, top + 0.22 * k, 0);
    joiner.add(ball, R.sun, -0.05);
    const y = top + 0.85 * k;
    const vane = this.#site.paint.moving({
      kind: "sway",
      pivot: joiner.at(0, y, 0),
      axis: joiner.way(0, 1, 0),
      amp: 0.24,
      speed: 0.7,
      phase: this.#draw() * ROUND,
    });
    const vaneJoiner = new Joiner(vane.built, this.#v.frame);
    vaneJoiner.box([0, y, 0], [0.7 * k, 0.035, 0.035], R.dark, 0.05);
    const tail: Vec3 = [0.18 * k, 0.15 * k, 0.02];
    vaneJoiner.box([-0.3 * k, y, 0], tail, R.dark, 0.05);
  }
}

/** Raises a round tower. `roofs` are those its windows may not run into. */
export function raiseDrum(
  roofing: Roofing,
  v: Drum,
  seed: number,
  roofs: readonly Roofed[],
): void {
  const tower = new Tower(roofing, v, seed);
  tower.windows(roofs);
  tower.walls();
  tower.hat();
  tower.tip();
}
