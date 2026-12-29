// Working Watermill: dressed stone lower millhouse, jettied half-timbered upper
// gable, pitched tile/slate roof with dormer sack hoist, overshot/undershot
// wooden waterwheel mounted flush over a stone brook trough, gabled timber
// entry porch, and warm miller's lamps. At age 4 tiles slip, wheel paddles snap,
// moss clogs trough and stonework, and all lamps extinguish.

import {
  TAU,
  type Vec3,
  clamp,
  drawsFrom,
  lerp,
  noise,
  oneOf,
} from "@gaia/numbers";
import { type Draw, UP, wobble } from "../beds/chance.ts";
import { cylinderOf } from "../bodies.ts";
import type { Form } from "../form.ts";
import { frameAt } from "../home/space.ts";
import { SIDES, type Side, flared } from "../home/volumes.ts";
import { footBeds } from "../landmark/beds.ts";
import { block, ring } from "../landmark/courses.ts";
import { garland } from "../landmark/garland.ts";
import { rubble } from "../landmark/ground.ts";
import { house } from "../landmark/house.ts";
import { door, glaze } from "../landmark/openings.ts";
import { ROOFS, roofOver, tornIn } from "../landmark/roofs.ts";
import {
  type Opening,
  type Sheet,
  type Top,
  brokenTop,
  flatOf,
  sheetOf,
} from "../landmark/sheet.ts";
import { type Site, at5, range } from "../landmark/site.ts";
import { type Wall, raise } from "../landmark/walls.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import type { Parts } from "../paint/paint.ts";
import { lanternPost, mountPart, waterwheel } from "../parts/index.ts";
import { Matrix4 } from "../three.ts";
import { type BuildingAsked, finishBuilding, openBuilding } from "./common.ts";
import {
  type DormerStyle,
  type PorchStyle,
  type WingStyle,
  addEntryPorch,
  addGableFinials,
  addLeanToWing,
  addRoofDormer,
  addStoneChimneyStack,
  pickBuildingDefaults,
  pickShutterRow,
} from "./kit.ts";

export interface WatermillAsked extends BuildingAsked {
  /** Which flank carries the waterwheel (-1 left, +1 right). */
  readonly wheelSide?: Side;
}

const PORCH_STYLES: readonly PorchStyle[] = [
  "gabled-timber",
  "stone-arch",
  "cat-slide",
];
const WING_STYLES: readonly WingStyle[] = ["woodshed", "stone-annex"];

class WatermillBuilder {
  readonly #site: Site;
  readonly #seed: number;
  readonly #w: number;
  readonly #l: number;
  readonly #lowerH: number;
  readonly #upperH: number;
  readonly #rise: number;
  readonly #over: number;
  readonly #wheelSide: Side;
  readonly #wheelR: number;
  readonly #wheelW: number;
  readonly #upperSkin: "plaster" | "boards";
  readonly #porchStyle: PorchStyle;
  readonly #dormerStyle: DormerStyle;
  readonly #hasDormer: boolean;
  readonly #wingStyle: WingStyle | undefined;
  readonly #shutterRow: number;
  readonly #sag: number;
  readonly #upperWalls: (Wall | undefined)[] = [];

  constructor(site: Site, draw: Draw, seed: number, wheelSide?: Side) {
    const { rank, isSlender, decay } = site;
    this.#site = site;
    this.#seed = seed;
    const widthScale = isSlender ? 0.9 : 1.08;
    const heightScale = isSlender ? 1.09 : 0.94;
    this.#w =
      at5([4.2, 5.0, 5.8, 6.6, 7.4], rank) *
      widthScale *
      range(draw, 0.94, 1.06);
    this.#l = at5([4.8, 5.8, 6.8, 7.8, 8.8], rank) * range(draw, 0.94, 1.06);
    this.#lowerH = at5([2.45, 2.75, 3.0, 3.25, 3.5], rank) * heightScale;
    this.#upperH = at5([1.8, 2.05, 2.35, 2.65, 2.95], rank) * heightScale;
    this.#rise = this.#w * range(draw, 0.6, 0.86);
    this.#over = 0.52 + rank * 0.04;
    this.#wheelSide = wheelSide ?? (draw() < 0.5 ? 1 : -1);
    this.#wheelR = at5([1.45, 1.75, 2.0, 2.25, 2.5], rank);
    this.#wheelW = at5([0.66, 0.76, 0.86, 0.96, 1.05], rank);
    this.#upperSkin = draw() < 0.62 ? "plaster" : "boards";
    this.#porchStyle = oneOf(PORCH_STYLES, draw);
    this.#dormerStyle = draw() < 0.5 ? "arched" : "gabled";
    this.#hasDormer = draw() < 0.65;
    this.#wingStyle =
      rank >= 1 && rank < 3 && draw() < 0.65
        ? oneOf(WING_STYLES, draw)
        : undefined;
    this.#shutterRow = pickShutterRow(site.roof, draw);
    this.#sag = 0.05 + 0.34 * decay;
  }

  get #eaveY(): number {
    return this.#lowerH + this.#upperH;
  }

  get #ridgeY(): number {
    return this.#eaveY + this.#rise;
  }

  get #reach(): number {
    return this.#w * 0.5 + this.#over + 0.16;
  }

  readonly #roofY = (x: number): number => {
    const eaveDrop = ((this.#rise * this.#over) / (this.#w * 0.5)) * 0.62;
    return lerp(
      this.#ridgeY,
      this.#eaveY - eaveDrop,
      flared(Math.min(1, Math.abs(x) / this.#reach), 1.15),
    );
  };

  build(): number {
    const site = this.#site;
    this.#lowerStoneBody();
    this.#upperTimberStorey();
    this.#roof();
    this.#dormerHoist();
    if (this.#hasDormer) this.#sideDormer();
    this.#mountWheel();
    this.#frontPorch();
    this.#chimney();
    if (site.rank >= 3) this.#granaryWing();
    else if (this.#wingStyle !== undefined) this.#sideAnnex();
    this.#yardDetails();
    site.solids.push({
      at: [0, this.#eaveY * 0.5, 0],
      half: [this.#w * 0.52, this.#eaveY * 0.5, this.#l * 0.52],
      turn: 0,
    });
    return this.#l * 0.5 + 3.8;
  }

  #sideDormer(): void {
    const side: Side = this.#wheelSide > 0 ? -1 : 1;
    addRoofDormer(this.#site, {
      side,
      z: -0.2,
      faceX: this.#w * 0.44,
      roofY: this.#roofY,
      width: 1.05,
      height: 1.04,
      style: this.#dormerStyle,
      seed: this.#seed + 455,
      shutter: this.#shutterRow,
    });
  }

  #sideAnnex(): void {
    if (this.#wingStyle === undefined) return;
    const side: Side = this.#wheelSide > 0 ? -1 : 1;
    addLeanToWing(this.#site, {
      side,
      attachX: this.#w * 0.5,
      z: -this.#l * 0.1,
      width: 1.7,
      length: this.#l * 0.54,
      eaveInY: this.#lowerH + 0.2,
      eaveOutY: Math.max(1.95, this.#lowerH - 0.65),
      style: this.#wingStyle,
      seed: this.#seed + 495,
    });
  }

  /** Dressed-stone lower millhouse grounded to y = -1.4 (sink: 1.2). */
  #lowerStoneBody(): void {
    const site = this.#site;
    const { rank } = site;
    const [w, l, h] = [this.#w, this.#l, this.#lowerH];
    const faces: readonly (readonly [Matrix4, number, boolean, number])[] = [
      [frameAt(0, 0, l * 0.5, 0), w, true, 0],
      [frameAt(0, 0, -l * 0.5, Math.PI), w, true, 1],
      [frameAt(w * 0.5, 0, 0, Math.PI / 2), l, false, 2],
      [frameAt(-w * 0.5, 0, 0, -Math.PI / 2), l, false, 3],
    ];
    for (const [frame, wide, isEnd, k] of faces) {
      const sheet = flatOf(frame, wide, -1.45, h, this.#seed + k * 5);
      const isWheelWall =
        (k === 2 && this.#wheelSide > 0) || (k === 3 && this.#wheelSide < 0);
      const openings = this.#lowerOpenings(k, wide, isEnd, isWheelWall);
      // Keep load-bearing lower stone millhouse continuous beneath the jettied upper walls.
      raise(site, sheet, this.#seed + k * 11, {
        openings,
        isClean: true,
        thick: 0.42,
        hasInside: site.isDerelict,
        skin: "stone",
        ivy: isWheelWall ? 0.34 + 0.36 * site.wild : 0.16 + 0.28 * site.wild,
        course: 0.3,
        long: 0.58,
        drawn: 0.68,
        cell: 0.32,
        foot: 1.15,
      });
      this.#fitLowerOpenings(sheet, openings, undefined);
      ring(site, sheet, 0.26, {
        h: 0.38,
        out: 0.1,
        deep: 0.34,
        seed: this.#seed + k,
        gone: site.decay * 0.15,
        from: k === 0 ? 0.08 : 0.02,
        till: k === 0 ? 0.92 : 0.98,
      });
    }
    this.#cornerQuoins(w, l, h);
    // Stone plinth apron slab sealing interior ground down to -1.35.
    site
      .joiner()
      .box([0, -0.7, 0], [w + 0.3, 1.4, l + 0.3], site.hue.main, -0.14);
    if (rank >= 1) this.#jettyBrackets();
  }

  #lowerOpenings(
    k: number,
    wide: number,
    isEnd: boolean,
    isWheelWall: boolean,
  ): Opening[] {
    if (isWheelWall) return [];
    const out: Opening[] = [];
    if (k === 0) {
      out.push({
        t: 0.5,
        v: 0.1,
        w: 1.05 + this.#site.rank * 0.05,
        h: 2.0,
        isArched: true,
        kind: "door",
      });
      if (wide > 5.4) {
        out.push(
          {
            t: 0.18,
            v: 0.95,
            w: 0.62,
            h: 0.96,
            isArched: true,
            kind: "window",
          },
          {
            t: 0.82,
            v: 0.95,
            w: 0.62,
            h: 0.96,
            isArched: true,
            kind: "window",
          },
        );
      }
      return out;
    }
    const count = isEnd ? 2 : Math.max(2, Math.floor(wide / 2.2));
    for (let i = 0; i < count; i++) {
      out.push({
        t: (i + 0.5) / count,
        v: 0.95,
        w: 0.62,
        h: 0.98,
        isArched: true,
        kind: "window",
      });
    }
    return out;
  }

  #fitLowerOpenings(
    sheet: Sheet,
    openings: readonly Opening[],
    top: Top | undefined,
  ): void {
    const site = this.#site;
    const draw = site.draws("lower-openings");
    for (const o of openings) {
      if (top !== undefined && top(o.t) < o.v + o.h + 0.15) continue;
      const frame = sheet.frameAt(o.t, o.v);
      if (o.kind === "door") {
        door(site, frame, o, draw, { deep: 0.24, hasLamps: true });
      } else {
        glaze(site, frame, o, draw, {
          deep: 0.18,
          isLit: true,
          hasBox: !site.isDerelict && draw() < 0.55,
          shutter: draw() < 0.5 ? R.canna : R.blue,
        });
      }
    }
  }

  #cornerQuoins(w: number, l: number, h: number): void {
    const site = this.#site;
    const draw = drawsFrom(this.#seed + 301);
    const courses = Math.max(5, Math.round(h / 0.36));
    const stepH = h / courses;
    for (const sx of SIDES) {
      for (const sz of SIDES) {
        for (let i = 0; i < courses; i++) {
          if (site.isRuined && i > courses - 2 && draw() < 0.5) continue;
          const longX = i % 2 === 0 ? 0.44 : 0.28;
          const longZ = i % 2 === 0 ? 0.28 : 0.44;
          const at = frameAt(
            sx * (w * 0.5 - longX * 0.32),
            (i + 0.5) * stepH,
            sz * (l * 0.5 - longZ * 0.32),
            0,
          );
          block(site, at, draw, {
            size: [longX, stepH - 0.014, longZ],
            row: site.hue.trim,
            tone: site.hue.step - 0.02 + wobble(draw, 0.07),
            rough: 0.022,
          });
        }
      }
    }
  }

  /** Carved timber jetty brackets supporting the overhanging upper half-timbered floor. */
  #jettyBrackets(): void {
    const joiner = this.#site.joiner();
    const [w, l, y] = [this.#w, this.#l, this.#lowerH];
    const alongL = Math.max(3, Math.round(l / 1.45));
    for (const s of SIDES) {
      for (let i = 0; i <= alongL; i++) {
        const z = lerp(-l * 0.46, l * 0.46, i / alongL);
        joiner.bar(
          [s * (w * 0.5 - 0.02), y - 0.54, z],
          [s * (w * 0.5 + 0.24), y - 0.04, z],
          0.12,
          R.timber,
          -0.06,
        );
      }
    }
    const alongW = Math.max(2, Math.round(w / 1.55));
    for (const s of SIDES) {
      for (let i = 0; i <= alongW; i++) {
        const x = lerp(-w * 0.44, w * 0.44, i / alongW);
        joiner.bar(
          [x, y - 0.54, s * (l * 0.5 - 0.02)],
          [x, y - 0.04, s * (l * 0.5 + 0.22)],
          0.12,
          R.timber,
          -0.06,
        );
      }
    }
  }

  /** Jettied half-timbered upper storey with plaster walls, oak posts, braces & upper windows. */
  #upperTimberStorey(): void {
    const site = this.#site;
    const jOut = 0.2;
    const uw = this.#w + jOut * 2;
    const ul = this.#l + jOut * 2;
    const y0 = this.#lowerH;
    const h = this.#upperH;
    const faces: readonly (readonly [Matrix4, number, boolean, number])[] = [
      [frameAt(0, y0, ul * 0.5, 0), uw, true, 0],
      [frameAt(0, y0, -ul * 0.5, Math.PI), uw, true, 1],
      [frameAt(uw * 0.5, y0, 0, Math.PI / 2), ul, false, 2],
      [frameAt(-uw * 0.5, y0, 0, -Math.PI / 2), ul, false, 3],
    ];
    for (const [frame, wide, isGable, k] of faces) {
      const topLimit = isGable ? this.#rise + h : h;
      const sheet = flatOf(frame, wide, -0.05, topLimit, this.#seed + 60 + k);
      const gableTop: Top | undefined = isGable
        ? (t): number => this.#roofY((t - 0.5) * wide) - y0 - 0.08
        : undefined;
      const top = this.#upperTop(sheet, gableTop, h, k);
      const openings = this.#upperOpenings(k, wide, isGable, h);
      this.#upperWalls[k] = raise(site, sheet, this.#seed + 80 + k * 7, {
        openings,
        top,
        isClean: !site.isRuined,
        thick: 0.26,
        hasInside: site.isDerelict,
        skin: this.#upperSkin,
        ivy: 0.18 + 0.28 * site.wild,
        course: 0.25,
        long: 0.44,
        cell: 0.34,
        base: -4,
      });
      this.#fitUpperOpenings(sheet, openings, top);
      if (!site.isRuined && this.#upperSkin === "plaster") {
        this.#halfTimbers(frame, wide, h, isGable);
      }
    }
  }

  #upperTop(
    sheet: Sheet,
    gableTop: Top | undefined,
    h: number,
    k: number,
  ): Top | undefined {
    if (!this.#site.isRuined) return gableTop;
    const broken = brokenTop(
      sheet,
      this.#seed + 90 + k,
      h * 0.25,
      h + this.#rise,
      {
        breach: 0.3 + k * 0.15,
        wide: 0.32,
      },
    );
    return (t) => Math.min(gableTop ? gableTop(t) : h, broken(t));
  }

  #upperOpenings(
    k: number,
    wide: number,
    isGable: boolean,
    h: number,
  ): Opening[] {
    const out: Opening[] = [];
    if (k === 0) {
      // Twin flanking upper windows beside the central sack-hoist loading shutter.
      out.push(
        { t: 0.24, v: 0.55, w: 0.58, h: 0.92, isArched: false, kind: "window" },
        { t: 0.76, v: 0.55, w: 0.58, h: 0.92, isArched: false, kind: "window" },
      );
      return out;
    }
    const n = isGable ? 2 : Math.max(2, Math.floor(wide / 2.3));
    for (let i = 0; i < n; i++) {
      out.push({
        t: (i + 0.5) / n,
        v: clamp(h * 0.28, 0.45, 0.75),
        w: 0.56,
        h: 0.9,
        isArched: false,
        kind: "window",
      });
    }
    return out;
  }

  #fitUpperOpenings(
    sheet: Sheet,
    openings: readonly Opening[],
    top: Top | undefined,
  ): void {
    const site = this.#site;
    const draw = site.draws("upper-openings");
    for (const o of openings) {
      if (top !== undefined && top(o.t) < o.v + o.h + 0.15) continue;
      const frame = sheet.frameAt(o.t, o.v);
      glaze(site, frame, o, draw, {
        deep: 0.12,
        isLit: true,
        hasBox: !site.isDerelict && draw() < 0.6,
        shutter: R.canna,
        hasStone: false,
      });
      // Timber window casing.
      const j = site.joiner(frame);
      for (const s of SIDES) {
        j.box(
          [s * (o.w * 0.5 + 0.05), o.h * 0.5, 0.04],
          [0.09, o.h + 0.1, 0.1],
          R.timber,
          -0.02,
        );
      }
      j.box([0, o.h + 0.05, 0.04], [o.w + 0.26, 0.09, 0.12], R.timber, 0.02);
      j.box([0, -0.04, 0.05], [o.w + 0.26, 0.09, 0.14], R.timber, 0.04);
    }
  }

  /** Exposed dark oak half-timbering framing the upper plaster walls & gable. */
  #halfTimbers(
    frame: Matrix4,
    wide: number,
    h: number,
    isGable: boolean,
  ): void {
    const j = this.#site.joiner(frame);
    const y0 = this.#lowerH;
    const bays = Math.max(3, Math.round(wide / 1.55));
    // Sill beam & eave wall-plate beam.
    j.box([0, 0.06, 0.05], [wide + 0.08, 0.18, 0.14], R.timber, -0.02);
    j.box([0, h - 0.06, 0.05], [wide + 0.08, 0.17, 0.14], R.timber, 0.02);
    for (let i = 0; i <= bays; i++) {
      const x = (i / bays - 0.5) * (wide - 0.16);
      const topY = isGable ? this.#roofY(x) - y0 - 0.1 : h - 0.08;
      j.box([x, topY * 0.5, 0.04], [0.14, topY, 0.11], R.timber, -0.03);
    }
    // Corner diagonal knee braces.
    for (const s of SIDES) {
      j.bar(
        [s * (wide * 0.5 - 0.12), h * 0.3, 0.04],
        [s * (wide * 0.5 - 0.85), h - 0.1, 0.04],
        0.11,
        R.timber,
        -0.02,
        0.09,
      );
      j.bar(
        [s * (wide * 0.5 - 0.12), h * 0.55, 0.04],
        [s * (wide * 0.5 - 0.72), 0.12, 0.04],
        0.1,
        R.timber,
        -0.04,
        0.08,
      );
    }
    if (isGable) {
      const collarY = h + this.#rise * 0.45;
      const halfCollar = wide * 0.34;
      j.box([0, collarY, 0.04], [halfCollar * 2, 0.14, 0.11], R.timber, 0);
    }
  }

  /** Pitched flared roof with slipped tiles and rafters in ruin. */
  #roof(): void {
    const site = this.#site;
    const halfL = this.#l * 0.5 + 0.58;
    const reach = this.#reach;
    const eaveDrop = ((this.#rise * this.#over) / (this.#w * 0.5)) * 0.62;
    const long = Math.hypot(reach, this.#rise + eaveDrop) * 1.02;
    for (const s of SIDES) {
      const sheet = sheetOf(frameAt(0, 0, 0, 0), {
        at: (t, v) => {
          const c = 1 - v / long;
          const sag = this.#sag * Math.sin(Math.PI * clamp(t)) * (1 - 0.35 * c);
          const wave = noise(t * this.#l * 0.8 + this.#seed, v * 0.6 + s) - 0.5;
          return [
            s * reach * c,
            this.#roofY(reach * c) - sag + 0.06 * wave,
            s * lerp(halfL, -halfL, t),
          ];
        },
        low: 0,
        high: long,
        long: () => halfL * 2,
        isClosed: false,
        find: ([x, , z]) => [
          clamp(0.5 - (s * z) / (2 * halfL)),
          (1 - Math.abs(x) / reach) * long,
        ],
      });
      if (!site.isRuined) {
        const field = site.isFailing
          ? tornIn(site, sheet, this.#seed + 110 + s, 1.5, 0.14)
          : undefined;
        roofOver(site, sheet, this.#seed + 120 + s, {
          green: 0.36 + 0.24 * site.wild,
          field,
        });
        garland(
          site,
          [
            [s * reach, this.#roofY(reach) - 0.04, -halfL * 0.88],
            [s * reach, this.#roofY(reach) - 0.04, halfL * 0.88],
          ],
          this.#seed + 128 + s,
          { per: 82, drop: 0.32, bare: 0.3, size: 0.072 },
        );
      }
      this.#vergeAndRafters(s, halfL, reach);
    }
    this.#ridgeTiles(halfL);
    if (this.#rise > this.#w * 0.72) addGableFinials(site, this.#ridgeY, halfL);
  }

  /** Whether a rafter at `z` rests squarely on a standing upper side wall. */
  #isCarried(s: Side, z: number, foot: Vec3, head: Vec3): boolean {
    const uw = this.#w + 0.4;
    const ul = this.#l + 0.4;
    const share = (s * (uw * 0.5) - foot[0]) / (head[0] - foot[0]);
    if (share <= 0 || share >= 1) return false;
    const under = lerp(foot[1], head[1], share) - this.#lowerH - 0.07;
    const wall = this.#upperWalls[s > 0 ? 2 : 3];
    return SIDES.every((e) => {
      const along = clamp(0.5 - (s * (z + e * 0.06)) / ul);
      return wall?.covers(along, under) === true;
    });
  }

  #vergeAndRafters(s: Side, halfL: number, reach: number): void {
    const site = this.#site;
    const j = site.joiner();
    const draw = drawsFrom(this.#seed + 140 + s);
    const count = Math.max(6, Math.round((halfL * 2) / 0.72));
    for (let i = 0; i <= count; i++) {
      if (site.isDerelict && draw() < site.decay * 0.45) continue;
      const z = lerp(-this.#l * 0.48, this.#l * 0.48, i / count);
      const headC = site.isRuined ? lerp(0.24, 0.72, draw()) : 0.78;
      const startC = site.isFailing ? 0.04 : headC;
      const foot: Vec3 = [
        s * reach * 0.96,
        this.#roofY(reach * 0.96) - 0.14,
        z,
      ];
      const head: Vec3 = [
        s * reach * startC,
        this.#roofY(reach * startC) - 0.18,
        z,
      ];
      if (site.isRuined && !this.#isCarried(s, z, foot, head)) continue;
      j.bar(foot, head, 0.1, R.timber, -0.06, 0.12);
    }
    if (!site.isRuined) this.#bargeboards(s, halfL, reach);
  }

  #bargeboards(s: Side, halfL: number, reach: number): void {
    const j = this.#site.joiner();
    for (const ez of SIDES) {
      const at = (i: number): Vec3 => [
        s * reach * (i / 6),
        this.#roofY((reach * i) / 6) - 0.06,
        ez * (halfL + 0.04),
      ];
      for (let i = 1; i <= 6; i++) {
        j.bar(at(i - 1), at(i), 0.17, R.timber, 0.04, 0.08);
      }
    }
  }

  #ridgeTiles(halfL: number): void {
    const site = this.#site;
    if (site.isRuined) return;
    const draw = drawsFrom(this.#seed + 160);
    const j = site.joiner();
    const n = Math.round((halfL * 2) / 0.42);
    const row = ROOFS[site.roof].row;
    for (let i = 0; i <= n; i++) {
      if (site.isFailing && draw() < 0.25) continue;
      const y = this.#ridgeY + 0.04 - this.#sag * Math.sin((Math.PI * i) / n);
      j.box(
        [0, y, lerp(-halfL, halfL, i / n)],
        [0.28, 0.14, (halfL * 2) / n - 0.02],
        row,
        -0.02 + wobble(draw, 0.09),
      );
    }
  }

  /** Gabled dormer sack-hoist jutting from the front gable peak with pulley beam & rope. */
  #dormerHoist(): void {
    const site = this.#site;
    // Do not float a dormer hoist above a collapsed front gable in ruin.
    if (site.isRuined) return;
    const zFront = this.#l * 0.5 + 0.24;
    const baseY = this.#eaveY + 0.12;
    const hoodW = 1.38 + site.rank * 0.08;
    const hoodH = 1.42;
    const out = 1.05;
    const frame = frameAt(0, baseY, zFront, 0);
    const j = site.joiner(frame);
    // Loading shutter doors in the upper gable bay.
    const doorRow = site.isRuined ? R.timber : R.blue;
    j.box(
      [0, hoodH * 0.48, -0.02],
      [hoodW * 0.84, hoodH * 0.9, 0.1],
      doorRow,
      -0.04,
    );
    j.box([0, hoodH * 0.48, 0.04], [0.05, hoodH * 0.88, 0.05], R.dark, 0.06);
    for (const s of SIDES) {
      j.box(
        [s * hoodW * 0.45, hoodH * 0.48, 0.04],
        [0.1, hoodH * 0.96, 0.12],
        R.timber,
        -0.02,
      );
    }
    // Projecting gabled hoist hood protecting the sack pulley.
    const peakY = hoodH + hoodW * 0.48;
    for (const s of SIDES) {
      const p0: Vec3 = [0, peakY, out];
      const p1: Vec3 = [s * (hoodW * 0.65), hoodH - 0.08, out];
      j.bar(p0, p1, 0.12, R.timber, 0.04, 0.08);
      j.bar(
        [s * (hoodW * 0.48), hoodH - 0.06, -0.15],
        [s * (hoodW * 0.48), hoodH - 0.06, out - 0.06],
        0.1,
        R.timber,
        -0.02,
      );
      j.bar(
        [s * (hoodW * 0.48), hoodH - 0.68, -0.02],
        [s * (hoodW * 0.48), hoodH - 0.08, out * 0.72],
        0.09,
        R.timber,
        -0.05,
      );
      const sheet = sheetOf(frame, {
        at: (t, v) => [
          s * (hoodW * 0.68) * (1 - v),
          lerp(hoodH - 0.08, peakY + 0.04, v),
          lerp(-0.22, out + 0.08, s > 0 ? t : 1 - t),
        ],
        low: 0,
        high: 1,
        long: () => out + 0.3,
        isClosed: false,
        find: ([x, , z]) => [
          clamp((z + 0.22) / (out + 0.3)),
          1 - Math.abs(x) / (hoodW * 0.68),
        ],
      });
      roofOver(site, sheet, this.#seed + 190 + s, { green: 0.2 });
    }
    // Projecting timber hoist beam, iron pulley wheel, and hanging hemp rope.
    const tilt = site.isRuined ? -0.18 : 0;
    const beamEnd: Vec3 = [0, peakY - 0.26 + tilt, out + 0.52];
    j.bar([0, peakY - 0.26, -0.25], beamEnd, 0.14, R.timber, -0.04);
    const wheel = cylinderOf(0.18, 0.18, 0.07, 12)
      .turnedZ(Math.PI / 2)
      .shifted(0, beamEnd[1] - 0.16, beamEnd[2] - 0.14);
    j.add(wheel, R.dark, 0.08);
    if (!site.isRuined) {
      const sackPart = site.paint.moving({
        kind: "sway",
        pivot: j.at(0, beamEnd[1] - 0.16, beamEnd[2] - 0.14),
        axis: [0, 0, 1],
        amp: 0.055,
        speed: 1.0,
        phase: ((this.#seed * 0.6180339887) % 1) * TAU,
      });
      const rope = cylinderOf(0.022, 0.022, 1.4, 6).shifted(
        0,
        beamEnd[1] - 0.88,
        beamEnd[2] - 0.14,
      );
      sackPart.wood.add(rope, R.straw, 0.02, frame);
      // Plump miller's flour sack suspended from the hoist rope.
      const sack = cylinderOf(0.18, 0.28, 0.62, 10).shifted(
        0,
        beamEnd[1] - 1.72,
        beamEnd[2] - 0.14,
      );
      sackPart.wood.add(sack, R.cream, -0.06, frame);
      const tie = cylinderOf(0.14, 0.18, 0.14, 8).shifted(
        0,
        beamEnd[1] - 1.38,
        beamEnd[2] - 0.14,
      );
      sackPart.wood.add(tie, R.straw, -0.04, frame);
    }
  }

  /** Mounts the shared `waterwheel` sub-part flush on the mill's flank wall. */
  #mountWheel(): void {
    const site = this.#site;
    const wheelForm = waterwheel(
      {
        age: (4 - site.care) as 0 | 1 | 2 | 3 | 4,
        seed: this.#seed + 211,
        radius: this.#wheelR,
        width: this.#wheelW,
        spokes: site.rank >= 2 ? 8 : 6,
        buckets: site.rank >= 2 ? 16 : 12,
        hasTrough: true,
        style: site.rank >= 1 ? "overshot" : "undershot",
      },
      site.parts,
    );
    const wheelX =
      this.#wheelSide * (this.#w * 0.5 + this.#wheelW * 0.5 + 0.24);
    mountPart(
      {
        paint: site.paint,
        parts: site.parts,
        solids: site.solids,
        lamps: site.lamps,
      },
      wheelForm,
      [wheelX, 0, -0.15],
      0,
    );
    // Stone axle collar & splash-guard timber hood over the wall penetration.
    const axleY = this.#wheelR * 0.96 + 0.18;
    const wallX = this.#wheelSide * (this.#w * 0.5 + 0.04);
    site
      .joiner()
      .box([wallX, axleY, -0.15], [0.22, 0.65, 0.65], site.hue.trim, -0.06);
  }

  /** Entry porch (gabled timber, stone arch, or cat-slide) with steps & lantern post. */
  #frontPorch(): void {
    const site = this.#site;
    const zBase = this.#l * 0.5;
    const porchW = 2.0 + site.rank * 0.16;
    const porchD = 1.35 + site.rank * 0.1;
    addEntryPorch(site, frameAt(0, 0, zBase, 0), {
      style: this.#porchStyle,
      width: porchW,
      depth: porchD,
      height: 2.15,
      seed: this.#seed + 240,
      hasLantern: true,
    });
    if (!site.isRuined) {
      const post = lanternPost(
        {
          age: (4 - site.care) as 0 | 1 | 2 | 3 | 4,
          seed: this.#seed + 271,
          height: 2.65,
          material: "timber",
          arm: "gallows",
          reach: 6.5,
        },
        site.parts,
      );
      mountPart(
        {
          paint: site.paint,
          parts: site.parts,
          solids: site.solids,
          lamps: site.lamps,
        },
        post,
        [-this.#wheelSide * (porchW * 0.85 + 0.7), 0, zBase + porchD + 0.6],
        this.#wheelSide * 0.45,
      );
    }
  }

  #chimney(): void {
    const x = -this.#wheelSide * (this.#w * 0.32);
    const z = -this.#l * 0.26;
    addStoneChimneyStack(this.#site, frameAt(x, 0, z, 0), {
      width: 0.86 + this.#site.rank * 0.06,
      topY: this.#ridgeY + 0.95,
      pots: 2,
      seed: this.#seed + 310,
      hasBreast: false,
    });
  }

  /** Secondary timbered granary wing for heavyweight mills (weight 3..4). */
  #granaryWing(): void {
    const site = this.#site;
    const wingW = 3.2 + (site.rank - 3) * 0.5;
    const wingL = 4.2 + (site.rank - 3) * 0.6;
    const sx = -this.#wheelSide;
    const at = frameAt(
      sx * (this.#w * 0.5 + wingW * 0.42),
      0,
      -this.#l * 0.14,
      sx * 0.06,
    );
    house(site, at, {
      w: wingW,
      l: wingL,
      h: 2.55,
      rise: wingW * 0.68,
      seed: this.#seed + 350,
      foot: -1.4,
      isPlastered: true,
      isTimbered: true,
      hasDoor: true,
      hasChimney: false,
      ivy: 0.28,
    });
    site.solids.push({
      at: [sx * (this.#w * 0.5 + wingW * 0.42), 1.4, -this.#l * 0.14],
      half: [wingW * 0.5, 1.5, wingL * 0.5],
      turn: sx * 0.06,
    });
  }

  /** Carved millstone leaning by the steps, garden verge, and ruin rubble. */
  #yardDetails(): void {
    const site = this.#site;
    const sx = -this.#wheelSide;
    // Leaning carved millstone beside the entry wall.
    const stone = cylinderOf(0.54, 0.54, 0.22, 16)
      .turnedX(Math.PI * 0.42)
      .turnedY(sx * 0.25)
      .shifted(sx * (this.#w * 0.36), 0.48, this.#l * 0.5 + 0.22);
    site.paint.wood.add(stone, site.hue.trim, -0.05);
    const hub = cylinderOf(0.14, 0.14, 0.26, 10)
      .turnedX(Math.PI * 0.42)
      .turnedY(sx * 0.25)
      .shifted(sx * (this.#w * 0.36), 0.48, this.#l * 0.5 + 0.22);
    site.paint.wood.add(hub, R.dark, 0.05);

    footBeds(site, site.draws("beds"), this.#w * 0.58, {
      n: 11 + site.rank * 2,
      clear: 0.72,
    });
    if (site.isDerelict) {
      rubble(
        site,
        site.draws("rubble"),
        (site.isRuined ? 8 : 4) + site.rank * 2,
        (d) => [
          wobble(d, this.#w * 0.92),
          -this.#l * 0.52 + wobble(d, this.#l * 0.35),
        ],
        { size: 0.44 + site.rank * 0.05 },
      );
      this.#hugWeeds();
    }
  }

  /** Keeps ruined weed blades tight against the mill walls and brook trough rim. */
  #hugWeeds(): void {
    const site = this.#site;
    const draw = drawsFrom(this.#seed + 400);
    const troughX = this.#wheelSide * (this.#w * 0.5 + this.#wheelW + 0.55);
    for (let i = 0; i < 32; i++) {
      const onTrough = i < 12;
      const x = onTrough
        ? troughX + wobble(draw, 0.55)
        : (i % 2 === 0 ? -1 : 1) * (this.#w * 0.5 + lerp(0.06, 0.34, draw()));
      const z = onTrough
        ? wobble(draw, this.#wheelR * 2.1)
        : wobble(draw, this.#l * 0.96);
      const tall = lerp(0.11, 0.24, draw());
      site.paint.bags.leaves.add({
        p: [x, tall * 0.65, z],
        n: UP,
        dir: [wobble(draw, 0.5), 1, wobble(draw, 0.5)],
        w: tall,
        h: tall * 0.22,
        mark: MARK.streak,
        row: draw() < 0.55 ? R.lawn : R.moss,
        tone: -0.08 + wobble(draw, 0.1),
        face: 0.85,
        flex: 0.015,
        seed: draw(),
      });
    }
  }
}

/** Builds a compositional Watermill with varied cladding, porches, dormers, waterwheel & ivy. */
export function watermill(asked: WatermillAsked, parts: Parts): Form {
  const defaults = pickBuildingDefaults("watermill", asked);
  const { site, draw, seed } = openBuilding(
    "watermill",
    asked,
    defaults,
    parts,
  );
  const frontZ = new WatermillBuilder(
    site,
    draw,
    seed,
    asked.wheelSide,
  ).build();
  return finishBuilding(site, frontZ);
}
