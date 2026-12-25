// The thickness of a broken wall: its inner face, its ragged top, and the reveals
// of its openings.

import { type Vec3, drawsFrom, fbm, lerp, smooth } from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import { planeOf } from "../bodies.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { type Surface, gridOf } from "../surface.ts";
import type { Matrix4 } from "../three.ts";
import { climbOver, garland } from "./climbing.ts";
import { carved } from "./fields.ts";
import type { Joiner } from "./joiner.ts";
import { masonry } from "./masonry.ts";
import { allFacing } from "./sheets.ts";
import type { Cut, Site } from "./site.ts";
import { type Run, frameAt, outOf, placeIn, steps, within } from "./space.ts";
import { oak } from "./timber.ts";
import type { Side } from "./volumes.ts";
import type { Wall } from "./walls.ts";
import { peakOf, wallSheet } from "./wallsheet.ts";

class Breach {
  readonly #site: Site;
  readonly #wall: Wall;
  readonly #joiner: Joiner;
  readonly #cuts: readonly Cut[];
  readonly #isWooden: boolean;
  /** How thick it is. A wall of boards is a thin thing. */
  readonly #thick: number;
  readonly #row: number;
  /** The floor of the room upstairs. */
  readonly #loft: number;
  readonly #draw: Draw;
  /** Its inner face, and a frame on it, whose x runs the other way. */
  readonly #sheet: Surface;
  readonly #inside: Matrix4;

  constructor(site: Site, wall: Wall, cuts: readonly Cut[]) {
    const { coat } = wall;
    this.#site = site;
    this.#wall = wall;
    this.#joiner = site.joiner(wall.frame);
    this.#cuts = cuts;
    this.#isWooden = coat === "boards" || coat === "logs";
    this.#thick = coat === "boards" ? 0.12 : 0.34;
    this.#row = this.#isWooden ? R.timber : R.stone;
    this.#loft = site.t.floor + 0.25;
    this.#draw = drawsFrom(site.seed + 900 + wall.id);
    this.#sheet = wallSheet(site, wall, (x) => wall.line(x) - 0.02, cuts, {
      z: -this.#thick,
      isInner: true,
    });
    this.#inside = within(wall.frame, frameAt(0, 0, -this.#thick, Math.PI));
  }

  #isOpen(x: number, y: number, mx = 0.1, my = mx / 2): boolean {
    return this.#cuts.some(
      (c) => x > c.x0 - mx && x < c.x1 + mx && y > c.y0 - my && y < c.y1 + my,
    );
  }

  /** Limewash that still clings in the rooms people lived in, more of it high up, out of the rain that beats in. */
  #lime(x: number, y: number): number {
    const { seed } = this.#site;
    const loft = this.#loft;
    const dry = 0.12 * smooth(0.2, 1.2, y) * smooth(loft + 0.5, loft - 0.2, y);
    const here = fbm(x * 0.55 + this.#wall.id * 7 + seed, y * 0.6, 3);
    return smooth(0.47, 0.62, here + dry - 0.05);
  }

  /** Ivy that comes over the top and hangs down inside. */
  #hang(x: number, y: number): number {
    const { like, seed } = this.#site;
    if (like.climb < -0.3) return 0;
    const { line, id } = this.#wall;
    return smooth(
      0.4,
      0.66,
      0.2 +
        0.5 * smooth(1.9, 0, line(x) - y) +
        0.25 * smooth(0.8, 0, y) +
        (fbm(x * 0.9 + id * 3, y * 0.7 + seed, 3) - 0.5) * 1.3,
    );
  }

  inner(): void {
    const { paint, like } = this.#site;
    const { line, back, id } = this.#wall;
    const sheet = this.#sheet;
    if (sheet.index.length === 0) return;
    const share = new Float32Array(sheet.count * 4);
    const tone = new Float32Array(sheet.count);
    for (let i = 0; i < sheet.count; i++) {
      const [x, y] = placeIn(back, ...sheet.place(i));
      const m = this.#hang(x, y);
      const c = this.#isWooden ? 0 : this.#lime(x, y);
      const wet = fbm(x * 0.8 + 9, y * 0.7 + id, 3) + 0.22 * smooth(1.1, 0, y);
      const damp = 0.5 * smooth(0.5, 0.7, wet);
      share.set(
        [
          (1 - m) * (1 - c) * (1 - damp),
          (1 - m) * c * (1 - damp),
          m,
          (1 - m) * damp,
        ],
        i * 4,
      );
      const drift = (fbm(x * 0.6 + id, y * 0.6, 3) - 0.5) * 0.2;
      tone[i] = lerp(
        -0.13 + drift - 0.08 * smooth(1.2, 0, y),
        -0.1 + 0.14 * smooth(1.6, 0, line(x) - y),
        m,
      );
    }
    const rows = [this.#row, R.cream, like.mass, R.moss];
    paint.washes.push({
      mesh: sheet,
      row: this.#row,
      rows,
      share,
      tone,
      patch: 1.6,
      rough: 0.12,
    });
  }

  /** The ivy inside. */
  ivy(): void {
    const { like, seed } = this.#site;
    const { back, id } = this.#wall;
    if (like.climb < -0.3 || this.#sheet.index.length === 0) return;
    climbOver(this.#site, this.#sheet, {
      per: 260,
      seed: seed + 930 + id,
      cover: (p) => {
        const [x, y] = placeIn(back, ...p);
        return y < 0.05 ? 0 : this.#hang(x, y);
      },
      fray: 0.3,
      olive: 0.16,
      contrast: 0.8,
    });
  }

  /** Its ragged top. */
  cap(): void {
    const { w, line, back, isOn } = this.#wall;
    const across = Math.ceil(w / 0.17);
    const top = gridOf(
      (a, b) => {
        const x = lerp(-w / 2, w / 2, a);
        return this.#joiner.at(x, line(x) - 0.01, -b * this.#thick);
      },
      across,
      1,
    );
    const mesh = carved(allFacing(top, [0, 1, 0]), (p) => {
      const [x, y] = placeIn(back, ...p);
      const isCut = this.#cuts.some(
        (c) => x > c.x0 && x < c.x1 && y < c.y1 + 0.1,
      );
      return y > 0.1 && isOn(x) && !isCut;
    });
    this.#site.paint.washes.push({
      mesh,
      row: this.#row,
      shift: -0.02,
      patch: 0.7,
      rough: 0.16,
    });
  }

  /** What shows on its inner face: stones, or studs. */
  inside(): void {
    if (this.#isWooden) {
      this.#laps();
      if (this.#wall.coat === "boards") this.#studs();
      return;
    }
    const { w, line, isOn, id, side } = this.#wall;
    const peak = peakOf(this.#wall, line, 30);
    masonry(
      this.#site,
      {
        frame: this.#inside,
        x: [-w / 2, w / 2],
        y: [0, peak],
        z: 0.012,
        seed: this.#site.seed + id * 9,
      },
      {
        course: 0.2,
        long: 0.4,
        row: this.#row,
        tone: -0.12,
        draw: 0.9,
        keep: (x, y) =>
          isOn(-x) &&
          y < line(-x) - 0.08 &&
          !this.#isOpen(-x, y) &&
          this.#lime(-x, y) < 0.5 &&
          this.#hang(-x, y) < 0.6,
      },
    );
    if (peak > this.#loft + 0.5 && side === undefined) this.#sockets();
  }

  /** A line of sockets where the floor of the upper room was let into the wall, and the stub of a joist in one or two. */
  #sockets(): void {
    const { w, line, isOn } = this.#wall;
    const loft = this.#loft;
    const draw = this.#draw;
    const joiner = this.#site.joiner(this.#inside);
    for (let x = -w / 2 + 0.5; x < w / 2 - 0.4; x += 0.52) {
      const isWhole = isOn(x) && line(x) >= loft + 0.35;
      if (!isWhole || this.#isOpen(x, loft, 0.16)) continue;
      this.#site.paint.bags.solids.add({
        p: joiner.at(-x, loft, 0.02),
        n: outOf(this.#inside),
        dir: joiner.way(1, 0, 0),
        w: 0.085,
        h: 0.3,
        mark: MARK.flat,
        row: R.stone,
        tone: -0.4,
        face: 0,
        lift: 0.014,
        seed: draw(),
      });
      if (draw() >= 0.3) continue;
      const end: Vec3 = [-x + 0.05, loft - 0.03, 0.3 + 0.7 * draw()];
      const how = { isSplit: true };
      oak(this.#site, joiner, [-x, loft, -0.1], end, 0.13, how);
    }
  }

  /** The boards or the logs behind, drawn by their gaps. */
  #laps(): void {
    const { w, line, coat } = this.#wall;
    const step = coat === "logs" ? 0.27 : 0.19;
    for (let y = 0.2; y < 7; y += step) {
      for (let x = -w / 2 + 0.2; x < w / 2 - 0.2; x += 0.45) {
        const isGone = [-0.27, 0, 0.27].some(
          (d) => y + 0.1 > line(-x - d) || this.#isOpen(-x - d, y, 0.05, 0),
        );
        if (!isGone) this.#lap(x, y, coat === "logs");
      }
    }
  }

  #lap(x: number, y: number, isLog: boolean): void {
    const { solids } = this.#site.paint.bags;
    const draw = this.#draw;
    const joiner = this.#site.joiner(this.#inside);
    const lie = {
      n: outOf(this.#inside),
      dir: joiner.way(1, 0, 0),
      w: 0.3,
      face: 0,
    };
    if (isLog || draw() < 0.7) {
      const drift = fbm(x * 0.7 + this.#wall.id, y, 2) - 0.5;
      solids.add({
        ...lie,
        p: joiner.at(x, y + 0.09, 0.012),
        h: isLog ? 0.36 : 0.32,
        mark: MARK.flat,
        row: draw() < 0.3 ? R.bark : R.timber,
        tone: -0.15 + drift * 0.2,
        lift: 0.006,
        seed: draw(),
      });
    }
    solids.add({
      ...lie,
      p: joiner.at(x, y, 0.016),
      h: isLog ? 0.03 : 0.015,
      mark: MARK.streak,
      row: isLog ? R.moss : R.timber,
      tone: -0.3,
      lift: 0.012,
      seed: draw(),
    });
  }

  /** The studs that boards were nailed to. A stud outlasts its boards. */
  #studs(): void {
    const { w, line, isOn, end, volume } = this.#wall;
    const { up } = this.#site.ruinOf(volume);
    const isUp = end !== undefined && up?.[end] === true;
    const draw = this.#draw;
    const joiner = this.#site.joiner(this.#inside);
    const plate = volume.h - 0.08;
    const past = (): number => (draw() < 0.55 ? 0.3 + 0.9 * draw() : 0);
    for (let x = -w / 2 + 0.12; x < w / 2; x += 0.62) {
      if (!isOn(-x) || this.#isOpen(-x, 1.2, 0.05, 0)) continue;
      const y = line(-x);
      const tall = isUp ? y - 0.15 : Math.min(plate, y + past());
      if (tall < 0.6) continue;
      oak(this.#site, joiner, [x, -0.1, 0.05], [x, tall, 0.05], 0.12, {
        bow: 0.015,
        isSplit: tall < plate - 0.1 && !isUp,
        taper: 0.95,
      });
    }
  }

  /** Its ends, where it met another wall or ran on into the house: the same courses, seen end on. */
  ends(runs: readonly Run[]): void {
    for (const [a, b] of runs) {
      this.#end(a, -1);
      this.#end(b, 1);
    }
  }

  #end(x: number, s: Side): void {
    const { frame: outer, line, id } = this.#wall;
    const thick = this.#thick;
    const top = line(x) - 0.01;
    const frame = within(outer, frameAt(x, 0, -thick / 2, (s * Math.PI) / 2));
    this.#site.paint.washes.push({
      mesh: planeOf(thick, top + 1.2, 1, 14)
        .shifted(0, (top - 1.2) / 2, 0)
        .under(frame),
      row: this.#row,
      shift: -0.07,
      patch: 0.7,
      rough: 0.16,
    });
    if (this.#isWooden) return;
    masonry(
      this.#site,
      {
        frame,
        x: [-thick / 2, thick / 2],
        y: [0, top],
        z: 0.012,
        seed: this.#site.seed + id * 9 + s,
      },
      { course: 0.2, long: 0.3, row: this.#row, tone: -0.06, draw: 1 },
    );
  }

  reveals(): void {
    const { line, isOn } = this.#wall;
    for (const cut of this.#cuts) {
      const top = Math.min(cut.y1, line((cut.x0 + cut.x1) / 2));
      const stands = isOn(cut.x0 - 0.05) && isOn(cut.x1 + 0.05);
      if (top - cut.y0 < 0.2 || !stands) continue;
      this.#jamb(cut, -1, Math.min(top, line(cut.x0)));
      this.#jamb(cut, 1, Math.min(top, line(cut.x1)));
      this.#sill(cut);
      this.#head(cut);
    }
  }

  /** One side of an opening, with long and short stones up it. */
  #jamb({ x0, x1, y0 }: Cut, s: Side, top: number): void {
    const x = s < 0 ? x0 : x1;
    const thick = this.#thick;
    const size: Vec3 = [0.05, top - y0, thick];
    const at: Vec3 = [x + s * 0.02, (y0 + top) / 2, -thick / 2];
    this.#joiner.box(at, size, this.#row, -0.1);
    if (this.#isWooden) return;
    let isLong = true;
    for (let y = y0; y < top - 0.1; y += 0.24) {
      const [off, long] = isLong ? [0.15, 0.3] : [0.1, 0.2];
      this.#joiner.box(
        [x + s * off, y + 0.12, -0.02],
        [long, 0.22, 0.1],
        R.stone,
        (this.#draw() - 0.5) * 0.1,
      );
      isLong = !isLong;
    }
  }

  #sill({ x0, x1, y0 }: Cut): void {
    if (y0 <= 0.3) return;
    const thick = this.#thick;
    this.#joiner.box(
      [(x0 + x1) / 2, y0 - 0.05, -thick / 2 + 0.05],
      [x1 - x0 + 0.3, 0.12, thick + 0.1],
      this.#row,
      0.02,
    );
  }

  /** What carries the wall over an opening: an arch, a lintel of stone or an oak beam. */
  #head({ x0, x1, y1, isArched }: Cut): void {
    const middle = (x0 + x1) / 2;
    const wide = x1 - x0;
    const thick = this.#thick;
    if (this.#wall.line(middle) <= y1 + 0.25) return;
    if (this.#isWooden) {
      const [a, b]: [Vec3, Vec3] = [
        [x0 - 0.24, y1 + 0.08, 0.02],
        [x1 + 0.24, y1 + 0.06, 0.02],
      ];
      oak(this.#site, this.#joiner, a, b, 0.17, { bow: 0.012, taper: 0.95 });
      return;
    }
    if (!isArched) {
      this.#joiner.box(
        [middle, y1 + 0.07, -thick / 2 + 0.04],
        [wide + 0.44, 0.17, thick + 0.04],
        R.stone,
        0.02,
      );
      return;
    }
    for (const a of steps(8, (k) => lerp(0.12, Math.PI - 0.12, k))) {
      this.#joiner.box(
        [
          middle + Math.cos(a) * (wide / 2 + 0.06),
          y1 - wide * 0.28 + Math.sin(a) * wide * 0.42,
          -thick / 2 + 0.03,
        ],
        [0.2, 0.17, thick + 0.06],
        R.stone,
        0.02 + (this.#draw() - 0.5) * 0.1,
        a,
      );
    }
  }

  /** Loose stones along the break. */
  loose(): void {
    if (this.#isWooden) return;
    const { w, line, top, isOn } = this.#wall;
    const draw = this.#draw;
    const isFree = (x: number): boolean =>
      isOn(x - 0.15) &&
      isOn(x + 0.15) &&
      line(x) <= top(x) - 0.3 &&
      !this.#cuts.some((c) => x > c.x0 - 0.1 && x < c.x1 + 0.1);
    for (let x = -w / 2 + 0.1; x < w / 2 - 0.1; x += 0.22 + 0.2 * draw()) {
      if (draw() < 0.4 || !isFree(x)) continue;
      const z = -this.#thick * (0.3 + 0.4 * draw());
      const size: Vec3 = [
        0.2 + 0.18 * draw(),
        0.16 + 0.06 * draw(),
        0.2 + 0.1 * draw(),
      ];
      const tone = wobble(draw, 0.12);
      const roll = wobble(draw, 0.3);
      this.#joiner.box([x, line(x) + 0.05, z], size, R.stone, tone, roll);
    }
  }

  /** Ivy that hangs over the break. */
  overhang(): void {
    const { w, line, n, id, volume } = this.#wall;
    const edge = steps(24, (a) => {
      const x = lerp(-w / 2, w / 2, a);
      return this.#joiner.at(x, line(x) + 0.04, -0.12);
    });
    garland(this.#site, edge, this.#site.seed + 950 + id, {
      per: 230,
      drop: 0.55,
      bare: 0.36,
      n: [n[0], 0.7, n[2]],
      self: volume,
    });
  }
}

/** Shows how thick a broken wall is. */
export function breach(site: Site, wall: Wall, cuts: readonly Cut[]): void {
  const work = new Breach(site, wall, cuts);
  work.inner();
  work.cap();
  work.inside();
  work.ivy();
  work.ends(wall.runs ?? []);
  work.reveals();
  work.loose();
  work.overhang();
}
