// Working Workshop and Forge: half-timbered timber-frame hall with stout
// stepped stone chimney stack & forge hearth hood, open side work porch under a
// striped canvas `awning` with blacksmith's anvil on an oak block, quench
// trough, tool rack, stacked seasoned timber, and warm forge hearth night glow.
// At age 4 the chimney top crumbles, porch awning sags & tears, yard overgrows,
// and the forge hearth goes cold and dark (`lamps: []`).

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
import { boxOf, cylinderOf, torusOf, turnedOf } from "../bodies.ts";
import type { Age, Form } from "../form.ts";
import { frameAt, within } from "../home/space.ts";
import { SIDES, type Side, flared } from "../home/volumes.ts";
import { footBeds } from "../landmark/beds.ts";
import { block, ring } from "../landmark/courses.ts";
import { garland } from "../landmark/garland.ts";
import { rubble } from "../landmark/ground.ts";
import { house } from "../landmark/house.ts";
import { door, glaze, lantern } from "../landmark/openings.ts";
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
import { stack } from "../landmark/things.ts";
import { type Wall, raise } from "../landmark/walls.ts";
import { R } from "../paint/light.ts";
import { MARK } from "../paint/marks.ts";
import type { Parts } from "../paint/paint.ts";
import {
  type AwningStripe,
  awning,
  lanternPost,
  mountPart,
} from "../parts/index.ts";
import { gridOf } from "../surface.ts";
import { Matrix4 } from "../three.ts";
import {
  type BuildingAsked,
  finishBuilding,
  openBuilding,
  scatterBaseWeeds,
} from "./common.ts";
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

export interface WorkshopAsked extends BuildingAsked {
  /** Which side holds the open forge porch & striped awning (-1 left, +1 right). */
  readonly forgeSide?: Side;
  /** Stripe color of the forge work-yard awning. */
  readonly stripe?: AwningStripe;
}

const STRIPES: readonly AwningStripe[] = ["ochre", "coral", "blue", "rose"];
const PORCH_STYLES: readonly PorchStyle[] = [
  "gabled-timber",
  "stone-arch",
  "cat-slide",
];
const WING_STYLES: readonly WingStyle[] = [
  "woodshed",
  "glazed-bay",
  "stone-annex",
];

function pickWingStyle(rank: number, draw: Draw): WingStyle | undefined {
  if (rank < 1 || rank >= 3 || draw() >= 0.78) return undefined;
  return oneOf(WING_STYLES, draw);
}

class WorkshopBuilder {
  readonly #site: Site;
  readonly #seed: number;
  readonly #w: number;
  readonly #l: number;
  readonly #h: number;
  readonly #rise: number;
  readonly #over: number;
  readonly #forgeSide: Side;
  readonly #stripe: AwningStripe;
  readonly #porchStyle: PorchStyle;
  readonly #dormerStyle: DormerStyle;
  readonly #hasDormers: boolean;
  readonly #hasMonitor: boolean;
  readonly #wingStyle: WingStyle | undefined;
  readonly #shutterRow: number;
  readonly #hasBackChimney: boolean;
  readonly #sag: number;
  readonly #walls: (Wall | undefined)[] = [];

  constructor(
    site: Site,
    draw: Draw,
    seed: number,
    forgeSide: Side | undefined,
    stripe: AwningStripe | undefined,
  ) {
    const { rank, isSlender, decay } = site;
    this.#site = site;
    this.#seed = seed;
    const widthScale = isSlender ? 0.9 : 1.08;
    this.#w =
      at5([4.4, 5.2, 6.0, 6.8, 7.6], rank) *
      widthScale *
      range(draw, 0.94, 1.06);
    this.#l = at5([5.0, 6.0, 7.0, 8.0, 9.0], rank) * range(draw, 0.94, 1.07);
    this.#h = at5([3.0, 3.3, 3.6, 3.95, 4.3], rank) * (isSlender ? 1.08 : 0.94);
    this.#rise = this.#w * range(draw, 0.56, 0.84);
    this.#over = 0.54 + rank * 0.04;
    this.#forgeSide = forgeSide ?? (draw() < 0.5 ? 1 : -1);
    this.#stripe = stripe ?? oneOf(STRIPES, draw);
    this.#porchStyle = oneOf(PORCH_STYLES, draw);
    this.#dormerStyle = draw() < 0.55 ? "arched" : "gabled";
    const roofMood = draw();
    this.#hasDormers = roofMood < 0.68;
    this.#hasMonitor = roofMood >= 0.34 && rank >= 1;
    this.#wingStyle = pickWingStyle(rank, draw);
    this.#shutterRow = pickShutterRow(site.roof, draw);
    this.#hasBackChimney = draw() < 0.55;
    this.#sag = 0.05 + 0.34 * decay;
  }

  get #age(): Age {
    return (4 - this.#site.care) as Age;
  }

  get #ridgeY(): number {
    return this.#h + this.#rise;
  }

  get #reach(): number {
    return this.#w * 0.5 + this.#over;
  }

  readonly #roofY = (x: number): number => {
    const eaveDrop = ((this.#rise * this.#over) / (this.#w * 0.5)) * 0.62;
    return lerp(
      this.#ridgeY,
      this.#h - eaveDrop,
      flared(Math.min(1, Math.abs(x) / this.#reach), 1.14),
    );
  };

  build(): number {
    const site = this.#site;
    this.#hallWalls();
    this.#pitchedRoof();
    if (this.#hasMonitor) this.#ridgeMonitor();
    if (this.#hasDormers) this.#roofDormers();
    this.#forgeChimneyAndHearth();
    if (this.#hasBackChimney) this.#backChimney();
    this.#workPorchAwning();
    this.#smithyYardProps();
    if (site.rank >= 3) this.#carpentryWing();
    else if (this.#wingStyle !== undefined) this.#sideLeanTo();
    this.#grounds();
    site.solids.push({
      at: [0, this.#h * 0.5, 0],
      half: [this.#w * 0.52, this.#h * 0.5, this.#l * 0.52],
      turn: 0,
    });
    return this.#l * 0.5 + 4.1;
  }

  #roofDormers(): void {
    const side: Side = this.#forgeSide > 0 ? -1 : 1;
    const count = this.#l >= 6.8 ? 2 : 1;
    const zs = count === 2 ? [-this.#l * 0.22, this.#l * 0.22] : [0.25];
    for (const [i, z] of zs.entries()) {
      addRoofDormer(this.#site, {
        side,
        z,
        faceX: this.#w * 0.44,
        roofY: this.#roofY,
        width: 1.08,
        height: 1.08,
        style: this.#dormerStyle,
        seed: this.#seed + 510 + i * 23,
        shutter: this.#shutterRow,
      });
    }
  }

  #backChimney(): void {
    const sx: Side = this.#forgeSide > 0 ? -1 : 1;
    addStoneChimneyStack(
      this.#site,
      frameAt(sx * (this.#w * 0.28), 0, -this.#l * 0.48 - 0.16, 0),
      {
        width: 0.78,
        topY: this.#ridgeY + 0.85,
        pots: 2,
        seed: this.#seed + 580,
        hasBreast: true,
      },
    );
  }

  #sideLeanTo(): void {
    if (this.#wingStyle === undefined) return;
    const side: Side = this.#forgeSide > 0 ? -1 : 1;
    addLeanToWing(this.#site, {
      side,
      attachX: this.#w * 0.5,
      z: -this.#l * 0.08,
      width: 1.75 + this.#site.rank * 0.18,
      length: this.#l * 0.56,
      eaveInY: this.#h - 0.12,
      eaveOutY: Math.max(2.1, this.#h - 1.05),
      style: this.#wingStyle,
      seed: this.#seed + 610,
    });
  }

  /** Half-timbered timber-frame hall on a stout stone plinth foundation (`sink: 1.2`). */
  #hallWalls(): void {
    const site = this.#site;
    const [w, l] = [this.#w, this.#l];
    site
      .joiner()
      .box([0, -0.7, 0], [w + 0.38, 1.44, l + 0.38], site.hue.main, -0.14);
    const faces: readonly (readonly [Matrix4, number, boolean, number])[] = [
      [frameAt(0, 0, l * 0.5, 0), w, true, 0],
      [frameAt(0, 0, -l * 0.5, Math.PI), w, true, 1],
      [frameAt(w * 0.5, 0, 0, Math.PI / 2), l, false, 2],
      [frameAt(-w * 0.5, 0, 0, -Math.PI / 2), l, false, 3],
    ];
    for (const [frame, wide, isGable, k] of faces) {
      this.#hallFace(frame, wide, isGable, k);
    }
    addEntryPorch(site, frameAt(0, 0, l * 0.5, 0), {
      style: this.#porchStyle,
      width: 2.05 + site.rank * 0.14,
      depth: 1.28 + site.rank * 0.08,
      height: Math.min(2.35, this.#h - 0.45),
      seed: this.#seed + 71,
      hasLantern: true,
    });
  }

  #hallFace(frame: Matrix4, wide: number, isGable: boolean, k: number): void {
    const site = this.#site;
    const h = this.#h;
    const topLimit = isGable ? h + this.#rise : h;
    const sheet = flatOf(frame, wide, -1.45, topLimit, this.#seed + k * 7);
    const gableTop: Top | undefined = isGable
      ? (t): number => this.#roofY((t - 0.5) * wide) - 0.08
      : undefined;
    const top = this.#wallTop(sheet, gableTop, k);
    const isForgeWall =
      (k === 2 && this.#forgeSide > 0) || (k === 3 && this.#forgeSide < 0);
    const openings = this.#hallOpenings(k, wide, isForgeWall);
    this.#walls[k] = raise(site, sheet, this.#seed + 20 + k * 9, {
      openings,
      top,
      isClean: !site.isRuined,
      thick: 0.36,
      hasInside: site.isDerelict,
      skin: isForgeWall ? "stone" : "plaster",
      ivy: 0.26 + 0.34 * site.wild,
      course: 0.28,
      long: 0.54,
      cell: 0.34,
      foot: 1.05,
    });
    this.#fitHallOpenings(sheet, openings, top, isForgeWall);
    this.#stoneDado(sheet, k);
    if (!isForgeWall && !site.isRuined) {
      this.#timberFrame(frame, wide, isGable, k === 0);
    }
  }

  #stoneDado(sheet: Sheet, k: number): void {
    const site = this.#site;
    const common = {
      h: 0.96,
      out: 0.09,
      deep: 0.34,
      row: site.hue.main,
      tone: -0.06,
      gone: site.decay * 0.14,
    };
    if (k === 0) {
      ring(site, sheet, 0.52, {
        ...common,
        seed: this.#seed + 50,
        from: 0.02,
        till: 0.32,
      });
      ring(site, sheet, 0.52, {
        ...common,
        seed: this.#seed + 65,
        from: 0.68,
        till: 0.98,
      });
      return;
    }
    ring(site, sheet, 0.52, {
      ...common,
      seed: this.#seed + 50 + k,
      from: 0,
      till: 1,
    });
  }

  #wallTop(
    sheet: Sheet,
    gableTop: Top | undefined,
    k: number,
  ): Top | undefined {
    if (!this.#site.isRuined) return gableTop;
    const broken = brokenTop(
      sheet,
      this.#seed + 30 + k,
      this.#h * 0.45,
      this.#ridgeY,
      {
        breach: 0.34 + k * 0.16,
        wide: 0.3,
      },
    );
    return (t): number => Math.min(gableTop ? gableTop(t) : this.#h, broken(t));
  }

  #hallOpenings(k: number, wide: number, isForgeWall: boolean): Opening[] {
    if (isForgeWall) return [];
    if (k === 0) {
      const out: Opening[] = [
        {
          t: 0.5,
          v: 0.08,
          w: 1.38 + this.#site.rank * 0.08,
          h: 2.15,
          isArched: true,
          kind: "door",
        },
        {
          t: 0.5,
          v: this.#h + 0.25,
          w: 0.62,
          h: 0.88,
          isArched: true,
          kind: "window",
        },
      ];
      if (wide > 5.4) {
        out.push(
          {
            t: 0.17,
            v: 1.15,
            w: 0.64,
            h: 1.0,
            isArched: false,
            kind: "window",
          },
          {
            t: 0.83,
            v: 1.15,
            w: 0.64,
            h: 1.0,
            isArched: false,
            kind: "window",
          },
        );
      }
      return out;
    }
    const count = Math.max(2, Math.floor(wide / 2.2));
    return Array.from({ length: count }, (_, i) => ({
      t: (i + 0.5) / count,
      v: 1.15,
      w: 0.68,
      h: 1.02,
      isArched: false,
      kind: "window" as const,
    }));
  }

  #fitHallOpenings(
    sheet: Sheet,
    openings: readonly Opening[],
    top: Top | undefined,
    isForgeWall: boolean,
  ): void {
    const site = this.#site;
    const draw = site.draws("hall-openings");
    for (const o of openings) {
      if (top !== undefined && top(o.t) < o.v + o.h + 0.12) continue;
      const frame = sheet.frameAt(o.t, o.v);
      if (o.kind === "door") {
        door(site, frame, o, draw, {
          deep: 0.22,
          row: R.timber,
          hasLamps: true,
        });
      } else {
        glaze(site, frame, o, draw, {
          deep: 0.14,
          isLit: true,
          hasBox: site.isTended && draw() < 0.72,
          shutter: this.#shutterRow,
          hasStone: isForgeWall,
        });
      }
    }
  }

  /** Heavy dark-oak timber framing (sill, mid-rail, wall-plate, posts, diagonal braces). */
  #timberFrame(
    frame: Matrix4,
    wide: number,
    isGable: boolean,
    hasDoor: boolean,
  ): void {
    const j = this.#site.joiner(frame);
    const h = this.#h;
    const bays = Math.max(3, Math.round(wide / 1.65));
    if (hasDoor) {
      const doorHalf = (1.38 + this.#site.rank * 0.08) * 0.5 + 0.28;
      const sideLen = Math.max(0.4, wide * 0.5 - doorHalf);
      for (const s of SIDES) {
        j.box(
          [s * (doorHalf + sideLen * 0.5), 1.02, 0.06],
          [sideLen, 0.16, 0.14],
          R.timber,
          -0.03,
        );
      }
    } else {
      j.box([0, 1.02, 0.06], [wide + 0.1, 0.16, 0.14], R.timber, -0.03);
    }
    j.box([0, h - 0.08, 0.06], [wide + 0.1, 0.18, 0.15], R.timber, 0.02);
    for (let i = 0; i <= bays; i++) {
      const x = (i / bays - 0.5) * (wide - 0.16);
      if (hasDoor && Math.abs(x) < 0.85) continue;
      const topY = isGable ? this.#roofY(x) - 0.12 : h - 0.08;
      j.box(
        [x, (1.02 + topY) * 0.5, 0.04],
        [0.15, topY - 1.02, 0.12],
        R.timber,
        -0.02,
      );
    }
    for (const s of SIDES) {
      j.bar(
        [s * (wide * 0.5 - 0.14), h * 0.45, 0.05],
        [s * (wide * 0.5 - 0.92), h - 0.12, 0.05],
        0.12,
        R.timber,
        -0.02,
        0.09,
      );
    }
    if (isGable) {
      const collarY = h + this.#rise * 0.52;
      j.box([0, collarY, 0.05], [wide * 0.44, 0.14, 0.12], R.timber, 0);
    }
  }

  /** Pitched clay/slate roof with sweeping eaves and exposed rafters. */
  #pitchedRoof(): void {
    const site = this.#site;
    const halfL = this.#l * 0.5 + 0.55;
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
          ? tornIn(site, sheet, this.#seed + 100 + s, 1.5, 0.14)
          : undefined;
        roofOver(site, sheet, this.#seed + 115 + s, {
          green: 0.34 + 0.26 * site.wild,
          field,
        });
        garland(
          site,
          [
            [s * reach, this.#roofY(reach) - 0.04, -halfL * 0.88],
            [s * reach, this.#roofY(reach) - 0.04, halfL * 0.88],
          ],
          this.#seed + 123 + s,
          { per: 80, drop: 0.3, bare: 0.34, size: 0.07 },
        );
      }
      this.#roofTimbers(s, halfL, reach);
    }
    this.#ridge(halfL);
    if (this.#rise > this.#w * 0.68) addGableFinials(site, this.#ridgeY, halfL);
  }

  /** Whether a rafter at `z` rests squarely on a standing side wall. */
  #isCarried(s: Side, z: number, foot: Vec3, head: Vec3): boolean {
    const share = (s * (this.#w * 0.5) - foot[0]) / (head[0] - foot[0]);
    if (share <= 0 || share >= 1) return false;
    const under = lerp(foot[1], head[1], share) - 0.07;
    const wall = this.#walls[s > 0 ? 2 : 3];
    return SIDES.every((e) => {
      const along = clamp(0.5 - (s * (z + e * 0.06)) / this.#l);
      return wall?.covers(along, under) === true;
    });
  }

  #roofTimbers(s: Side, halfL: number, reach: number): void {
    const site = this.#site;
    const j = site.joiner();
    const draw = drawsFrom(this.#seed + 130 + s);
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
        j.bar(at(i - 1), at(i), 0.17, R.timber, 0.03, 0.08);
      }
    }
  }

  #ridge(halfL: number): void {
    const site = this.#site;
    if (site.isRuined) return;
    const draw = drawsFrom(this.#seed + 145);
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
        -0.02 + wobble(draw, 0.08),
      );
    }
  }

  /** Louvered forge smoke-vent ridge monitor crowning the workshop roof (weight 1..4). */
  #ridgeMonitor(): void {
    const site = this.#site;
    if (site.isRuined) return;
    const mw = 1.2 + site.rank * 0.12;
    const ml = this.#l * 0.34;
    const mh = 0.62;
    const y0 = this.#ridgeY - 0.18;
    const j = site.joiner();
    for (const sx of SIDES) {
      for (const sz of SIDES) {
        j.bar(
          [sx * mw * 0.45, y0 - 0.2, sz * ml * 0.45],
          [sx * mw * 0.45, y0 + mh, sz * ml * 0.45],
          0.09,
          R.timber,
          -0.04,
        );
      }
      // Louver slats along the vent sides.
      for (const lv of [0.18, 0.34, 0.5]) {
        j.box(
          [sx * mw * 0.46, y0 + lv, 0],
          [0.06, 0.06, ml * 0.92],
          R.timber,
          -0.06,
        );
      }
    }
    for (const s of SIDES) {
      const sheet = sheetOf(frameAt(0, 0, 0, 0), {
        at: (t, v) => [
          s * (mw * 0.72) * (1 - v),
          lerp(y0 + mh - 0.04, y0 + mh + mw * 0.36, v),
          lerp(-ml * 0.58, ml * 0.58, s > 0 ? t : 1 - t),
        ],
        low: 0,
        high: 1,
        long: () => ml * 1.16,
        isClosed: false,
        find: ([x, , z]) => [
          clamp((z + ml * 0.58) / (ml * 1.16)),
          1 - Math.abs(x) / (mw * 0.72),
        ],
      });
      roofOver(site, sheet, this.#seed + 165 + s, { green: 0.16 });
    }
  }

  /** Massive stepped exterior stone forge chimney stack + forge hearth hood & glowing coals. */
  #forgeChimneyAndHearth(): void {
    const site = this.#site;
    const draw = drawsFrom(this.#seed + 190);
    const sx = this.#forgeSide;
    const cx = sx * (this.#w * 0.5 + 0.48);
    const cz = this.#l * 0.06;
    const baseW = 1.72 + site.rank * 0.12;
    const flueW = 1.05 + site.rank * 0.08;
    const stackTop = site.isRuined ? this.#ridgeY * 0.82 : this.#ridgeY + 1.45;
    const j = site.joiner();

    // Broad tapered stone chimney breast & hearth base sunk to -1.35.
    j.box([cx, 0.35, cz], [1.18, 3.4, baseW], site.hue.main, -0.08);
    // Dressed stone hearth cheek walls flanking the glowing forge firebox.
    const hearthX = cx + sx * 0.62;
    for (const sz of SIDES) {
      block(site, frameAt(hearthX, 0.52, cz + sz * (baseW * 0.42), 0), draw, {
        size: [0.96, 1.06, 0.32],
        row: site.hue.trim,
        tone: -0.04,
        rough: 0.025,
      });
    }
    // Stone forge hearth bed slab + forged iron/copper smoke hood sloping into the flue.
    j.box(
      [hearthX, 0.92, cz],
      [1.05, 0.18, baseW * 0.94],
      site.hue.trim,
      -0.06,
    );
    const hoodY = 1.92;
    for (let k = 0; k < 5; k++) {
      const f = k / 4;
      const hx = lerp(hearthX + sx * 0.42, cx + sx * 0.2, f);
      const hz = lerp(baseW * 0.96, flueW * 0.92, f);
      j.box(
        [hx, hoodY + f * 0.72, cz],
        [0.22, 0.24, hz],
        R.dark,
        0.04 + f * 0.03,
      );
    }
    // Iron hood support straps.
    for (const sz of SIDES) {
      j.bar(
        [hearthX + sx * 0.42, hoodY - 0.06, cz + sz * baseW * 0.42],
        [cx + sx * 0.12, hoodY + 0.85, cz + sz * baseW * 0.36],
        0.045,
        R.dark,
        0.08,
      );
    }
    // Tall dressed stone chimney flue rising above the roof ridge + clay chimney pots.
    stack(site, frameAt(cx, 0, cz, 0), {
      w: flueW,
      y: [1.9, stackTop],
      seed: this.#seed + 211,
    });
    if (!site.isRuined) {
      const potProfile: readonly (readonly [number, number])[] = [
        [0.13, 0],
        [0.12, 0.14],
        [0.1, 0.46],
        [0.13, 0.54],
        [0.095, 0.58],
      ];
      for (const sz of [-0.24, 0.24]) {
        site
          .carver()
          .add(
            turnedOf(potProfile, 10).shifted(cx, stackTop + 0.12, cz + sz),
            R.clay,
            -0.02 + wobble(draw, 0.08),
          );
      }
    }
    site.solids.push({
      at: [cx + sx * 0.28, 1.5, cz],
      half: [0.95, 1.8, baseW * 0.55],
      turn: 0,
    });
    this.#forgeFire(hearthX + sx * 0.12, 1.06, cz, draw);
  }

  /** Glowing orange-gold forge coals & real night `Lamp`, or cold dark ash at age 4. */
  #forgeFire(x: number, y: number, z: number, draw: Draw): void {
    const site = this.#site;
    const isCold = site.isRuined;
    const emberRow = isCold ? R.dark : R.lamp;
    // Coal mound built from clustered angular blocks.
    for (let i = 0; i < 9; i++) {
      const ox = wobble(draw, 0.44);
      const oz = wobble(draw, 0.65);
      const oy = draw() * 0.14;
      const row = !isCold && i > 5 ? R.poppy : emberRow;
      site.paint.wood.add(
        boxOf(
          lerp(0.14, 0.26, draw()),
          lerp(0.1, 0.18, draw()),
          lerp(0.14, 0.26, draw()),
        )
          .turnedY(draw() * TAU)
          .shifted(x + ox, y + oy, z + oz),
        row,
        isCold ? -0.16 : 0.24 + draw() * 0.12,
      );
    }
    if (isCold) return;
    // Warm flickering forge hearth night light bathing the awning, anvil & yard.
    site.lamps.push({
      at: [x + this.#forgeSide * 0.55, y + 0.65, z],
      reach: lerp(10.5, 5.2, site.decay),
    });
    // Rising golden forge sparks / glow marks (all R.lamp with warm tone spread for GPU spark animation).
    for (let i = 0; i < 14; i++) {
      site.paint.bags.bloom.add({
        p: [
          x + wobble(draw, 0.45),
          y + 0.18 + draw() * 0.52,
          z + wobble(draw, 0.6),
        ],
        n: UP,
        dir: [wobble(draw, 0.3), 1, wobble(draw, 0.3)],
        w: lerp(0.08, 0.18, draw()),
        h: lerp(0.05, 0.12, draw()),
        mark: MARK.puff,
        row: R.lamp,
        tone: lerp(-0.08, 0.34, draw()),
        face: 1,
        seed: draw(),
      });
    }
  }

  /** Open side work porch sheltered under a mounted striped canvas `awning`, or fallen post stumps in ruin. */
  #workPorchAwning(): void {
    const site = this.#site;
    const sx = this.#forgeSide;
    const awningW = clamp(this.#l * 0.78, 3.6, 5.8);
    const awningD = 2.65 + site.rank * 0.18;
    const awningH = clamp(this.#h * 0.88, 2.55, 3.25);
    // Stone flagstone work-yard floor beneath the awning.
    const floorX = sx * (this.#w * 0.5 + awningD * 0.56);
    site
      .joiner()
      .box(
        [floorX, -0.66, 0.15],
        [awningD + 0.65, 1.38, awningW + 0.6],
        R.earth,
        -0.1,
      );
    if (site.isRuined) {
      // Collapsed forge porch in ruin: grounded timber post stumps and a fallen eaves beam, never floating canvas.
      const postX = sx * (this.#w * 0.5 + awningD - 0.16);
      for (const sz of [-1, 1]) {
        const pz = 0.15 + sz * (awningW * 0.46);
        site
          .joiner()
          .bar(
            [postX, -0.4, pz],
            [postX + sx * 0.06, sz > 0 ? 1.15 : 0.78, pz - sz * 0.05],
            0.11,
            R.timber,
            -0.08,
          );
        site.solids.push({ at: [postX, 0, pz], radius: 0.14, height: 1.1 });
      }
      site
        .joiner()
        .bar(
          [postX - sx * 0.5, 0.08, -awningW * 0.32],
          [postX - sx * 0.15, 0.1, awningW * 0.36],
          0.1,
          R.timber,
          -0.1,
        );
      return;
    }
    const awningForm = awning(
      {
        age: this.#age,
        seed: this.#seed + 251,
        width: awningW,
        depth: awningD,
        height: awningH,
        stripe: this.#stripe,
        hasBackPosts: false,
      },
      site.parts,
    );
    // Seat the awning back ledger flush into the forge wall so zero gap opens between canopy and masonry.
    const ax = sx * (this.#w * 0.5 + awningD * 0.5 - 0.12);
    mountPart(
      {
        paint: site.paint,
        parts: site.parts,
        solids: site.solids,
        lamps: site.lamps,
      },
      awningForm,
      [ax, 0, 0.15],
      (sx * Math.PI) / 2,
    );
    lantern(
      site,
      frameAt(
        sx * (this.#w * 0.5 + awningD - 0.12),
        awningH - 0.58,
        awningW * 0.42,
        (sx * Math.PI) / 2,
      ),
      true,
    );
  }

  /** Blacksmith's anvil on oak block, quench trough, tool rack, stacked timber & wagon wheel. */
  #smithyYardProps(): void {
    const sx = this.#forgeSide;
    const yardX = sx * (this.#w * 0.5 + 1.85);
    this.#anvilBlock(yardX, 0.65);
    this.#quenchTrough(yardX - sx * 0.15, -1.32);
    this.#toolRackAndTimber(sx);
    this.#leaningWheel(sx);
  }

  /** Sculpted forged-iron blacksmith anvil seated on an iron-banded oak stump block. */
  #anvilBlock(x: number, z: number): void {
    const site = this.#site;
    const tilt = site.isRuined ? 0.18 : 0;
    const frame = within(
      frameAt(x, 0, z, 0.25),
      new Matrix4().makeRotationZ(tilt),
    );
    const j = site.joiner(frame);
    // Oak stump block + iron hoop.
    j.add(cylinderOf(0.26, 0.3, 0.68, 12).shifted(0, 0.34, 0), R.bark, -0.06);
    j.add(cylinderOf(0.28, 0.28, 0.06, 12).shifted(0, 0.56, 0), R.dark, 0.06);
    // Anvil base, narrow waist, flat face, and tapered bick horn.
    const metal = site.isRuined ? R.slate : R.dark;
    j.box([0, 0.72, 0], [0.28, 0.1, 0.54], metal, 0.06);
    j.box([0, 0.84, 0], [0.16, 0.16, 0.34], metal, 0.04);
    j.box([0, 0.96, -0.04], [0.22, 0.12, 0.58], metal, 0.1);
    const horn = cylinderOf(0.025, 0.095, 0.34, 10)
      .turnedX(Math.PI / 2)
      .shifted(0, 0.96, 0.38);
    j.add(horn, metal, 0.12);
    site.post(x, z, 0.42, 1.05);
  }

  /** Timber & iron-hooped recessed quench trough filled with cool water (dry & mossy at age 4). */
  #quenchTrough(x: number, z: number): void {
    const site = this.#site;
    const j = site.joiner(frameAt(x, 0, z, 0));
    const [tw, th, tl] = [0.68, 0.58, 1.18];
    const wallT = 0.065;
    const floorH = 0.16;
    const wallH = th - floorH;
    const wallMidY = floorH + wallH * 0.5;
    // Recessed wooden trough floor and four enclosing plank walls.
    j.box([0, floorH * 0.5, 0], [tw, floorH, tl], R.timber, -0.1);
    for (const sx of [-1, 1]) {
      j.box(
        [sx * (tw * 0.5 - wallT * 0.5), wallMidY, 0],
        [wallT, wallH, tl],
        R.timber,
        -0.07,
      );
    }
    for (const sz of [-1, 1]) {
      j.box(
        [0, wallMidY, sz * (tl * 0.5 - wallT * 0.5)],
        [tw - wallT * 2, wallH, wallT],
        R.timber,
        -0.08,
      );
    }
    // Exterior iron hoops wrapping cleanly around the outside timber walls without cutting through the basin.
    for (const y of [0.16, 0.44]) {
      for (const sx of [-1, 1]) {
        j.box(
          [sx * (tw * 0.5 + 0.012), y, 0],
          [0.024, 0.05, tl + 0.04],
          R.dark,
          0.06,
        );
      }
      for (const sz of [-1, 1]) {
        j.box(
          [0, y, sz * (tl * 0.5 + 0.012)],
          [tw + 0.04, 0.05, 0.024],
          R.dark,
          0.06,
        );
      }
    }
    const innerW = tw * 0.5 - wallT + 0.005;
    const innerL = tl * 0.5 - wallT + 0.005;
    const waterMesh = gridOf(
      (u, v) => [lerp(-innerW, innerW, u), th - 0.08, lerp(innerL, -innerL, v)],
      2,
      3,
    );
    site.paint.washes.push({
      mesh: waterMesh.under(frameAt(x, 0, z, 0)),
      row: site.isRuined ? R.moss : R.water,
      shift: site.isRuined ? -0.16 : 0.04,
      patch: 0.6,
      rough: 0.06,
      cast: false,
    });
    site.post(x, z, 0.56, 0.65);
  }

  /** Hanging forge tongs/hammers tool rack and neatly stacked seasoned timber pile. */
  #toolRackAndTimber(sx: Side): void {
    const draw = drawsFrom(this.#seed + 310);
    this.#toolRack(sx, draw);
    this.#timberPile(sx, draw);
  }

  #toolRack(sx: Side, draw: Draw): void {
    const site = this.#site;
    const j = site.joiner();
    const rx = sx * (this.#w * 0.5 + 0.14);
    const rz = this.#l * 0.28;
    j.box([rx, 1.52, rz], [0.1, 0.1, 1.15], R.timber, -0.02);
    for (let i = 0; i < 4; i++) {
      if (site.isRuined && draw() < 0.4) continue;
      const tz = rz + lerp(-0.42, 0.42, i / 3);
      j.bar(
        [rx + sx * 0.06, 1.5, tz],
        [rx + sx * 0.06, 0.98, tz],
        0.032,
        R.dark,
        0.08,
      );
      if (i % 2 === 0) {
        j.box([rx + sx * 0.06, 0.98, tz], [0.07, 0.09, 0.2], R.dark, 0.1);
      }
    }
  }

  #timberPile(sx: Side, draw: Draw): void {
    if (this.#wingStyle !== undefined) return;
    const site = this.#site;
    const px = -sx * (this.#w * 0.5 + 0.62);
    const pz = 0.2;
    const rows = 4;
    for (let r = 0; r < rows; r++) {
      const cols = 4 - (r % 2);
      for (let c = 0; c < cols; c++) {
        if (site.isRuined && r === rows - 1 && draw() < 0.5) continue;
        const lx = px + (c - (cols - 1) * 0.5) * 0.22;
        const ly = 0.12 + r * 0.19;
        const log = cylinderOf(0.095, 0.1, 1.65, 8)
          .turnedX(Math.PI / 2)
          .shifted(lx, ly, pz + wobble(draw, 0.06));
        site.paint.wood.add(
          log,
          r % 2 === 0 ? R.timber : R.bark,
          -0.05 + wobble(draw, 0.08),
        );
      }
    }
  }

  /** Iron-rimmed timber wagon wheel leaning against the front workshop wall. */
  #leaningWheel(sx: Side): void {
    const site = this.#site;
    const wx = -sx * (this.#w * 0.34);
    const wz = this.#l * 0.5 + 0.26;
    const frame = within(
      frameAt(wx, 0.58, wz, sx * 0.18),
      new Matrix4().makeRotationX(-0.22),
    );
    const j = site.joiner(frame);
    const r = 0.56;
    j.add(torusOf(r, 0.055, 8, 16), R.timber, -0.04);
    j.add(
      torusOf(r + 0.04, 0.025, 6, 16),
      site.isRuined ? R.slate : R.dark,
      0.08,
    );
    j.add(
      cylinderOf(0.11, 0.11, 0.18, 10).turnedX(Math.PI / 2),
      R.timber,
      -0.08,
    );
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      j.bar(
        [0, 0, 0],
        [Math.cos(a) * r, Math.sin(a) * r, 0],
        0.045,
        R.timber,
        -0.02,
      );
    }
  }

  /** Attached timber-framed carpentry & storage wing at weights 3..4. */
  #carpentryWing(): void {
    const site = this.#site;
    const sx = -this.#forgeSide;
    const ww = 3.3 + (site.rank - 3) * 0.5;
    const wl = 4.4 + (site.rank - 3) * 0.6;
    const wx = sx * (this.#w * 0.5 + ww * 0.42);
    house(site, frameAt(wx, 0, -this.#l * 0.15, sx * 0.04), {
      w: ww,
      l: wl,
      h: 2.65,
      rise: ww * 0.62,
      seed: this.#seed + 360,
      foot: -1.4,
      isPlastered: true,
      isTimbered: true,
      hasDoor: true,
      hasChimney: false,
      ivy: 0.24,
    });
    site.solids.push({
      at: [wx, 1.4, -this.#l * 0.15],
      half: [ww * 0.5, 1.5, wl * 0.5],
      turn: sx * 0.04,
    });
  }

  /** Yard lantern post, verge beds, and weathered ruin rubble/weeds. */
  #grounds(): void {
    const site = this.#site;
    if (!site.isRuined) {
      const post = lanternPost(
        {
          age: this.#age,
          seed: this.#seed + 391,
          height: 2.75,
          material: "iron",
          arm: "scroll",
          reach: 7.0,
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
        [this.#forgeSide * (this.#w * 0.5 + 1.2), 0, this.#l * 0.5 + 0.9],
        -this.#forgeSide * 0.45,
      );
    }
    footBeds(site, site.draws("beds"), Math.max(this.#w, this.#l) * 0.68, {
      n: 12 + site.rank * 2,
      clear: 0.72,
    });
    if (site.isDerelict) {
      rubble(
        site,
        site.draws("rubble"),
        (site.isRuined ? 12 : 4) + site.rank * 2,
        (d) => [
          this.#forgeSide * (this.#w * 0.5 + lerp(0.4, 2.2, d())),
          wobble(d, this.#l * 0.9),
        ],
        { size: 0.42 + site.rank * 0.04 },
      );
      scatterBaseWeeds(
        site,
        Math.max(this.#w, this.#l) * 0.64,
        46,
        this.#seed + 430,
      );
    }
  }
}

/** Builds a compositional Workshop and Forge with varied roofs, porches, dormers, wings & ivy. */
export function workshop(asked: WorkshopAsked, parts: Parts): Form {
  const defaults = pickBuildingDefaults("workshop", asked);
  const { site, draw, seed } = openBuilding("workshop", asked, defaults, parts);
  const frontZ = new WorkshopBuilder(
    site,
    draw,
    seed,
    asked.forgeSide,
    asked.stripe,
  ).build();
  return finishBuilding(site, frontZ);
}
