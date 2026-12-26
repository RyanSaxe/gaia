// Weatherboards: a long soft line under each lap, and boards that weathered each in
// its own way. The gable is shingled in scallops.

import { type Vec3, drawsFrom, fbm, lerp, noise, smooth } from "@gaia/numbers";
import { type Draw, UP, wobble } from "../beds/chance.ts";
import { R } from "../paint/light.ts";
import { MARK, type Mark } from "../paint/marks.ts";
import type { Turn } from "../paint/turns.ts";
import { footOf } from "./creeper.ts";
import { LAPS } from "./fabric.ts";
import type { Joiner } from "./joiner.ts";
import type { Site } from "./site.ts";
import { oriented } from "./turns.ts";
import type { Run } from "./space.ts";
import type { Wall } from "./walls.ts";

interface Boarding {
  readonly row: number;
  /** How high the wall goes. */
  readonly top: number;
  /** Whether bare wall stands there. */
  readonly isBare: (x: number, y: number) => boolean;
  /** Where paint still clings to the boards of a ruin. */
  readonly isPainted?: (x: number, y: number) => boolean;
}

/** One length of a board. */
interface Length {
  readonly c: number;
  readonly y: number;
  readonly len: number;
  readonly j: number;
  /** What sets this board apart from the next. */
  readonly own: number;
  readonly isAged: boolean;
  readonly isButt: boolean;
}

class Boards {
  readonly #site: Site;
  readonly #wall: Wall;
  readonly #joiner: Joiner;
  readonly #how: Boarding;
  readonly #draw: Draw;
  readonly #along: Vec3;
  readonly #turn: Turn;
  /** Where the scallops begin. */
  readonly #scaled: number;
  readonly #foot: number;
  /** The stretches of each lap that runs of boards already fill. */
  readonly #laid = new Map<number, Run[]>();

  constructor(site: Site, wall: Wall, how: Boarding) {
    this.#site = site;
    this.#wall = wall;
    this.#joiner = site.joiner(wall.frame);
    this.#how = how;
    this.#draw = drawsFrom(site.seed + 300 + wall.id);
    this.#along = this.#joiner.way(1, 0, 0);
    this.#turn = oriented(this.#along, wall.n);
    this.#scaled = wall.isGable ? wall.volume.h + 0.1 : 99;
    this.#foot = footOf(site);
  }

  #stroke(mark: Omit<Mark, "n" | "face" | "seed">): void {
    this.#site.paint.bags.solids.add({
      ...mark,
      n: this.#wall.n,
      face: 0,
      seed: this.#draw(),
    });
  }

  /** Rough sheds are boarded upright. One board has one tone, from the ground to the eave. */
  upright(): void {
    const { w, line } = this.#wall;
    const { isBare, isPainted } = this.#how;
    const draw = this.#draw;
    const isOld = isPainted !== undefined;
    const m = Math.round(w / 0.2);
    for (let i = 0; i <= m; i++) {
      const x = lerp(-w / 2 + 0.03, w / 2 - 0.03, i / m);
      const tone = wobble(draw, 0.09) - (isOld ? 0.17 : 0);
      for (let from = 0.1; from < line(x); from += 0.42) {
        const y = from + 0.2 * draw();
        if (!isBare(x, y)) continue;
        this.#upright([x, y], 0.24, tone, isOld ? -0.42 : -0.26);
      }
    }
  }

  /** One length of an upright board, `half` a length up and down from its middle, and the joint beside it. */
  #upright(
    [x, y]: readonly [number, number],
    half: number,
    tone: number,
    joint: number,
  ): void {
    const { row } = this.#how;
    const draw = this.#draw;
    if (draw() < 0.7) {
      this.#stroke({
        p: this.#joiner.at(x + 0.05, y, 0.012),
        dir: UP,
        w: half + 0.02,
        h: 0.3,
        mark: MARK.flat,
        row,
        tone: -0.09 + tone + wobble(draw, 0.02),
        lift: 0.008,
      });
    }
    this.#stroke({
      p: this.#joiner.at(x - 0.045, y, 0.02),
      dir: [0.01, 1, 0],
      w: half,
      h: 0.011,
      mark: MARK.streak,
      row,
      tone: joint,
      lift: 0.014,
    });
  }

  /** Carries upright boards on over a strip from `foot` to the top line, each by one length that ends there. */
  tips(foot: (x: number) => number): void {
    const { w, line } = this.#wall;
    const draw = this.#draw;
    const m = Math.round(w / 0.2);
    for (let i = 0; i <= m; i++) {
      const x = lerp(-w / 2 + 0.03, w / 2 - 0.03, i / m);
      const tone = wobble(draw, 0.09);
      // Its lower corner would come out through a steep roof first.
      const [low, high] = [
        foot(x) - 0.12,
        Math.min(line(x - 0.1), line(x + 0.2)),
      ];
      const y = (low + high) / 2;
      if (high > low + 0.05 && this.#how.isBare(x, y)) {
        this.#upright([x, y], (high - low) / 2, tone, -0.26);
      }
    }
  }

  /** Boards come away in places, several together, where the wet got in. */
  #isSlipped(c: number, y: number, j: number): boolean {
    const { seed, care } = this.#site;
    if (care.worn <= 0.4) return false;
    const wet = fbm(c * 0.55 + seed, y * 0.75 + this.#wall.id * 3, 3);
    const own = 0.05 * (noise(c * 1.1 + j * 5, seed + j) - 0.5);
    return wet + own > 0.83 - 0.09 * care.worn;
  }

  /** The low courses are bleached by sun and rain, the high ones deeper under the eave. */
  #sunned(c: number, y: number, j: number): number {
    const at = y * 0.5 + this.#site.seed + this.#wall.id;
    const drift = (fbm(c * 0.35 + j * 0.31, at, 3) - 0.5) * 0.1;
    return -0.09 + 0.07 * smooth(2.6, 0.5, y) + drift;
  }

  get #top(): number {
    return Math.min(this.#how.top, this.#scaled);
  }

  /** Lays runs of three laps wherever nothing is missing. */
  runs(): void {
    const { w, id } = this.#wall;
    const { lap, rows, wide } = LAPS;
    const draw = this.#draw;
    const count = Math.floor((w - 0.1) / wide);
    const shift = wobble(draw, w - 0.1 - count * wide);
    if (this.#how.isPainted !== undefined) return;
    let y = this.#foot + 0.1 + lap;
    for (let j = 0; y + lap < this.#top; j += rows) {
      for (let i = 0; i < count; i++) {
        const x = shift + (i + 0.5 - count / 2) * wide;
        if (!this.#isSound(x, y, j)) continue;
        for (let b = j; b < j + rows; b++) {
          const had = this.#laid.get(b) ?? [];
          this.#laid.set(b, [...had, [x - wide / 2, x + wide / 2]]);
        }
        this.#site.uses.addNth("laps", i * 5 + j * 3 + id * 7, {
          p: this.#joiner.at(x, y, 0),
          turn: this.#turn,
          row: this.#how.row,
          tone: this.#sunned(x, y, j + 1) + wobble(draw, 0.02),
        });
      }
      y += lap * rows;
    }
  }

  #isSound(x: number, y: number, j: number): boolean {
    return [-0.5, -0.3, -0.1, 0.1, 0.3, 0.5].every((a) =>
      [-1, 0, 1].every((b) => {
        const [px, py] = [x + a * LAPS.wide, y + b * LAPS.lap];
        return this.#how.isBare(px, py) && !this.#isSlipped(px, py, j + 1 + b);
      }),
    );
  }

  /** Lays one long board after another. The brush runs along each in overlapping strokes, so only its tone and its butt end part it from the next. */
  singles(): void {
    const { w } = this.#wall;
    const { care } = this.#site;
    const draw = this.#draw;
    const isNew = this.#how.isPainted === undefined;
    let y = this.#foot + 0.1;
    for (let j = 0; y < this.#top; j++) {
      const laid = this.#laid.get(j) ?? [];
      let end = -w / 2 - draw() * 2;
      let own = 0;
      let isAged = false;
      let x = -w / 2 + 0.02;
      while (x < w / 2 - 0.02) {
        const from = x;
        const run = laid.find(([a, b]) => from > a - 0.03 && from < b - 0.01);
        if (run) {
          x = run[1];
          continue;
        }
        const next = laid.find(([a]) => a > from);
        const room = next ? next[0] - from : 9;
        const len = Math.min(0.3 + 0.35 * draw(), w / 2 - from, room);
        const isButt = from >= end;
        if (isButt) {
          end = from + 1.6 + 2 * draw();
          own = wobble(draw, 0.05);
          isAged = isNew && draw() < 0.3 * care.worn - 0.1;
        }
        x += len;
        this.#length({ c: from + len / 2, y, len, j, own, isAged, isButt });
      }
      y += LAPS.lap;
    }
  }

  #length(length: Length): void {
    const { c, y, len, j } = length;
    const { isBare, isPainted } = this.#how;
    if (![0, -0.45, 0.45].every((k) => isBare(c + len * k, y))) return;
    if (this.#isSlipped(c, y, j)) {
      this.#stroke({
        p: this.#joiner.at(c, y, 0.015),
        dir: this.#along,
        w: len * 0.6,
        h: LAPS.lap * 1.7,
        mark: MARK.flat,
        row: isPainted ? R.bark : R.timber,
        tone: isPainted ? -0.33 : -0.27,
        lift: 0.01,
      });
      return;
    }
    const isKept = isPainted?.(c, y) ?? false;
    const lost = isKept ? -0.09 : -0.18;
    const tone = this.#sunned(c, y, j) + (isPainted ? lost : 0) + length.own;
    this.#face(length, tone, isKept);
    this.#lap(length, tone);
  }

  /** The wash holds the color and the edge of every shadow. A stroke of the brush lies on it only here and there. */
  #face({ c, y, len, isAged }: Length, tone: number, isKept: boolean): void {
    const { care, like } = this.#site;
    const { w } = this.#wall;
    const { lap } = LAPS;
    const draw = this.#draw;
    const kept = isKept ? like.wall : this.#how.row;
    const row = isAged ? R.timber : kept;
    if (draw() < 0.16 + 0.4 * care.worn || isAged) {
      this.#stroke({
        p: this.#joiner.at(c, y - 0.01, 0.012),
        dir: this.#along,
        w: Math.min(len * 0.78, w / 2 - Math.abs(c)),
        h: lap * (isAged ? 1.95 : 1.2 + 0.6 * draw()),
        mark: MARK.flat,
        row,
        tone,
        lift: 0.008,
      });
    }
    if (draw() >= 0.6) return;
    const px = c + wobble(draw, len) * 0.4;
    this.#stroke({
      p: this.#joiner.at(px, y + (draw() - 0.6) * lap * 0.6, 0.014),
      dir: this.#along,
      w: len * (0.3 + 0.4 * draw()),
      h: 0.008 + 0.014 * draw(),
      mark: MARK.streak,
      row,
      tone: tone + (draw() - 0.4) * 0.13,
      lift: 0.0125,
    });
  }

  /** The shade under the lap above, broad and soft, with a firm line where the boards meet. */
  #lap({ c, y, len, isButt }: Length, tone: number): void {
    const { lap } = LAPS;
    const line = { mark: MARK.streak, row: this.#how.row };
    this.#stroke({
      ...line,
      p: this.#joiner.at(c, y + (lap / 2 - 0.032), 0.016),
      dir: this.#along,
      w: len * 0.85,
      h: 0.036,
      tone: tone - 0.09,
      lift: 0.0115,
    });
    this.#stroke({
      ...line,
      p: this.#joiner.at(c, y + lap / 2, 0.02),
      dir: this.#along,
      w: len * 0.85,
      h: 0.012 + 0.005 * this.#draw(),
      tone: tone - 0.21,
      lift: 0.015,
    });
    if (!isButt) return;
    this.#stroke({
      ...line,
      p: this.#joiner.at(c - len / 2, y, 0.018),
      dir: UP,
      w: lap * 0.5,
      h: 0.009,
      tone: tone - 0.18,
      lift: 0.015,
    });
  }

  /** Lays the scallops from the top down, so each course overlaps the one below it and throws a little shade there. */
  scallops(): void {
    const { w, line } = this.#wall;
    const { top, isBare, row } = this.#how;
    const { seed } = this.#site;
    const draw = this.#draw;
    const rows = Math.max(0, Math.floor((top - this.#scaled) / 0.15));
    for (let j = rows; j >= 0; j--) {
      const y = this.#scaled + j * 0.15;
      for (let x = -w / 2 + (j % 2) * 0.095; x < w / 2; x += 0.19) {
        if (y > line(x) - 0.05 || !isBare(x, y)) continue;
        const drift = (fbm(x * 0.8, y * 0.9 + seed, 3) - 0.5) * 0.22;
        const tone = -0.07 + drift + wobble(draw, 0.07);
        const lift = 0.01 + 0.0012 * j;
        const px = x + wobble(draw, 0.02);
        const shingle = { dir: this.#along, mark: MARK.dab, row };
        this.#stroke({
          ...shingle,
          p: this.#joiner.at(px, y + 0.03, 0.012),
          w: 0.13,
          h: 0.23,
          tone: tone - 0.13,
          lift,
        });
        this.#stroke({
          ...shingle,
          p: this.#joiner.at(px, y + 0.056, 0.013),
          w: 0.122,
          h: 0.225,
          tone,
          lift: lift + 0.0006,
        });
      }
    }
  }
}

/** Carries the boards of a rough wall on up from where it ended, at `foot`. */
export const boardsAbove = (
  site: Site,
  wall: Wall,
  how: Boarding,
  foot: (x: number) => number,
): void => new Boards(site, wall, how).tips(foot);

export function boards(site: Site, wall: Wall, how: Boarding): void {
  const work = new Boards(site, wall, how);
  if (wall.volume.skin === "rough") {
    work.upright();
    return;
  }
  work.runs();
  work.singles();
  work.scallops();
}
