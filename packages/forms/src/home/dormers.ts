// Dormers: a window that lifts the roof like an eyelid, or a small gable of its own.

import { wobble } from "../beds/chance.ts";
import { type Vec3, fbm, lerp, sub } from "@gaia/numbers";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import { normalized } from "../paint/turns.ts";
import { scatter } from "../scatter.ts";
import { type Surface, gridOf } from "../surface.ts";
import type { Matrix4 } from "../three.ts";
import { climbOver, garland } from "./climbing.ts";
import type { Dormers } from "./draft.ts";
import type { Joiner } from "./joiner.ts";
import type { PorchRoof } from "./porch.ts";
import type { Roofing } from "./roofing.ts";
import { allFacing, flipped, toned } from "./sheets.ts";
import type { Site } from "./site.ts";
import { roofOver } from "./slopes.ts";
import { frameAt, placeIn, steps, within } from "./space.ts";
import { SIDES, type Slope, Span } from "./volumes.ts";
import { glaze } from "./window.ts";

/** Half the width of a dormer. */
const HALF = 1.05 / 2;

/** One dormer about to be built. */
interface Dormer {
  readonly frame: Matrix4;
  readonly joiner: Joiner;
  /** How high its straight sides go, and how far it runs back to the ridge. */
  readonly high: number;
  readonly deep: number;
  readonly seed: number;
}

/** How high the wall of a dormer is there. */
const topOf = (
  { t }: Site,
  isEyelid: boolean,
  high: number,
  x: number,
): number =>
  isEyelid
    ? high + Math.sqrt(Math.max(0, HALF * HALF - x * x))
    : high + 0.12 + Math.min(0.62, t.pitch * 0.55) * (1 - Math.abs(x) / HALF);

class Row {
  readonly #roofing: Roofing;
  readonly #site: Site;
  readonly #porch: PorchRoof;
  readonly #asked: Dormers;
  readonly #slope: Slope;
  readonly #isEyelid: boolean;
  /** Where those that stand already are along the ridge. */
  readonly #had: number[] = [];

  constructor(roofing: Roofing, porch: PorchRoof, asked: Dormers) {
    this.#roofing = roofing;
    this.#site = roofing.site;
    this.#porch = porch;
    this.#asked = asked;
    this.#slope = asked.on.slopes[asked.side] as Slope;
    this.#isEyelid = roofing.site.t.hood === "round";
  }

  build(): void {
    const { on: v, many } = this.#asked;
    const wanted = Math.round(many * this.#site.like.dormers);
    const room = Math.floor(v.l / (this.#isEyelid ? 2.9 : 2.5));
    const n = Math.max(1, Math.min(wanted, room));
    const x = this.#outAt();
    if (x === undefined) return;
    const short = v.hip[1] > 0 || v.hip[-1] > 0 ? 3 : 1.6;
    for (let i = 0; i < n; i++) {
      const z = this.#alongAt(x, ((i + 0.5) / n - 0.5) * (v.l - short));
      const dormer = this.#dormerAt(x, z, i);
      if (dormer === undefined) continue;
      this.#had.push(z);
      this.#raise(dormer);
    }
  }

  /** How far out from the ridge they stand: as high as asked, or lower where their own roofs would reach the ridge. */
  #outAt(): number | undefined {
    const { on: v, side, down } = this.#asked;
    const { reach, isLong } = this.#slope;
    const tall = this.#isEyelid ? 1.35 : 2.1;
    const low = [down, down + 0.1, down + 0.2, down + 0.28].find(
      (k) => v.onSlope(side, k) + tall < v.top - 0.35 && k < 0.82,
    );
    return low && reach * low * (isLong ? 0.95 : 1);
  }

  /** Whether one there would look straight into the roof of a wing that stands before it. */
  #isBlind(x: number, z: number): boolean {
    const { on: v, side } = this.#asked;
    const y = v.onSlope(side, x / this.#slope.reach) + 0.35;
    return [0.8, 1.6, 2.4].some((d) =>
      [-0.45, 0.45].some((b) => {
        const p = placeIn(v.frame, side * (x + 0.1 + d), y, z + b);
        return this.#site.hides(p, v, 0.3);
      }),
    );
  }

  /** Whether one there would peer out from behind the gable of the porch. */
  #isBehind(z: number): boolean {
    const { gable } = this.#porch;
    if (gable === undefined) return false;
    const { on: v, side } = this.#asked;
    const p = placeIn(v.frame, side * this.#slope.reach, 0, z);
    return p[2] > gable.z - 3 && Math.abs(p[0] - gable.x) < gable.w / 2 + 0.75;
  }

  /** Where it stands along the ridge. It moves along the roof until nothing is before it, or far off it if there is no such place. */
  #alongAt(x: number, z: number): number {
    if (this.#porch.roof === undefined && !this.#isBlind(x, z)) return z;
    const { l } = this.#asked.on;
    const free = [z, z + 1.2, z - 1.2, z + 2.2, z - 2.2].find(
      (a) =>
        Math.abs(a) < l / 2 - 0.9 &&
        !this.#isBlind(x, a) &&
        !this.#isBehind(a) &&
        this.#had.every((b) => Math.abs(b - a) > 1.9),
    );
    return free ?? 99;
  }

  #dormerAt(x: number, z: number, i: number): Dormer | undefined {
    const { on: v, side } = this.#asked;
    const { t, seed } = this.#site;
    const k = x / this.#slope.reach;
    const lift = t.cover === "thatch" ? 0.12 : 0;
    const y = v.onSlope(side, k) - 0.1 + lift;
    const isPeaked = t.hood === "gable" && t.cover !== "pantile";
    const high = isPeaked ? 1.16 : 0.78;
    const frame = within(
      v.frame,
      frameAt(side * (x + 0.1), y, z, (side * Math.PI) / 2),
    );
    const over = y + high + (this.#isEyelid ? 0.5 : 0.85);
    const end = v.end(z < 0 ? -1 : 1, Math.max(0, k - 0.3));
    if (over > v.top - 0.2 || Math.abs(z) + 0.8 > end) return undefined;
    if (!this.#isFree(frame, high, z)) return undefined;
    return {
      frame,
      joiner: this.#site.joiner(frame),
      high,
      deep: Math.min(2.4, x + 0.1),
      seed: seed + 400 + i * 9 + (side + 1) * 40 + Math.trunc(v.w * 10),
    };
  }

  /** Whether no roof, no wall and no chimney is in the way. */
  #isFree(frame: Matrix4, high: number, z: number): boolean {
    const { on: v, down } = this.#asked;
    const probes = (
      [
        [-0.9, 0.3, 0.1],
        [0.9, 0.3, 0.1],
        [0, high + 0.8, 0],
        [-0.8, 0.8, -0.9],
        [0.8, 0.8, -0.9],
      ] as const
    ).map(([px, py, pz]) => placeIn(frame, px, py, pz));
    return (
      !probes.some((p) => this.#site.hides(p, v, 0.3)) &&
      !this.#porch.cuts(probes) &&
      !this.#site.plan.stacks.some(
        (stack) => stack.on === v && Math.abs(stack.z - z) < 0.9 && down < 0.3,
      )
    );
  }

  #raise(dormer: Dormer): void {
    const site = this.#site;
    const { t, like, care } = site;
    const { frame, joiner, high, deep, seed } = dormer;
    const isEyelid = this.#isEyelid;
    const row = t.coat === "stone" ? R.stone : like.wall;
    const wall = gridOf(
      (a, b) => {
        const x = lerp(-HALF, HALF, a);
        return [x, lerp(-0.4, topOf(site, isEyelid, high, x), b), -0.02];
      },
      14,
      6,
    );
    joiner.add(wall, row);
    for (const e of SIDES) {
      const at: Vec3 = [e * HALF, high / 2 - 0.2, -deep / 2];
      joiner.box(at, [0.05, high + 0.5, deep], row, -0.06);
    }
    const worn = care.worn > 0.4 ? "dull" : "whole";
    glaze(
      site,
      frame,
      { x: 0, y: 0.1, w: 0.78, h: 1.08 },
      {
        kind: isEyelid || t.cover === "pantile" ? "arch" : "casement",
        ny: 2,
        hasBox: care.tended > 0.5,
      },
      care.broken > 0.2 ? "broken" : worn,
    );
    if (isEyelid) {
      new Eyelid(this.#roofing, dormer).lay();
      return;
    }
    const gable = new Span({
      id: "dormer",
      x: 0,
      z: 0,
      turn: 0,
      frame: within(frame, frameAt(0, 0, 0.02 - deep / 2, 0)),
      wide: { [-1]: HALF, 1: HALF },
      l: deep,
      h: high + 0.08,
      rise: Math.min(0.95, t.pitch * 0.72),
      oz: 0.2,
      ov: 0.13,
      flare: 1.2,
      thick: t.thick * 0.6,
      soft: 0,
    });
    const { green } = like;
    roofOver(this.#roofing, gable, {
      seed,
      give: 0.12,
      green: green > 0.8 ? green - 0.08 : green * 0.55,
      isSmall: true,
    });
  }
}

/** The roof that rises over a round window. */
class Eyelid {
  readonly #roofing: Roofing;
  readonly #dormer: Dormer;
  readonly #isGreen: boolean;

  constructor(roofing: Roofing, dormer: Dormer) {
    this.#roofing = roofing;
    this.#dormer = dormer;
    this.#isGreen = roofing.site.like.green > 0.6;
  }

  lay(): void {
    const { joiner, high, deep } = this.#dormer;
    const { cover, site } = this.#roofing;
    const lid = gridOf(
      (a, b) => {
        const u = lerp(-1.95, 1.95, a);
        const out = HALF + 0.2 + 0.1 * Math.abs(u);
        const y = high - 0.02 + Math.cos(u) * (HALF + 0.2) - 0.1 * b;
        return joiner.at(Math.sin(u) * out, y, 0.26 - b * (deep + 0.1));
      },
      24,
      10,
    );
    const sheet = lid.normal(12)[1] < 0 ? flipped(lid) : lid;
    site.paint.washes.push({
      mesh: sheet,
      row: this.#isGreen ? site.like.mass : cover.row,
      shift: this.#isGreen ? -0.12 : -0.14,
      patch: 0.8,
      rough: 0.3,
    });
    this.#edge();
    if (this.#isGreen) this.#leaves(sheet);
    else this.#straw(sheet);
  }

  /** Its cut edge over the window. */
  #edge(): void {
    const { joiner, high, seed } = this.#dormer;
    const { cover, site, isReed } = this.#roofing;
    const n = joiner.way(0, 0.1, 1);
    const strip = gridOf(
      (a, b) => {
        const u = lerp(-1.95, 1.95, a);
        const out = HALF + 0.2 + 0.1 * Math.abs(u) - 0.17 * b;
        const y = high - 0.02 + Math.cos(u) * (out - 0.1 * Math.abs(u));
        return joiner.at(Math.sin(u) * out, y, 0.26 - 0.03 * b);
      },
      24,
      1,
    );
    const edge = toned(allFacing(strip, n), (_, i) => (i < 25 ? 0 : -0.14));
    site.paint.washes.push({
      mesh: edge,
      ...(edge.tone && { tone: edge.tone }),
      row: cover.row,
      shift: isReed ? -0.12 : -0.24,
      patch: 0.5,
      rough: 0.08,
    });
    if (!isReed || this.#isGreen) return;
    const middle = joiner.at(0, high, 0);
    scatter(edge, 260, seed + 7, (p, _, draw) =>
      site.paint.bags.solids.add({
        p,
        n,
        dir: normalized(sub(p, middle)),
        w: 0.02 + 0.04 * draw(),
        h: 0.022 + 0.02 * draw(),
        mark: draw() < 0.5 ? MARK.dab : MARK.streak,
        row: cover.row,
        tone: -0.17 + wobble(draw, 0.16),
        face: 0,
        lift: 0.014,
        seed: draw(),
      }),
    );
  }

  #leaves(sheet: Surface): void {
    const { joiner, high, seed } = this.#dormer;
    const { site } = this.#roofing;
    climbOver(site, sheet, {
      part: "ivy on a roof",
      per: 560,
      seed,
      size: 0.068,
      contrast: 0.7,
      tone: 0.02,
      cover: (p) => (site.hides(p) ? 0 : 1),
    });
    const line = steps(20, (a) => {
      const u = lerp(-1.85, 1.85, a);
      const [x, y] = [Math.sin(u), Math.cos(u)];
      return joiner.at(x * (HALF + 0.2), high + 0.02 + y * (HALF + 0.2), 0.2);
    });
    garland(site, line, seed + 2, {
      per: 380,
      drop: 0.16,
      bare: 0.1,
      size: 0.05,
      n: joiner.way(0, 0.4, 1),
    });
  }

  #straw(sheet: Surface): void {
    const { frame, joiner, seed } = this.#dormer;
    const { cover, site } = this.#roofing;
    const back = frame.clone().invert();
    scatter(sheet, 90, seed, (p, n, draw) => {
      if (site.hides(p)) return;
      const [x] = placeIn(back, ...p);
      const drift = fbm(p[0] * 3 + seed, p[2] * 3, 2) - 0.5;
      site.paint.bags.solids.add({
        p,
        n,
        dir: joiner.way(x, -0.25 - 0.5 * Math.abs(x), 0.5),
        w: 0.09 + 0.09 * draw(),
        h: 0.045 + 0.035 * draw(),
        mark: MARK.streak,
        row: cover.row,
        tone: -0.12 + 0.06 * n[1] + drift * 0.24 + wobble(draw, 0.06),
        face: 0,
        lift: 0.02,
        seed: draw(),
      });
    });
  }
}

/** Raises the dormers a plan asks for, where a roof still stands. */
export function raiseDormers(roofing: Roofing, porch: PorchRoof): void {
  const { site } = roofing;
  if (site.t.hood === "none" || site.like.dormers < 0.2) return;
  for (const asked of site.plan.dormers) {
    const hasRoof = asked.on.slopes[asked.side] !== undefined;
    if (!hasRoof || site.ruinOf(asked.on).gone > 0.25) continue;
    new Row(roofing, porch, asked).build();
  }
}
