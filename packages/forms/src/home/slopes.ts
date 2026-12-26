// The roof over one span: its slopes, its hips, its verges and its ridge.

import { wobble } from "../beds/chance.ts";
import {
  type Vec3,
  add,
  clamp,
  drawsFrom,
  lerp,
  mix,
  noise,
} from "@gaia/numbers";
import { R } from "../paint/light.ts";
import { garland } from "./climbing.ts";
import type { Joiner } from "./joiner.ts";
import { rafters } from "./rafters.ts";
import { ridge } from "./ridge.ts";
import { layRoof } from "./roof.ts";
import type { Roofing } from "./roofing.ts";
import type { RoofSheet } from "./roofsheet.ts";
import { placeIn, steps } from "./space.ts";
import { strayEave } from "./strays.ts";
import { SIDES, type Side, type Slope, type Span } from "./volumes.ts";

interface SlopesAsked {
  readonly seed: number;
  /** How far it sags against the great roofs. */
  readonly give?: number;
  /** How much grows on it, where that isn't left to the household. */
  readonly green?: number;
  /** Whether it is the roof of a porch or a dormer. */
  readonly isSmall?: boolean;
}

class Slopes {
  readonly #roofing: Roofing;
  readonly #v: Span;
  readonly #how: Required<SlopesAsked>;
  readonly #joiner: Joiner;
  readonly #gone: number;
  readonly sheets = new Map<Side, RoofSheet>();

  constructor(roofing: Roofing, v: Span, asked: SlopesAsked) {
    const { site } = roofing;
    this.#roofing = roofing;
    this.#v = v;
    this.#how = {
      give: 1,
      green: site.like.green,
      isSmall: false,
      ...asked,
    };
    this.#joiner = site.joiner(v.frame);
    this.#gone = site.ruinOf(v).gone;
  }

  #slope(s: Side): Slope {
    return this.#v.slopes[s] as Slope;
  }

  /** Where a slope ends toward a gable, a share `k` of the way down. */
  #edge(s: Side, e: Side, k: number): Vec3 {
    const v = this.#v;
    return [s * this.#slope(s).reach * k, v.onSlope(s, k), e * v.end(e, k)];
  }

  sides(): void {
    const v = this.#v;
    const { seed, give, green, isSmall } = this.#how;
    const gone = this.#gone;
    const isOpen = gone > 0.05;
    for (const s of v.sides) {
      const { reach, eave } = this.#slope(s);
      const leftOut = isSmall ? undefined : strayEave(this.#roofing.site, v, s);
      const sheet = layRoof(this.#roofing, {
        ...(leftOut && { leftOut }),
        at: (t, k) =>
          this.#joiner.at(...mix(this.#edge(s, -1, k), this.#edge(s, 1, k), t)),
        uv: (p) => {
          const [x, , z] = placeIn(v.back, ...p);
          const k = clamp(Math.abs(x) / reach);
          const from = v.end(-1, k);
          return [clamp((z + from) / (from + v.end(1, k))), k];
        },
        seed: seed + s,
        self: v,
        green,
        give,
        isSmall,
        thick: v.thick,
        gone,
        verge: [v.hip[-1], v.hip[1]],
        long: v.l,
        deep: Math.hypot(reach, v.top - eave),
        up: this.#joiner.way(s, 1, 0),
        nu: Math.max(8, Math.round(v.l * (isOpen ? 6 : 3.6))),
        nv: downOf(isOpen, isSmall),
      });
      this.sheets.set(s, sheet);
    }
  }

  hips(): void {
    const v = this.#v;
    if (v.sides.length !== 2) return;
    const { kept } = this.#roofing.site.ruinOf(v);
    for (const e of SIDES) {
      const isGone = this.#gone >= 0.75 && kept?.end !== e;
      if (v.hip[e] > 0 && !isGone) this.#hip(e, v.hip[e]);
    }
  }

  #hip(e: Side, hip: number): void {
    const v = this.#v;
    const { seed, give, green, isSmall } = this.#how;
    const { isReed } = this.#roofing;
    const [left, right] = [this.#slope(-1).reach, this.#slope(1).reach];
    const [top, foot] = [v.end(e, 0), v.end(e, hip)];
    layRoof(this.#roofing, {
      at: (t, k) =>
        this.#joiner.at(
          ...mix(this.#edge(-1, e, k * hip), this.#edge(1, e, k * hip), t),
        ),
      uv: (p) => {
        const [x, , z] = placeIn(v.back, ...p);
        const k = clamp((Math.abs(z) - top) / (foot - top));
        const wide = (left + right) * k * hip + 0.01;
        return [clamp((x + left * k * hip) / wide), k];
      },
      seed: seed + 5 + e,
      self: v,
      green: isReed ? green * 0.45 : green,
      give,
      isSmall,
      thick: v.thick,
      verge: [1, 1],
      gone: this.#gone >= 0.75 || isReed ? 0 : this.#gone,
      long: v.w * hip,
      deep: Math.hypot(foot - top, v.top - v.onSlope(1, hip)),
      up: this.#joiner.way(0, 1, e),
      nu: 24,
      nv: 12,
    });
  }

  /** Leaves gather along an edge only where the leaves of the slope reach it. */
  #reaching(s: Side): { readonly only?: (p: Vec3) => boolean } {
    const { isOvergrown, site } = this.#roofing;
    const sheet = this.sheets.get(s);
    if (sheet === undefined) return {};
    const { uv, leftOut } = sheet.asked;
    if (isOvergrown || site.care.broken > 0.2) {
      return leftOut ? { only: (p) => !sheet.leavesOut(p) } : {};
    }
    return {
      only: (p) => !sheet.leavesOut(p) && sheet.grown(...uv(p)) > 0.42,
    };
  }

  /** The verge boards, or a coping of stone, and what grows on them. */
  verges(): void {
    const v = this.#v;
    for (const e of SIDES) {
      if (v.hip[e] >= 1) continue;
      const rims = v.sides.map((s) => [s, this.#verge(s, e)] as const);
      if (this.#gone > 0.6) continue;
      for (const [s, rim] of rims) this.#vergeLeaves(rim, s, e);
    }
  }

  /** Closes one slope toward a gable, and gives back the line its leaves grow on. */
  #verge(s: Side, e: Side): Vec3[] {
    const v = this.#v;
    const { coping } = this.#roofing.site.t;
    const { reach } = this.#slope(s);
    const past = e * (v.l / 2 + v.oz + 0.03);
    const rim = steps(12, (share): Vec3 => {
      const k = lerp(v.hip[e], 1, share);
      return [s * reach * k, v.onSlope(s, k) - 0.1, past];
    });
    const isCoped = coping && !this.#how.isSmall;
    for (const [i, b] of rim.entries()) {
      const a = rim[i - 1];
      if (a === undefined || this.#isVergeGone(s, b)) continue;
      if (isCoped) this.#coping(a, b, s, e, i);
      else if (!this.#roofing.isBulky) this.#board(a, b, s, e, i);
    }
    if (isCoped) this.#kneeler(s, e);
    const up = 0.16 + (coping ? 0.12 : 0);
    return rim.map((b) => this.#joiner.at(...add(b, [0, up, e * 0.05])));
  }

  /** Whether a slope is left out at a place in the frame of the span. */
  #isOut(s: Side, p: Vec3): boolean {
    return this.sheets.get(s)?.leavesOut(this.#joiner.at(...p)) === true;
  }

  #isVergeGone(s: Side, p: Vec3): boolean {
    const { site } = this.#roofing;
    if (this.#gone > 0.3 || this.#isOut(s, p)) return true;
    return site.hides(this.#joiner.at(...p), this.#v);
  }

  /** The stone at the foot of a coping. */
  #kneeler(s: Side, e: Side): void {
    const { l, oz } = this.#v;
    const { reach, eave } = this.#slope(s);
    const at: Vec3 = [s * reach, eave - 0.02, e * (l / 2 + oz - 0.1)];
    if (this.#gone >= 0.3 || this.#isOut(s, at)) return;
    this.#joiner.box(at, [0.34, 0.26, 0.4], R.stone);
  }

  /** Slates run in under a raised coping of long stones, each a little out of line. */
  #coping(a: Vec3, b: Vec3, s: Side, e: Side, i: number): void {
    const draw = drawsFrom(this.#how.seed + i * 7 + s);
    const up: Vec3 = [0, 0.16, -e * 0.13];
    const tone = 0.02 + wobble(draw, 0.08);
    this.#joiner.bar(add(a, up), add(b, up), 0.15, R.stone, tone, 0.34);
  }

  #board(a: Vec3, b: Vec3, s: Side, e: Side, i: number): void {
    const { green, isSmall, seed } = this.#how;
    const isGreen = green > 0.6;
    if (isSmall || !isGreen) {
      const { trim } = this.#roofing.site.like;
      const tone = isGreen ? -0.12 : -0.02;
      this.#joiner.bar(a, b, isSmall ? 0.11 : 0.16, trim, tone, 0.07);
    } else if (noise(i * 1.7 + seed, s * 5 + e) < 0.62) {
      this.#joiner.bar(a, b, 0.1, R.timber, -0.1, 0.05);
    } else this.#joiner.bar(a, b, 0.16, R.stone, -0.12, 0.07);
  }

  #vergeLeaves(rim: readonly Vec3[], s: Side, e: Side): void {
    const { green, give, seed } = this.#how;
    if (green <= 0.1) return;
    const n = this.#joiner.way(0, 0.4, e);
    garland(
      this.#roofing.site,
      rim,
      seed + 31 + e,
      green > 0.6
        ? { per: 230, drop: 0.36 * give, n, bare: 0.18, tone: 0.02 }
        : {
            per: 170 * Math.min(1, green * 2.2),
            drop: 0.3 * give,
            n,
            bare: 0.62 - green * 0.4,
            ...this.#reaching(s),
          },
    );
  }

  /** The ridge, and what grows along it. */
  crown(): void {
    const v = this.#v;
    if (this.#gone >= 0.6 || v.sides.length !== 2) return;
    const { dip, tired, isBulky, site } = this.#roofing;
    const { seed, give, green, isSmall } = this.#how;
    const [z0, z1] = [-v.end(-1, 0), v.end(1, 0)];
    const at = (a: number): Vec3 => {
      const sunk = dip * give * 0.13 * tired * Math.sin(Math.PI * a);
      const y = v.onSlope(-1, 0) + 0.03 - sunk;
      return [0, y + (isBulky ? v.thick * 0.5 : 0), lerp(z0, z1, a)];
    };
    const long = z1 - z0;
    const sheets = this.sheets;
    const gone = this.#gone;
    ridge(this.#roofing, { v, seed, at, long, isSmall, gone, sheets });
    if (green <= 0.1) return;
    const line = steps(14, (a) => this.#joiner.at(...at(a)));
    garland(site, line, seed + 40, {
      per: 150,
      drop: 0.12,
      n: [0, 1, 0],
      bare: green > 0.6 ? 0.14 : 0.72 - green * 0.5,
      tone: 0.02,
      self: v,
      ...this.#reaching(-1),
    });
  }

  /** What hangs from the eaves. */
  eaves(): void {
    const v = this.#v;
    const { seed, give, green } = this.#how;
    if (green <= 0.1 || this.#gone >= 0.6) return;
    for (const s of v.sides) {
      const { reach, eave } = this.#slope(s);
      const [from, to] = [-v.end(-1, 1), v.end(1, 1)];
      const line = steps(20, (a) =>
        this.#joiner.at(s * reach, eave - 0.02, lerp(from, to, a)),
      );
      garland(this.#roofing.site, line, seed + 50 + s, {
        per: 190,
        drop: 0.3 * give,
        n: this.#joiner.way(s, 0.5, 0),
        bare: green > 0.6 ? 0.12 : 0.6 - green * 0.45,
        tone: 0.03,
        self: v,
        ...this.#reaching(s),
      });
    }
  }
}

/** In how many squares a slope is laid from the ridge down. */
function downOf(isOpen: boolean, isSmall: boolean): number {
  if (isOpen) return 26;
  return isSmall ? 10 : 18;
}

/** Roofs one span, and gives back the sheets of its slopes. */
export function roofOver(
  roofing: Roofing,
  v: Span,
  asked: SlopesAsked,
): ReadonlyMap<Side, RoofSheet> {
  const work = new Slopes(roofing, v, asked);
  work.sides();
  work.hips();
  work.verges();
  work.crown();
  work.eaves();
  const { site } = roofing;
  if (site.ruinOf(v).gone > 0.05) rafters(site, v, asked.seed);
  return work.sheets;
}
