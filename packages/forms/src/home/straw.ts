// Thatch: short bundles of straw laid in courses down the slope, matt and close in
// value.

import {
  type Vec3,
  add,
  along,
  clamp,
  drawsFrom,
  fbm,
  mix,
  noise,
  oneOf,
  scale,
  smooth,
  sub,
} from "@gaia/numbers";
import { type Draw, gapOf, wobble } from "../beds/chance.ts";
import { R } from "../paint/light.ts";
import { MARK, type Mark } from "../paint/marks.ts";
import { normalized } from "../paint/turns.ts";
import { flatAcross } from "./courses.ts";
import { REED_WIDE } from "./fabric.ts";
import type { RoofSheet } from "./roofsheet.ts";
import type { Run } from "./space.ts";
import { oriented } from "./turns.ts";

class Straw {
  readonly #sheet: RoofSheet;
  readonly #draw: Draw;
  readonly #rows: number;
  readonly #row: number;
  readonly #tone: number;
  readonly #worn: number;
  /** The stretches of each course that whole runs already fill. */
  readonly #laid = new Map<number, Run[]>();

  constructor(sheet: RoofSheet) {
    const { cover, site } = sheet.roofing;
    this.#sheet = sheet;
    this.#draw = drawsFrom(sheet.asked.seed * 7 + 1);
    this.#rows = Math.max(1, Math.round(sheet.asked.deep / sheet.course));
    this.#row = cover.row;
    this.#tone = cover.tone;
    this.#worn = site.care.worn;
  }

  /** The way down the slope. */
  #fallAt(t: number, k: number): Vec3 {
    const low = this.#sheet.at(t, Math.min(1, k + 0.04));
    return normalized(sub(low, this.#sheet.at(t, Math.max(0, k - 0.04))));
  }

  /** The same, strayed. */
  #strayed(t: number, k: number, by: number): Vec3 {
    const draw = this.#draw;
    const stray: Vec3 = [draw() - 0.5, 0, draw() - 0.5];
    return along(this.#fallAt(t, k), stray, by);
  }

  /** Where the years have worn it down to the old layer. */
  #thin(t: number, k: number): number {
    if (this.#worn <= 0.4) return 0;
    const { seed, long, deep } = this.#sheet.asked;
    const here = fbm(t * long * 0.7 + seed + 70, k * deep * 0.6, 3);
    return smooth(0.66, 0.78, here + 0.14 * this.#worn - 0.1);
  }

  /** How far a course wanders from its line, in meters. */
  #wander(t: number, k: number): number {
    const { seed, long, deep } = this.#sheet.asked;
    const drift = fbm(t * long * 0.55 + seed, k * deep * 0.4, 2) - 0.5;
    return 0.9 * this.#sheet.course * drift;
  }

  /** Streaks down the slope. */
  #streak(t: number, k: number, [a, b]: readonly [number, number]): number {
    const { seed, long, deep } = this.#sheet.asked;
    return fbm(t * long * a + seed, k * deep * b, 2) - 0.5;
  }

  #isLaid(j: number, t: number): boolean {
    return (this.#laid.get(j) ?? []).some(([a, b]) => t > a && t < b);
  }

  #stroke(mark: Omit<Mark, "face" | "seed">): void {
    this.#sheet.roofing.site.paint.bags.solids.add({
      ...mark,
      face: 0,
      seed: this.#draw(),
    });
  }

  /** Lays whole runs of a course, wherever the straw is sound. */
  runs(): void {
    const draw = this.#draw;
    for (let j = 1; j <= this.#rows; j++) {
      const k = j / this.#rows;
      const long = gapOf(this.#sheet.at(0, k), this.#sheet.at(1, k));
      const count = Math.floor((long - 0.1) / REED_WIDE);
      const slide = (draw() - 0.5) * (long - count * REED_WIDE - 0.1);
      const laid: Run[] = [];
      this.#laid.set(j, laid);
      for (let i = 0; i < count; i++) {
        const x = long / 2 + slide + (i + 0.5 - count / 2) * REED_WIDE;
        const run = [
          (x - 0.5 * REED_WIDE) / long,
          (x + 0.5 * REED_WIDE) / long,
        ] as const;
        if (this.#run(x / long, k, run, i * 5 + j * 7)) laid.push(run);
      }
    }
  }

  #isSound(t: number, k: number): boolean {
    const sheet = this.#sheet;
    const { deep } = sheet.asked;
    return (
      k >= 0 &&
      sheet.grown(t, k) <= 0.7 &&
      !(sheet.isOpen && sheet.lost(t, k + 0.1 / deep) > -0.05) &&
      sheet.moss(t, k) <= 0.4 &&
      sheet.fresh(t, k) <= 0.1 &&
      this.#thin(t, k) <= 0.4 &&
      !sheet.hides(sheet.at(t, k))
    );
  }

  /** Lays one run, if the straw is sound there, and says whether it is. */
  #run(t: number, k: number, [a, b]: Run, nth: number): boolean {
    const sheet = this.#sheet;
    const { deep, seed } = sheet.asked;
    const endAt = (s: number): number => k - this.#wander(s, k) / deep;
    const end = endAt(t);
    const isSound = [a, t, b].every((s) =>
      [0.02, 0.45].every((up) => this.#isSound(s, end - up / deep)),
    );
    if (!isSound) return false;
    const middle = clamp(end - 0.2 / deep);
    const [left, right] = [sheet.at(a, endAt(a)), sheet.at(b, endAt(b))];
    const n = sheet.normal(t, middle);
    const tone =
      this.#tone +
      sheet.sweep(t, middle) +
      0.07 * this.#streak(t, middle, [1.6, 0.22]);
    sheet.roofing.site.uses.addNth("reed", nth + Math.trunc(seed), {
      p: mix(sheet.at(t, end), scale(add(left, right), 0.5), 0.5),
      turn: oriented(flatAcross(sub(right, left), n), n),
      row: this.#row,
      full: 0.72 + 0.28 * sheet.drawn(t, middle),
      tone,
    });
    return true;
  }

  /** Lays the rest a bundle at a time. One last row hangs over the cut, and gives the eave its uneven line. */
  bundles(): void {
    const { long, isRound, isSmall } = this.#sheet.asked;
    for (let j = 1; j <= this.#rows + 1; j++) {
      const isEave = j > this.#rows;
      const k = isEave ? 1 : j / this.#rows;
      const wide = isRound
        ? long * k * 0.95
        : gapOf(this.#sheet.at(0, k), this.#sheet.at(1, k));
      const step = isEave ? 0.055 : 0.068;
      const n = Math.ceil(Math.max(0.2, wide) / (isSmall ? 0.05 : step));
      for (let i = 0; i < n; i++) {
        const t = clamp((i + this.#draw()) / n, 0.004, 0.996);
        this.#bundle(t, k, j, isEave);
      }
    }
  }

  /** Whether a bundle would stand out of a wall that this roof runs in under. */
  #isIndoors(p: Vec3, t: number, k: number, half: number): boolean {
    const sheet = this.#sheet;
    const top = clamp(k - (0.9 * half) / sheet.asked.deep);
    return sheet.hides(p) || sheet.hides(sheet.at(t, top));
  }

  /** Whether no leaves cover a bundle, and no hole takes its end. */
  #isOpenAt(t: number, k: number, end: number): boolean {
    const sheet = this.#sheet;
    if (sheet.grown(t, k) > 0.7) return false;
    return !sheet.isOpen || sheet.lost(t, end) <= -0.05;
  }

  #bundle(t: number, k0: number, j: number, isEave: boolean): void {
    const sheet = this.#sheet;
    const { deep, isSmall } = sheet.asked;
    const draw = this.#draw;
    const half = isSmall ? 0.09 + 0.06 * draw() : 0.15 + 0.12 * draw();
    const wander = isEave
      ? 0.03 - 0.07 * draw()
      : this.#wander(t, k0) + 0.16 * sheet.course * (draw() - 0.5) * 2;
    const end = Math.min(1 + 0.05 / deep, k0 - wander / deep);
    const k = clamp(end - half / deep);
    if (this.#isLaid(j, t) || end * deep < half * 1.2) return;
    if (!this.#isOpenAt(t, k, end)) return;
    const p = sheet.at(t, k);
    if (this.#isIndoors(p, t, k, half)) return;
    const fresh = sheet.fresh(t, k);
    const bald = this.#thin(t, k) * (1 - fresh);
    if (draw() < 0.75 * bald) return;
    if (!isEave && draw() < 0.75 * sheet.moss(t, k)) return;
    this.#strokes({ t, k, end, half, j, p, fresh, bald, isEave });
  }

  #strokes(bundle: Bundle): void {
    const { t, k, end, half, j, p, fresh, bald, isEave } = bundle;
    const sheet = this.#sheet;
    const { seed, long, deep, isSmall } = sheet.asked;
    const draw = this.#draw;
    const n = sheet.normal(t, k);
    const d = sheet.drawn(t, k);
    const tone =
      this.#tone +
      sheet.sweep(t, k) +
      0.07 * this.#streak(t, k, [1.6, 0.22]) +
      0.05 * fresh -
      0.05 * bald;
    const dir = this.#strayed(t, k, 0.12);
    const lies = { n, dir, mark: MARK.streak };
    if (draw() < 0.55 + 0.45 * d) {
      this.#stroke({
        ...lies,
        p: along(p, n, 0.022),
        w: half,
        h: (isSmall ? 0.06 : 0.085) * (0.7 + 0.6 * draw()),
        row: draw() < 0.9 * fresh ? R.straw : this.#row,
        tone: tone + 0.006 + (draw() - 0.5) * (0.035 + 0.04 * d),
        lift: 0.045 + 0.02 * (1 - j / this.#rows),
      });
    }
    if (isEave || isSmall) return;
    // The shade that a course throws on the next: short dark strokes between the ends, never one line.
    const broken = smooth(0.35, 0.6, noise(t * long * 1.1 + seed, j * 3.7));
    if (draw() >= 0.5 * d * broken) return;
    this.#stroke({
      ...lies,
      p: along(sheet.at(t, clamp(end + 0.05 / deep)), n, 0.02),
      w: 0.05 + 0.06 * draw(),
      h: 0.05 + 0.03 * draw(),
      row: this.#row,
      tone: tone - 0.03 - 0.025 * d,
      lift: 0.04,
    });
  }

  /** Whether straw lies there, clear of leaves, holes and moss. */
  #isPlain(t: number, k: number): boolean {
    const sheet = this.#sheet;
    return (
      sheet.grown(t, k) <= 0.7 &&
      sheet.lost(t, k) <= -0.1 &&
      sheet.moss(t, k) <= 0.5
    );
  }

  /** Single stalks that catch the light here and there. */
  stalks(): void {
    const sheet = this.#sheet;
    const { deep, isRound, isSmall } = sheet.asked;
    const draw = this.#draw;
    const many = this.#sheet.area * (isSmall ? 24 : 14);
    for (let i = 0; i < many; i++) {
      const t = 0.01 + 0.98 * draw();
      const k = isRound ? Math.sqrt(draw()) : draw();
      const j = clamp(Math.ceil(k * this.#rows), 1, this.#rows);
      if (this.#isLaid(j, t) || draw() > 0.3 + 0.7 * sheet.drawn(t, k)) {
        continue;
      }
      if (k * deep < 0.2 || !this.#isPlain(t, k)) continue;
      const p = sheet.at(t, k);
      if (sheet.hides(p)) continue;
      const n = sheet.normal(t, k);
      this.#stroke({
        p: along(p, n, 0.03),
        n,
        dir: this.#strayed(t, k, 0.25),
        w: 0.08 + 0.13 * draw(),
        h: 0.022 + 0.016 * draw(),
        mark: MARK.streak,
        row: this.#row,
        tone:
          this.#tone +
          sheet.sweep(t, k) +
          (draw() < 0.4 ? 0.045 : -0.05) +
          wobble(draw, 0.03),
        lift: 0.07,
      });
    }
  }

  /** Moss lies in soft beds on the side that dries last. */
  beds(): void {
    const sheet = this.#sheet;
    const draw = this.#draw;
    for (let i = 0; i < this.#sheet.area * 150; i++) {
      const t = 0.02 + 0.96 * draw();
      const k = 0.02 + 0.96 * draw();
      const m = sheet.moss(t, k);
      if (m < 0.2 + 0.8 * draw()) continue;
      if (sheet.grown(t, k) > 0.7 || sheet.lost(t, k) > -0.15) continue;
      const p = sheet.at(t, k);
      if (sheet.hides(p)) continue;
      const n = sheet.normal(t, k);
      const s = 0.035 + 0.05 * draw();
      this.#stroke({
        p: along(p, n, 0.03),
        n,
        dir: this.#strayed(t, k, 0.9),
        w: s * 1.2,
        h: s,
        mark: oneOf([MARK.clump, MARK.ragged, MARK.blot], draw),
        row: R.moss,
        tone:
          this.#tone +
          0.06 +
          sheet.sweep(t, k) +
          this.#streak(t, k, [2, 2]) * 0.18 +
          0.04 * m +
          wobble(draw, 0.04),
        lift: 0.075,
      });
    }
  }

  /** Round a hole the straw hangs in loose locks. */
  locks(): void {
    const sheet = this.#sheet;
    const { long, deep } = sheet.asked;
    const draw = this.#draw;
    for (let i = 0; i < long * deep * 200; i++) {
      const t = draw();
      const k = draw();
      const d = sheet.lost(t, k);
      if (d < -0.34 || d > 0.14) continue;
      if (draw() < 0.5 * smooth(-0.1, -0.34, d)) continue;
      const p = sheet.at(t, k);
      if (sheet.hides(p)) continue;
      const n = sheet.normal(t, k);
      const fall = this.#fallAt(t, k);
      this.#stroke({
        p: along(p, n, 0.03 - 0.06 * draw()),
        n,
        dir: add(fall, [wobble(draw, 0.5), -0.4 * draw(), wobble(draw, 0.5)]),
        w: 0.11 + 0.17 * draw(),
        h: 0.05 + 0.05 * draw(),
        mark: MARK.streak,
        row: draw() < 0.2 ? R.straw : this.#row,
        tone:
          this.#tone - 0.07 - 0.1 * smooth(-0.3, 0.05, d) + wobble(draw, 0.1),
        lift: 0.03,
      });
    }
  }

  /** Some of the battens that carried the straw still cross a hole. */
  battens(): void {
    const sheet = this.#sheet;
    const { long, deep } = sheet.asked;
    const draw = this.#draw;
    const joiner = sheet.roofing.site.joiner();
    const step = 0.24 / long;
    const at = (t: number, k: number): Vec3 =>
      add(sheet.at(t, k), [0, -0.16, 0]);
    for (let k = 0.5 / deep; k < 1; k += 0.46 / deep) {
      const tone = -0.2 + 0.08 * draw();
      const miss = draw() * 20;
      for (let a = 0; a < 1 - step; a += step) {
        const lost = Math.max(sheet.lost(a, k), sheet.lost(a + step, k));
        if (lost < -0.12 || noise(a * long * 0.9 + miss, k * 9) < 0.42) {
          continue;
        }
        const [from, to] = [at(a, k), at(a + step, k)];
        if (sheet.hides(from) || sheet.hides(to)) continue;
        joiner.bar(from, to, 0.05, R.timber, tone, 0.03);
      }
    }
  }
}

/** One bundle: where it lies, its lower end and half its length, all as shares of the slope but the last. */
interface Bundle {
  readonly t: number;
  readonly k: number;
  readonly end: number;
  readonly half: number;
  readonly j: number;
  readonly p: Vec3;
  readonly fresh: number;
  readonly bald: number;
  readonly isEave: boolean;
}

export function straw(sheet: RoofSheet): void {
  const { isSmall, isRound, gone } = sheet.asked;
  const work = new Straw(sheet);
  if (!isSmall && !isRound) work.runs();
  work.bundles();
  work.stalks();
  work.beds();
  if (!sheet.isOpen) return;
  work.locks();
  if (gone < 0.75) work.battens();
}
