// One sheet of a roof: where it lies, how it sags, where it has fallen in, and what
// grows on it. A place on it is a share `t` along it and a share `k` of the way
// down from the ridge to the eave.

import {
  type Vec3,
  clamp,
  cross,
  dot,
  drawsFrom,
  fbm,
  lerp,
  noise,
  oneOf,
  scale,
  smooth,
  sub,
} from "@gaia/numbers";
import { UP, gapOf, wobble } from "../beds/chance.ts";
import { normalized } from "../paint/turns.ts";
import type { Surface } from "../surface.ts";
import { gridOf } from "../surface.ts";
import { type Field, rooted } from "./fields.ts";
import type { Roofing } from "./roofing.ts";
import { flipped } from "./sheets.ts";
import type { Site } from "./site.ts";
import type { LeftOut } from "./strays.ts";
import { steps } from "./space.ts";
import type { Volume } from "./volumes.ts";

export interface SheetAsked {
  readonly at: (t: number, k: number) => Vec3;
  /** Finds the shares of a point of the house again. */
  readonly uv: (p: Vec3) => readonly [t: number, k: number];
  readonly seed: number;
  /** The volume it covers, if it is one of the house's. */
  readonly self?: Volume;
  /** What of it is left out, if anything. */
  readonly leftOut?: LeftOut;
  readonly green: number;
  /** How long it is, and how far from ridge to eave. */
  readonly long: number;
  readonly deep: number;
  readonly up?: Vec3;
  /** How far it sags against the great roofs. */
  readonly give: number;
  readonly nu: number;
  readonly nv: number;
  /** Whether it runs all the way round. */
  readonly isRound?: boolean;
  readonly thick: number;
  /** How much of it has fallen in. */
  readonly gone?: number;
  readonly isSmall?: boolean;
  /** How far down its two sides are hipped, and have no verge. */
  readonly verge?: readonly [number, number];
}

/** A ragged hole: its middle, and its reach along and down. */
interface Gap {
  readonly t: number;
  readonly k: number;
  readonly a: number;
  readonly b: number;
}

/** A place where a climber comes up over the eave and breaks into fingers. */
interface Hand {
  readonly x: number;
  readonly high: number;
  readonly wide: number;
  readonly lean: number;
  readonly o: number;
}

/** The fold where another roof or gable stands over this one, asked on a coarse grid. */
const FOLD = { across: 28, down: 9 } as const;

export class RoofSheet {
  readonly roofing: Roofing;
  readonly asked: Required<Omit<SheetAsked, "self" | "leftOut">> &
    Pick<SheetAsked, "self" | "leftOut">;
  readonly #site: Site;
  readonly #gaps: readonly Gap[];
  readonly #hands: readonly Hand[];
  readonly #bald: readonly Gap[];
  readonly #fold: Float32Array;
  readonly #field: Field;
  readonly #widths: readonly number[];
  /** A place mended in fresh straw. */
  readonly #mended: Gap | undefined;
  /** How far the whole slope faces the damp side, 0 to 1. */
  readonly #wet: number;
  /** In how many squares it is laid. */
  readonly nu: number;
  readonly nv: number;

  constructor(roofing: Roofing, given: SheetAsked) {
    const asked = {
      up: UP,
      isRound: false,
      gone: 0,
      isSmall: false,
      verge: [0, 0] as const,
      ...given,
    };
    const { long, deep, nu, nv, isRound } = asked;
    this.roofing = roofing;
    this.asked = asked;
    this.#site = roofing.site;
    this.nu = nu;
    this.nv = nv;
    if (roofing.isReed) {
      this.nv = Math.max(nv, Math.min(40, Math.round(deep * 6)));
      this.nu = Math.max(nu, Math.min(60, Math.round(long * 4)));
    }
    this.#gaps = this.#gapsOf();
    this.#hands = this.#handsOf();
    this.#field = rooted(
      (t, k) => this.#growth(t, k),
      [0, 1],
      [0, 1],
      0.025,
      (t, k) => k > 0.95 || k < 0.05 || t < 0.04 || t > 0.96,
    );
    this.#fold = this.#foldOf();
    this.#bald = this.#baldOf();
    this.#mended = this.#mendedOf();
    this.#wet = smooth(-0.15, 0.55, dot(this.normal(0.5, 0.6), roofing.damp));
    this.#widths = steps(16, (k) =>
      isRound ? 99 : gapOf(this.at(0, k), this.at(1, k)),
    );
  }

  /** The area of it that counts for what is strewn over it. */
  get area(): number {
    const { long, deep, isRound } = this.asked;
    return long * deep * (isRound ? 0.6 : 1);
  }

  // ---- Where it lies ----

  /** A few ragged holes, some from the ridge and some from the eave. */
  #gapsOf(): Gap[] {
    const { gone, seed, long, deep } = this.asked;
    if (gone <= 0.05 || gone >= 0.75) return [];
    const draw = drawsFrom(seed * 5 + 2);
    const many = 1 + Math.round(gone * 2.4 + long * 0.08);
    return Array.from({ length: many }, () => ({
      t: lerp(0.1, 0.9, draw()),
      k: this.roofing.isReed
        ? lerp(0.3, 0.62, draw())
        : oneOf([0.08, 0.4, 0.62, 0.95], draw),
      a: (0.5 + 0.7 * draw()) * (0.6 + gone) * Math.min(1, long / 5),
      b: (0.6 + 0.9 * draw()) * (0.6 + gone) * Math.min(1, deep / 3.6),
    }));
  }

  /** Whether some of it has fallen in. */
  get isOpen(): boolean {
    return this.asked.gone > 0.05;
  }

  /** How far a place lies within a hole. The roof is there below 0. */
  lost(t: number, k: number): number {
    const { gone, seed, long, deep, self } = this.asked;
    if (gone <= 0.05) return -1;
    const n = (fbm(t * long * 1.1 + seed, k * deep * 1.1, 4) - 0.5) * 1.7;
    if (gone >= 0.75) {
      // All but a remnant by one gable.
      const kept = self && this.#site.ruinOf(self).kept;
      if (kept === undefined) return 1;
      const from = kept.end > 0 ? 1 : 0;
      const past = Math.abs(t - from) - kept.share - 0.06 * k;
      return past * long * 0.8 + n * 0.8;
    }
    let most = -1;
    for (const { t: a, k: b, a: ra, b: rb } of this.#gaps) {
      const out = Math.hypot(((t - a) * long) / ra, ((k - b) * deep) / rb);
      most = Math.max(most, 1 - out + n * 1.15);
    }
    return most;
  }

  /** How far the coat has thinned beside a hole. */
  frayed(t: number, k: number): number {
    return smooth(-0.55, 0.05, this.lost(clamp(t), clamp(k)));
  }

  /** How wide the roll at the eave and at the verges is. */
  get #lips(): readonly [eave: number, verge: number] {
    const { long, deep } = this.asked;
    const { isReed } = this.roofing;
    return [
      Math.min(isReed ? 0.3 : 0.42, deep * 0.16),
      Math.min(isReed ? 0.34 : 0.5, long * 0.12),
    ];
  }

  /** A point of the sheet. It sags between its gables, and a thick coat is rounded where it ends. */
  at(t: number, k: number): Vec3 {
    const { at, seed, give, isRound } = this.asked;
    const { dip, tired, isReed, isBulky, site } = this.roofing;
    const p = at(t, k);
    const flat = isReed ? 0.4 + 0.45 * site.care.worn : 0.4;
    const hang = isRound
      ? 0
      : 0.14 * tired * Math.sin(Math.PI * clamp(t)) * (1 - k * flat);
    const swell = fbm(p[0] * 0.7 + seed, p[2] * 0.7 + k * 3, 2) - 0.5;
    let y = p[1] + dip * give * (0.17 * swell - hang);
    if (isBulky) y += this.#roll(t, k);
    // It thins and sinks before it ends in a hole.
    if (isReed && this.isOpen) y -= 0.2 * this.frayed(t, k);
    return [p[0], y, p[2]];
  }

  /** How high the coat stands over its rafters. Thatch is cut at its edge and hardly rolled. */
  #roll(t: number, k: number): number {
    const { thick, long, deep, isRound } = this.asked;
    const [eave, verge] = this.#lips;
    const [down, aside] = this.roofing.isReed ? [0.3, 0.22] : [0.75, 0.6];
    const sides = isRound
      ? 0
      : aside *
        (clamp(1 - (t * long) / verge) ** 2 +
          clamp(1 - ((1 - t) * long) / verge) ** 2);
    return (
      thick * (0.55 - down * clamp(1 - ((1 - k) * deep) / eave) ** 2 - sides)
    );
  }

  /** How deep the coat is there. */
  under(t: number, k: number): number {
    const { thick, long, deep, isRound } = this.asked;
    if (!this.roofing.isReed) return thick;
    const [eave, verge] = this.#lips;
    const thin = this.isOpen ? 1 - 0.7 * this.frayed(t, k) : 1;
    const edge = isRound ? 0 : clamp(1 - (Math.min(t, 1 - t) * long) / verge);
    const cut = Math.max(clamp(1 - ((1 - k) * deep) / eave), edge);
    return thick * thin * (1 - 0.25 * cut);
  }

  normal(t: number, k: number): Vec3 {
    const a = Math.min(0.98, Math.max(0.02, t));
    const b = Math.min(0.97, Math.max(0.03, k));
    const n = normalized(
      cross(
        sub(this.at(a + 0.02, b), this.at(a - 0.02, b)),
        sub(this.at(a, b + 0.03), this.at(a, b - 0.03)),
      ),
    );
    return dot(n, this.asked.up) < 0 ? scale(n, -1) : n;
  }

  /** The way along the sheet at a place. */
  across(t: number, k: number): Vec3 {
    const ahead = this.at(Math.min(1, t + 0.03), k);
    return normalized(sub(ahead, this.at(Math.max(0, t - 0.03), k)));
  }

  /** Turns a mesh of it to face outward, or inward. */
  facing(mesh: Surface, isInner = false): Surface {
    const c = this.normal(0.5, 0.6);
    let sum = 0;
    for (let i = 0; i < mesh.count; i += 7) {
      const n = mesh.normal(i);
      sum += n[0] * c[0] + n[1] * Math.max(0.3, c[1]) + n[2] * c[2];
    }
    return sum * (isInner ? -1 : 1) < 0 ? flipped(mesh) : mesh;
  }

  /** The sheet itself. */
  mesh(): Surface {
    return this.facing(gridOf((t, k) => this.at(t, k), this.nu, this.nv));
  }

  /** Whether some of the house hides a point of it, or it is left out. */
  hides(p: Vec3): boolean {
    return this.leavesOut(p) || this.#site.hides(p, this.asked.self);
  }

  leavesOut(p: Vec3): boolean {
    const { leftOut } = this.asked;
    return leftOut !== undefined && leftOut(p) > 0;
  }

  /** Whether the roof is still there at a point of the house. */
  isThere(p: Vec3): boolean {
    return this.lost(...this.asked.uv(p)) < 0.02;
  }

  /** How far it is to the nearer side, in meters. A hipped slope is narrow at its ridge. */
  side(t: number, k: number): number {
    const a = clamp(k) * 15.99;
    const i = Math.trunc(a);
    const [low, high] = [this.#widths[i], this.#widths[i + 1]] as [
      number,
      number,
    ];
    return Math.min(t, 1 - t) * lerp(low, high, a - i);
  }

  // ---- What grows on it ----

  /** On a sound hard roof a climber comes up over the eave in one or two places. A coat all along the eave is for ruins. */
  #handsOf(): Hand[] {
    const { green, seed, long, deep, isSmall, isRound } = this.asked;
    const { isHard } = this.roofing;
    if (!isHard || this.#site.care.broken >= 0.2 || green <= 0.06) return [];
    const draw = drawsFrom(seed * 17 + 5);
    const many =
      isSmall || isRound ? 1 : Math.round(0.3 + draw() + green * long * 0.16);
    return Array.from({ length: many }, () => ({
      x: lerp(0.06, 0.94, draw()) * long,
      high: deep * Math.min(0.95, (0.25 + 0.7 * draw()) * (0.6 + green)),
      wide: (0.35 + 0.6 * draw()) * (0.7 + green) * Math.min(1, long / 4),
      lean: wobble(draw, 0.7),
      o: draw() * 9,
    }));
  }

  #reach(t: number, k: number): number {
    const { seed, long, deep } = this.asked;
    const x = t * long;
    const h = (1 - k) * deep;
    let b = -1;
    for (const { x: from, high, wide, lean, o } of this.#hands) {
      const stray = 0.3 * (noise(h * 0.9 + o, 3) - 0.5);
      const off = Math.abs(x - from - lean * h - stray);
      const on = 1 - off / (wide * (1.15 - 0.7 * clamp(h / high)));
      b = Math.max(b, on - 1.3 * smooth(high - 0.9, high + 0.2, h));
    }
    const ragged = fbm(x * 1.9 + seed, h * 0.7 + (seed % 97) * 0.31, 3) - 0.5;
    return 0.3 + 0.75 * (b - 0.3) + ragged * 1.15;
  }

  /** How much would grow at a place. It is measured on the slope itself, so growth never runs in stripes. */
  #growth(t: number, k: number): number {
    const { green, seed, long, deep } = this.asked;
    const { isHard, isOvergrown } = this.roofing;
    if (isHard && this.#site.care.broken < 0.2) {
      return this.#hands.length > 0 ? this.#reach(t, k) : 0;
    }
    const broad =
      fbm((t * long) / 2.1 + seed, (k * deep) / 1.7 + t * long * 0.12, 4) - 0.5;
    const eave = isOvergrown
      ? 0.12 * smooth(0.82, 1, k)
      : 0.24 * smooth(0.6, 0.95, k) - 0.05;
    return green - 0.06 + broad * (isOvergrown ? 1 : 1.4) + eave;
  }

  #foldOf(): Float32Array {
    const fold = new Float32Array((FOLD.across + 1) * (FOLD.down + 1));
    let i = 0;
    for (let j = 0; j <= FOLD.down; j++) {
      for (let a = 0; a <= FOLD.across; a++) {
        fold[i++] = this.#shadeAt(this.at(a / FOLD.across, j / FOLD.down));
      }
    }
    return fold;
  }

  #shadeAt([x, y, z]: Vec3): number {
    let s = 0;
    for (let a = 0; a < 8; a++) {
      for (const far of [0.5, 1.2]) {
        const [cos, sin] = [Math.cos(a * 0.785), Math.sin(a * 0.785)];
        if (this.hides([x + cos * far, y + 0.2, z + sin * far])) s += 0.16;
      }
    }
    return Math.min(1, s);
  }

  /** How deep a place lies in the fold where another roof or gable stands over this one. */
  nook(t: number, k: number): number {
    const a = clamp(t) * (FOLD.across - 0.001);
    const b = clamp(k) * (FOLD.down - 0.001);
    const [i, j] = [Math.trunc(a), Math.trunc(b)];
    const at = (x: number, y: number): number =>
      this.#fold[y * (FOLD.across + 1) + x] as number;
    return lerp(
      lerp(at(i, j), at(i + 1, j), a - i),
      lerp(at(i, j + 1), at(i + 1, j + 1), a - i),
      b - j,
    );
  }

  /** On a great ivied roof a place or two has worn open to the old tiles. */
  #baldOf(): Gap[] {
    const { seed, long, deep, isRound } = this.asked;
    const isGreat = long > 4.5 && deep > 3 && !isRound;
    if (!this.roofing.isOvergrown || !isGreat) return [];
    const draw = drawsFrom(seed * 13 + 3);
    const t = draw() < 0.5 ? 0.16 : 0.84;
    const far = (t < 0.5 ? 1 : -1) * (0.45 + 0.15 * draw());
    const places = [
      { t, k: 0.79, a: 1.35, b: 0.8 },
      {
        t: clamp(t + far, 0.12, 0.88),
        k: 0.62 + 0.12 * draw(),
        a: 0.75,
        b: 0.4,
      },
    ];
    return places.filter((o) => !this.hides(this.at(o.t, o.k)));
  }

  #baldness(t: number, k: number): number {
    const { seed, long, deep } = this.asked;
    let most = 0;
    for (const { t: a, k: b, a: ra, b: rb } of this.#bald) {
      const n = (fbm(t * long * 1.5 + seed, k * deep * 1.7, 4) - 0.5) * 2.1;
      const x = ((t - a) * long + (k - b) * deep * 0.6) / ra;
      const out = Math.hypot(x, ((k - b) * deep) / rb);
      most = Math.max(most, smooth(-0.12, 0.3, 1 - out + n));
    }
    return most;
  }

  /** How much grows there. */
  grown(t: number, k: number): number {
    const bald = this.#bald.length > 0 ? 0.8 * this.#baldness(t, k) : 0;
    const gone = this.isOpen ? smooth(-0.35, 0.1, this.lost(t, k)) : 0;
    return this.#field(clamp(t), clamp(k)) - bald - gone;
  }

  // ---- How it is lit and how it wears ----

  /** One sweep of light over the whole slope, from the ridge down to a shaded eave, and deep shade in the folds. */
  sweep(t: number, k: number): number {
    const { seed, long, deep } = this.asked;
    const { isReed } = this.roofing;
    const drift = fbm((t * long) / 2.6 + seed, (k * deep) / 2.4, 3) - 0.5;
    const light = lerp(0.13, -0.1, smooth(0.1, 0.9, k + drift * 0.7));
    const shade = smooth(0.1, 0.9, this.nook(t, k));
    return light * (isReed ? 0.5 : 0.85) - (isReed ? 0.13 : 0.24) * shade;
  }

  /** Weather: soft gray and mossy drifts, stronger with neglect. */
  aged(t: number, k: number): number {
    const { seed, long, deep } = this.asked;
    const { worn } = this.#site.care;
    return smooth(
      0.62 - 0.22 * worn,
      0.78 - 0.2 * worn,
      fbm((t * long) / 1.9 + seed * 3, (k * deep) / 1.5 + 7, 4) + 0.1 * k,
    );
  }

  /** How deep one course of thatch is. */
  get course(): number {
    return this.asked.isSmall ? 0.27 : 0.42;
  }

  /** How firmly the courses of thatch are drawn there. They are drawn in some places and lost in others. */
  drawn(t: number, k: number): number {
    const { seed, long, deep } = this.asked;
    return smooth(
      0.36,
      0.6,
      fbm(t * long * 0.34 + seed + 9, k * deep * 0.42, 2),
    );
  }

  /** How much moss lies on thatch. It likes the side that dries last. */
  moss(t: number, k: number): number {
    const { seed, long, deep } = this.asked;
    const { worn } = this.#site.care;
    const wet = this.#wet;
    return smooth(
      0.58,
      0.86,
      0.1 * (noise(t * long * 6 + seed, k * deep * 3) - 0.5) +
        fbm((t * long) / 1.5 + seed * 3, (k * deep) / 1.1 + 7, 3) -
        0.27 +
        0.16 * wet +
        0.24 * worn * (0.4 + wet) +
        0.1 * smooth(0.14, 0.02, k) +
        0.12 * smooth(0.8, 1, k) * worn +
        0.2 * this.nook(t, k) * (0.3 + worn),
    );
  }

  #mendedOf(): Gap | undefined {
    const { seed, long, deep, isRound, isSmall } = this.asked;
    const { worn } = this.#site.care;
    const isTired = this.roofing.isReed && worn > 0.4 && worn < 0.95;
    const isGreat = !isRound && !isSmall && deep > 2.2 && long > 3;
    const draw = drawsFrom(seed * 3 + 8);
    if (!isTired || !isGreat || draw() >= 0.6) return undefined;
    return {
      t: lerp(0.25, 0.75, draw()),
      k: lerp(0.35, 0.7, draw()),
      a: 0.6 + 0.5 * draw(),
      b: 0.5 + 0.35 * draw(),
    };
  }

  /** How fresh the straw is there. */
  fresh(t: number, k: number): number {
    const mended = this.#mended;
    if (mended === undefined) return 0;
    const { seed, long, deep } = this.asked;
    const out = Math.max(
      Math.abs(t - mended.t) * long - mended.a,
      Math.abs(k - mended.k) * deep - mended.b,
    );
    const ragged = fbm(t * long * 3 + seed, k * deep * 2, 2) - 0.5;
    return smooth(0.12, -0.12, out + 0.25 * ragged);
  }

  /** How far a hard roof has turned to its second ramp. A kept roof is swept, and wears one color. */
  turned(t: number, k: number): number {
    const { seed, long, deep } = this.asked;
    const { worn, tended } = this.#site.care;
    const drift = fbm((t * long) / 2.4 + seed * 2, (k * deep) / 2 + 3, 3);
    return clamp(
      0.47 +
        0.6 * (drift - 0.5) +
        0.12 * worn +
        0.1 * smooth(0.5, 1, k) -
        (tended > 0.5 ? 0.24 : 0),
    );
  }

  /** Where moss settles on a hard roof: in folds, on the damp side and low on the slope. */
  damped(t: number, k: number): number {
    const { seed, long, deep } = this.asked;
    const { worn, tended } = this.#site.care;
    return (
      fbm(t * long * 0.55 + seed, k * deep * 1.1 + 40, 3) +
      0.16 * smooth(0.72, 1, k) +
      0.34 * this.nook(t, k) +
      0.12 * this.#wet +
      0.16 * worn -
      (tended > 0.5 ? 0.2 : 0.05)
    );
  }
}
