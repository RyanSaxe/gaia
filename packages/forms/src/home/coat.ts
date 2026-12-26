// What the walls are coated with, and how it wears. Where a climber is thick the
// wall behind is dark leaf, never bright wall between the leaves.

import {
  type Vec3,
  clamp,
  drawsFrom,
  fbm,
  lerp,
  oneOf,
  smooth,
} from "@gaia/numbers";
import { gapOf, wobble } from "../beds/chance.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { scatter } from "../scatter.ts";
import type { Surface } from "../surface.ts";
import { boards, boardsAbove } from "./boards.ts";
import { evenly, patch } from "./cover.ts";
import { footOf, isLushOf } from "./creeper.ts";
import type { Joiner } from "./joiner.ts";
import { logs } from "./logs.ts";
import { type Fitting, masonry } from "./masonry.ts";
import type { Hole, Site } from "./site.ts";
import { placeIn } from "./space.ts";
import { facing } from "./turns.ts";
import type { Wall } from "./walls.ts";
import { peakOf } from "./wallsheet.ts";

export type Share = (p: Vec3) => number;

/** Whether a point of the house is part of a wall that somebody can see. */
export type Seen = (p: Vec3) => boolean;

class Coating {
  readonly #site: Site;
  readonly #wall: Wall;
  readonly #joiner: Joiner;
  readonly #sheet: Surface;
  readonly #grownAt: Share;
  readonly #isSeen: Seen;
  readonly #holes: readonly Hole[];
  readonly #isRuin: boolean;
  readonly #row: number;
  /** The value of a clean stretch of it. */
  readonly #base: number;

  constructor(
    site: Site,
    wall: Wall,
    sheet: Surface,
    grownAt: Share,
    isSeen: Seen,
  ) {
    this.#site = site;
    this.#wall = wall;
    this.#joiner = site.joiner(wall.frame);
    this.#sheet = sheet;
    this.#grownAt = grownAt;
    this.#isSeen = isSeen;
    this.#holes = site.holesIn(wall);
    this.#isRuin = site.isBroken(wall.volume);
    this.#row = this.#rowOf();
    this.#base = this.#baseOf();
  }

  #rowOf(): number {
    const { like } = this.#site;
    const { coat, volume } = this.#wall;
    if (coat === "stone") return R.stone;
    if (coat === "logs") return R.bark;
    if (coat === "plaster") return like.wall;
    if (this.#isRuin) return R.bone;
    return volume.skin === "rough" ? R.timber : like.wall;
  }

  /** Boards left to the weather turn silver. */
  #baseOf(): number {
    const { coat } = this.#wall;
    if (coat === "plaster") {
      return this.#site.like.wall === R.rosy ? 0.03 : 0.07;
    }
    return coat === "boards" && this.#isRuin ? -0.27 : -0.08;
  }

  /** Where plaster still clings to a ruin, or paint to its boards. */
  #cling(x: number, y: number): number {
    const { seed } = this.#site;
    const here = fbm(x * 0.5 + seed, y * 0.55 + this.#wall.id, 3);
    return smooth(0.45, 0.62, here + 0.1 * smooth(2.6, 0.6, y));
  }

  /** How far above 0 the limewash has come away. */
  #goneAt(x: number, y: number): number {
    const { care, seed } = this.#site;
    const { id, w } = this.#wall;
    return (
      fbm(x * 0.62 + seed + id * 3, y * 0.7, 3) +
      0.12 * smooth(1.5, 0.3, y) +
      0.07 * smooth(w / 2 - 1, w / 2, Math.abs(x)) -
      (0.83 - 0.19 * care.worn)
    );
  }

  /** Ocher and cream plaster keep some rose in them, so their shaded side stays warm and is never blue. */
  get #isBlushing(): boolean {
    const { wall } = this.#site.like;
    return (
      this.#wall.coat === "plaster" &&
      !this.#isRuin &&
      (wall === R.ochre || wall === R.cream)
    );
  }

  /** How much of the second ramp shows at a place of the wall. */
  #bareAt(x: number, y: number): number {
    const { coat } = this.#wall;
    if (this.#isRuin && coat === "plaster") return 1 - this.#cling(x, y);
    const isPainted = coat === "boards" && this.#site.like.wall !== R.timber;
    if (this.#isRuin && isPainted) return 0.7 * this.#cling(x, y);
    return this.#isBlushing ? 0.14 : 0;
  }

  /** Washes the wall in four ramps: its own, a second one, the climber and moss, each with a wandering edge of its own. */
  wash(): void {
    const { paint, like } = this.#site;
    const { coat, back, line } = this.#wall;
    const sheet = this.#sheet;
    const { worn } = this.#site.care;
    const { seed } = this.#site;
    const isPlaster = coat === "plaster";
    const tone = new Float32Array(sheet.count);
    const share = new Float32Array(sheet.count * 4);
    for (let i = 0; i < sheet.count; i++) {
      const p = sheet.place(i);
      const [x, y] = placeIn(back, ...p);
      const u = p[0] * 0.9 - p[2] * 0.8;
      const m = smooth(0.42, 0.72, this.#grownAt(p));
      const bare = this.#bareAt(x, y);
      const under = line(x);
      const damp =
        worn *
        0.55 *
        smooth(
          0.56,
          0.74,
          fbm(u * 0.7 + 50, y * 0.6 + seed, 3) + 0.16 * smooth(1, 0, y),
        );
      share.set(
        [
          (1 - m) * (1 - bare) * (1 - damp),
          (1 - m) * bare * (1 - damp),
          m,
          (1 - m) * damp,
        ],
        i * 4,
      );
      const stained =
        0.05 * smooth(2.6, 0.2, y) -
        (0.1 + 0.08 * worn) * smooth(1.1, 0, under - y) -
        0.12 * worn * smooth(1.2, 0, y);
      const drift =
        (fbm(u * 0.5 + seed, y * 0.6, 3) - 0.5) * (isPlaster ? 0.1 : 0.16);
      const leaf = this.#leafAt(u, y, clamp(y / Math.max(2, under)));
      tone[i] =
        lerp(this.#base + stained + drift, leaf, m) -
        (this.#isRuin ? 0.03 : 0) -
        (like.isTurned ? 0.08 * m : 0);
    }
    const second = this.#isBlushing ? R.rosy : R.stone;
    paint.washes.push({
      mesh: sheet,
      rows: [
        this.#row,
        coat === "boards" ? like.wall : second,
        like.mass,
        R.moss,
      ],
      share,
      tone,
      patch: 2.2,
      rough: isPlaster ? 0.05 : 0.09,
    });
  }

  /** The climber as it looks from far off, when its leaves have thinned: a lit crown, a cool foot and soft masses between. */
  #leafAt(u: number, y: number, high: number): number {
    const mass = fbm(u * 0.9 + 5, y * 0.9 + this.#site.seed, 3) - 0.5;
    return (
      -0.17 +
      0.17 * smooth(0.35, 1, high) -
      0.05 * smooth(0.3, 0, high) +
      mass * 0.4
    );
  }

  /** Whether a place is clear of every opening by `pad`. */
  #isClear(x: number, y: number, pad = 0.02): boolean {
    return !this.#holes.some(
      ({ x: at, y: low, w, h, sill }) =>
        Math.abs(at - x) <
          (sill === undefined ? w / 2 : (sill - 0.2) / 2) + pad &&
        y > low - 0.02 &&
        y < low + h,
    );
  }

  /** Whether bare wall stands there. */
  #stands(x: number, y: number): boolean {
    const { line } = this.#wall;
    return (
      y < line(x) - 0.05 &&
      this.#isSeen(this.#joiner.at(x, y, 0.05)) &&
      this.#grownAt(this.#joiner.at(x, y, 0)) < 0.62
    );
  }

  #isBareWall(x: number, y: number, pad?: number): boolean {
    return this.#stands(x, y) && this.#isClear(x, y, pad);
  }

  /** Broad soft washes, so no wall is one flat color. */
  stains(): void {
    const { care, seed } = this.#site;
    const { coat, id, line, back, w } = this.#wall;
    const row = this.#row;
    const crisp = this.#holes
      .filter(({ hasOpenSash }) => hasOpenSash)
      .map((o) => this.#joiner.at(o.x, o.y + 0.6, 0));
    const isPlain = (p: Vec3, y: number, side: number): boolean =>
      y >= 0.2 &&
      this.#isSeen(p) &&
      side >= 0.09 &&
      this.#grownAt(p) <= 0.6 &&
      crisp.every((c) => gapOf(c, p) >= 1.25);
    const per = coat === "plaster" ? 9 : 3;
    scatter(this.#sheet, per, seed + 90 + id, (p, n, draw) => {
      const [x, y] = placeIn(back, ...p);
      const side = w / 2 - Math.abs(x);
      if (!isPlain(p, y, side)) return;
      const b = fbm(p[0] / 1.5 + p[2] + seed, p[1] / 1.3, 3);
      // A wash stops at the corner of its wall.
      const s = Math.min(0.24 + 0.4 * draw(), side);
      const wet = Math.max(
        smooth(1.6, 0.3, y),
        0.6 * smooth(1, 0.2, line(x) - y),
      );
      const isDamp = care.worn > 0.3 && draw() < 0.7 * care.worn * wet;
      const dir: Vec3 = [draw() - 0.5, wobble(draw, 1.6), draw() - 0.5];
      const second = isDamp ? draw() < 0.4 && R.moss : draw() < 0.14 && R.cream;
      const tone = this.#base + 0.01 + (b - 0.5) * 0.17 + wobble(draw, 0.03);
      this.#site.stain(
        draw,
        p,
        n,
        dir,
        [s, s * 0.7],
        second === false ? row : second,
        tone - (isDamp ? 0.08 : 0),
        0.012,
      );
    });
  }

  /** Rain runs off the ends of a sill and leaves two soft tails, gray on a neglected wall and hardly deeper than the wall itself on a kept one. */
  tails(): void {
    const { worn } = this.#site.care;
    const { id, n } = this.#wall;
    const draw = drawsFrom(this.#site.seed + 95 + id);
    const isGray = worn > 0.3;
    const row = isGray ? R.stone : this.#row;
    const from = isGray ? -0.16 - 0.08 * worn : this.#base - 0.09;
    const to = isGray ? -0.06 : this.#base - 0.02;
    const dir = this.#joiner.way(0.05, 1, 0);
    for (const { x, y, sill, hasOpenSash } of this.#holes) {
      if (sill === undefined || hasOpenSash) continue;
      for (const e of [-1, 1]) {
        for (let i = 0; i < 6; i++) {
          const a = i / 6;
          const px = x + e * (sill / 2 - 0.12) + wobble(draw, 0.12);
          const down = a * (0.75 + 0.5 * worn) * (0.7 + 0.5 * draw());
          const p = this.#joiner.at(px, y - 0.1 - down, 0.01);
          const w = 0.2 + 0.12 * draw();
          const h = (0.1 + 0.09 * draw() + 0.1 * a) * 0.8;
          this.#site.stain(draw, p, n, dir, [w, h], row, lerp(from, to, a));
        }
      }
    }
  }

  /** Draws what the wall is made of on a strip above its old top, `foot`. Stains, laps and scallops reach up there from below, and the highest log lies as high as a whole one can. */
  carryOn(foot: (x: number) => number): void {
    const { coat, volume, line } = this.#wall;
    if (coat === "stone") {
      // Every corner of a stone stays under the slope of the roof.
      this.#coursed(peakOf(this.#wall, line, 30), (x, y) =>
        [-0.25, 0.25].every((d) => y + 0.1 < line(x + d)),
      );
    }
    if (coat !== "boards" || volume.skin !== "rough") return;
    const isBare = (x: number, y: number): boolean => this.#isBareWall(x, y);
    const how = { row: this.#row, top: volume.top, isBare };
    boardsAbove(this.#site, this.#wall, how, foot);
  }

  /** The courses of a stone wall, up to `top` and wherever `fits` says. */
  #coursed(top: number, fits: (x: number, y: number) => boolean): void {
    this.#stones(0.012, -0.1, top, {
      course: 0.21,
      long: 0.46,
      tone: -0.05,
      draw: 0.86,
      hasQuoins: true,
      keep: (x, y) => this.#isBareWall(x, y, 0.06) && fits(x, y),
    });
  }

  /** Draws what the wall is made of. */
  fabric(): void {
    const { coat } = this.#wall;
    const top = peakOf(this.#wall, this.#wall.line, 30);
    const isBare = (x: number, y: number): boolean => this.#isBareWall(x, y);
    if (coat === "stone") {
      this.#coursed(top, () => true);
    } else if (coat === "boards") {
      const isPainted = (x: number, y: number): boolean =>
        this.#site.like.wall !== R.timber && this.#cling(x, y) > 0.5;
      boards(this.#site, this.#wall, {
        row: this.#row,
        top,
        isBare,
        ...(this.#isRuin ? { isPainted } : {}),
      });
    } else if (coat === "logs") logs(this.#site, this.#wall, top);
    else if (this.#isRuin) {
      this.#stones(0.012, -0.1, top, {
        course: 0.19,
        long: 0.4,
        tone: -0.08,
        draw: 0.95,
        keep: (x, y) => this.#isBareWall(x, y, 0) && this.#cling(x, y) < 0.5,
      });
    } else this.#limewash(top);
  }

  #stones(z: number, from: number, top: number, how: Fitting): void {
    const { frame, w, id } = this.#wall;
    const seed = this.#site.seed + id * 7;
    const face = {
      frame,
      x: [-w / 2, w / 2],
      y: [from, top],
      z,
      seed,
    } as const;
    masonry(this.#site, face, how);
  }

  /** Limewash worn into flakes close in value, that run down with the rain, and under them, with neglect, the stones. */
  #limewash(top: number): void {
    const { care, t } = this.#site;
    if (care.worn > 0.3) {
      this.#flakes();
      this.#stones(0.02, footOf(this.#site), top, {
        course: 0.16,
        long: 0.33,
        tone: -0.02,
        row: t.stack === "brick" ? R.clay : R.stone,
        keep: (x, y) => this.#goneAt(x, y) > 0.035 && this.#isBareWall(x, y),
      });
    }
    const isLush = isLushOf(this.#site);
    if (isLush || care.worn > 0.05) this.#dabs(isLush ? 24 : 12);
  }

  #flakes(): void {
    const { uses, seed } = this.#site;
    const { back, id, w } = this.#wall;
    const isGone = (p: Vec3): number => {
      const [x, y] = placeIn(back, ...p);
      return this.#goneAt(x, y) >= -0.02 && this.#isBareWall(x, y) ? 1 : 0;
    };
    evenly(this.#sheet, 30 / 16, seed + 88 + id, (q, n, draw) => {
      const { full, p } = patch(q, n, 0.42, isGone);
      // None reaches past the corner.
      const room = w / 2 - Math.abs(placeIn(back, ...p)[0]) - 0.12;
      if (full <= 0.12 || room <= 0.12) return;
      uses.add("flakes", draw, {
        p,
        turn: facing(n, draw() * 6.28),
        full,
        size: Math.min(1, 0.55 + 0.5 * full, room / 0.42),
        mark: 1,
        row: R.stone,
        tone: -0.07,
      });
    });
  }

  /** Small upright dabs close to the color of the wall. */
  #dabs(per: number): void {
    const { paint, seed } = this.#site;
    const foot = footOf(this.#site);
    scatter(this.#sheet, per, seed + 93, (p, n, draw) => {
      const b = fbm(p[0] / 0.9 + p[2] + seed, p[1] / 1.3 + 7, 3);
      if (p[1] < foot || b < 0.57) return;
      if (!this.#isSeen(p) || this.#grownAt(p) > 0.6) return;
      paint.bags.solids.add({
        p,
        n,
        dir: [wobble(draw, 0.7), 1, 0],
        w: 0.06 + 0.1 * draw(),
        h: 0.035 + 0.05 * draw(),
        mark: oneOf([MARK.dab, MARK.blot, MARK.blot3], draw),
        row: this.#row,
        tone: this.#base - 0.015 + (b - 0.65) * 0.12 + wobble(draw, 0.03),
        face: 0,
        lift: 0.008,
        seed: draw(),
      });
    });
  }
}

/** Coats a wall. `grownAt` says how much of a climber there is at a point. */
export function coatOver(
  site: Site,
  wall: Wall,
  sheet: Surface,
  grownAt: Share,
  isSeen: Seen,
): void {
  const coating = new Coating(site, wall, sheet, grownAt, isSeen);
  coating.wash();
  coating.stains();
  if (wall.coat === "plaster") coating.tails();
  coating.fabric();
}

/** Coats the strip that carries a whole wall on up to its roof at `line` with what the wall below is coated with, so no seam shows. */
export function coatAbove(
  site: Site,
  wall: Wall,
  strip: Surface,
  line: (x: number) => number,
  grownAt: Share,
): void {
  const isAbove = (p: Vec3): boolean => {
    const [x, y] = placeIn(wall.back, ...p);
    return y > wall.line(x) - 0.05 && !site.hides(p, wall.volume);
  };
  const coating = new Coating(site, { ...wall, line }, strip, grownAt, isAbove);
  coating.wash();
  coating.carryOn(wall.line);
}
