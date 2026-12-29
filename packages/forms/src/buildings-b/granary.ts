// Granary: stout stone-and-timber storehouse raised on staddle-stone / stone plinth
// base (`sink: 1.2`), heavy timber bracing, steeply pitched clay-tile roof, projecting
// gable hoist beam with pulley rope and sack bales, shuttered upper loading doors,
// stacked grain sacks under the eaves, and warm doorway lantern at night.

import { TAU, type Vec3, clamp, drawsFrom, lerp, noise } from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import { boxOf, cylinderOf, turnedOf } from "../bodies.ts";
import type { Age, Form } from "../form.ts";
import {
  type DormerStyle,
  addGableFinials,
  addRoofDormer,
  addStoneChimneyStack,
  pickBuildingDefaults,
  pickShutterRow,
} from "../buildings-a/kit.ts";
import { frameAt, within } from "../home/space.ts";
import { SIDES, type Side, flared } from "../home/volumes.ts";
import { footBeds } from "../landmark/beds.ts";
import { ring } from "../landmark/courses.ts";
import { garland } from "../landmark/garland.ts";
import { rubble, steps } from "../landmark/ground.ts";
import { door, glaze } from "../landmark/openings.ts";
import { ROOFS, roofOver, tornIn } from "../landmark/roofs.ts";
import {
  type Opening,
  type Sheet,
  flatOf,
  sheetOf,
} from "../landmark/sheet.ts";
import { type Site, at5, range, seedOf } from "../landmark/site.ts";
import { raise } from "../landmark/walls.ts";
import { R } from "../paint/light.ts";
import type { Parts } from "../paint/paint.ts";
import { Matrix4 } from "../three.ts";
import {
  type BuildingAsked,
  addDarkSlateBacking,
  finishBuilding,
  grainSack,
  jointGrass,
  mossTuft,
  oakBarrel,
  openSite,
  wallLantern,
} from "./shared.ts";

export type GranaryAsked = BuildingAsked;

class Granary {
  readonly #site: Site;
  readonly #age: Age;
  readonly #draw: Draw;
  readonly #seed: number;
  readonly #w: number;
  readonly #l: number;
  readonly #plinthH: number;
  readonly #wallH: number;
  readonly #rise: number;
  readonly #over: number;
  readonly #sag: number;
  readonly #side: Side;
  readonly #upperSkin: "plaster" | "boards";
  readonly #dormerStyle: DormerStyle;
  readonly #hasDormer: boolean;
  readonly #hasChimney: boolean;
  readonly #hasShed: boolean;
  readonly #shutterRow: number;

  constructor(site: Site, age: Age) {
    const { rank, isSlender } = site;
    const draw = site.draws("granary");
    this.#site = site;
    this.#age = age;
    this.#draw = draw;
    this.#seed = seedOf(draw);
    this.#w =
      at5([3.6, 4.3, 5.1, 6.0, 7.0], rank) *
      (isSlender ? 0.9 : 1.09) *
      range(draw, 0.94, 1.06);
    this.#l =
      at5([4.6, 5.5, 6.6, 7.9, 9.2], rank) *
      (isSlender ? 0.94 : 1.06) *
      range(draw, 0.94, 1.06);
    this.#plinthH = at5([0.82, 0.92, 1.02, 1.12, 1.24], rank);
    this.#wallH =
      at5([2.45, 2.85, 3.3, 3.8, 4.3], rank) * (isSlender ? 1.08 : 0.94);
    this.#rise = this.#w * range(draw, 0.72, 1.02);
    this.#over = 0.58 + rank * 0.05;
    this.#sag = 0.05 + site.decay * 0.44;
    this.#side = draw() < 0.5 ? -1 : 1;
    this.#upperSkin = draw() < 0.56 ? "plaster" : "boards";
    this.#dormerStyle = draw() < 0.5 ? "arched" : "gabled";
    this.#hasDormer = draw() < 0.65;
    this.#hasChimney = draw() < 0.58;
    this.#hasShed = rank >= 3 || (rank >= 1 && draw() < 0.62);
    this.#shutterRow = pickShutterRow(site.roof, draw);
  }

  get #eaveBaseY(): number {
    return this.#plinthH + this.#wallH;
  }

  get #ridgeY(): number {
    return this.#eaveBaseY + this.#rise;
  }

  get #reach(): number {
    return this.#w * 0.5 + this.#over;
  }

  get #eaveY(): number {
    return (
      this.#eaveBaseY - ((this.#rise * this.#over) / (this.#w * 0.5)) * 0.65
    );
  }

  #roofY(x: number): number {
    const k = clamp(Math.abs(x) / this.#reach);
    return lerp(this.#ridgeY, this.#eaveY, flared(k, 1.18));
  }

  build(): number {
    this.#foundationAndStaddles();
    this.#upperStorehouse();
    this.#loadingBayAndHoist();
    this.#clayRoof();
    if (this.#hasDormer) {
      addRoofDormer(this.#site, {
        side: this.#side > 0 ? -1 : 1,
        z: 0.15,
        faceX: this.#w * 0.44,
        roofY: (x) => this.#roofY(x),
        width: 1.04,
        height: 1.02,
        style: this.#dormerStyle,
        seed: this.#seed + 510,
        shutter: this.#shutterRow,
      });
    }
    if (this.#hasChimney) {
      addStoneChimneyStack(
        this.#site,
        frameAt(-this.#side * (this.#w * 0.3), 0, -this.#l * 0.48 - 0.14, 0),
        {
          width: 0.74,
          topY: this.#ridgeY + 0.85,
          pots: 2,
          seed: this.#seed + 560,
          hasBreast: true,
        },
      );
    }
    if (this.#hasShed) this.#sideCartShed();
    this.#sacksAndProps();
    this.#entryAndBeds();
    this.#solids();
    return this.#l * 0.5 + 2.6;
  }

  /** Grounded stone plinth base (`sink: 1.2`) wrapped with mushroom-shaped staddle stones. */
  #foundationAndStaddles(): void {
    const site = this.#site;
    const draw = this.#draw;
    const w = this.#w;
    const l = this.#l;
    const h = this.#plinthH;
    const innerW = w - 0.54;
    const innerL = l - 0.54;
    // Deep recessed stone cellar core sunk to -1.25 m so the granary sits solidly on slopes.
    const faces: readonly (readonly [Matrix4, number])[] = [
      [frameAt(0, 0, innerL * 0.5, 0), innerW],
      [frameAt(0, 0, -innerL * 0.5, Math.PI), innerW],
      [frameAt(innerW * 0.5, 0, 0, Math.PI / 2), innerL],
      [frameAt(-innerW * 0.5, 0, 0, -Math.PI / 2), innerL],
    ];
    for (const [k, [frame, wide]] of faces.entries()) {
      const sheet = flatOf(frame, wide, -1.25, h, this.#seed + 10 + k);
      raise(site, sheet, this.#seed + 20 + k, {
        thick: 0.38,
        hasInside: false,
        skin: "stone",
        ivy: 0.22 + 0.42 * site.wild,
        course: 0.28,
        long: 0.56,
        drawn: 0.72,
        cell: 0.3,
        foot: 1.2,
      });
      ring(site, sheet, 0.14, {
        h: 0.26,
        out: 0.08,
        deep: 0.3,
        seed: this.#seed + k,
      });
    }
    // Stone hearth floor slab under the plinth core extending down to -1.25.
    site
      .joiner()
      .box(
        [0, -0.625, 0],
        [w + 0.18, 1.25, l + 0.18],
        site.hue.main,
        site.hue.tone - 0.12,
      );
    this.#staddleStones(w, l, h, draw);
    // Heavy overhanging oak floor sill beams resting atop the staddle caps.
    const beamH = 0.2;
    const beamY = h + beamH * 0.5;
    for (const s of SIDES) {
      site
        .joiner()
        .box(
          [s * (w * 0.5 + 0.02), beamY, 0],
          [0.24, beamH, l + 0.34],
          R.timber,
          -0.06,
        );
      site
        .joiner()
        .box(
          [0, beamY, s * (l * 0.5 + 0.02)],
          [w + 0.34, beamH, 0.24],
          R.timber,
          -0.05,
        );
    }
    // Projecting oak joist tails along both long eaves sides.
    const joists = Math.max(5, Math.round(l / 0.85));
    for (let i = 0; i <= joists; i++) {
      const z = lerp(-l * 0.46, l * 0.46, i / joists);
      site
        .joiner()
        .box(
          [0, beamY - 0.04, z],
          [w + 0.48, 0.13, 0.12],
          R.timber,
          -0.08 + wobble(draw, 0.05),
        );
    }
  }

  /** Perimeter coordinates for the mushroom-capped staddle stones. */
  #staddleSpots(w: number, l: number): (readonly [number, number])[] {
    const nx = Math.max(3, Math.round(w / 1.55));
    const nz = Math.max(3, Math.round(l / 1.65));
    const spots: (readonly [number, number])[] = [];
    for (let ix = 0; ix <= nx; ix++) {
      const x = lerp(-w * 0.48, w * 0.48, ix / nx);
      for (const sz of SIDES) {
        if (sz > 0 && Math.abs(x) < 0.85) continue;
        spots.push([x, sz * l * 0.48]);
      }
    }
    for (let iz = 1; iz < nz; iz++) {
      const z = lerp(-l * 0.48, l * 0.48, iz / nz);
      for (const sx of SIDES) spots.push([sx * w * 0.48, z]);
    }
    return spots;
  }

  /** Sculpted mushroom-capped staddle stones supporting the perimeter sill beam. */
  #staddleStones(w: number, l: number, h: number, draw: Draw): void {
    const site = this.#site;
    const outline: readonly (readonly [number, number])[] = [
      [0.24, -1.25],
      [0.24, 0.06],
      [0.19, 0.14],
      [0.15, h - 0.24],
      [0.33, h - 0.18],
      [0.34, h - 0.07],
      [0.24, h + 0.01],
    ];
    for (const [i, [x, z]] of this.#staddleSpots(w, l).entries()) {
      const pose = within(
        frameAt(x, 0, z, draw() * 0.6),
        new Matrix4().makeRotationX(site.decay * wobble(draw, 0.12)),
        new Matrix4().makeRotationZ(site.decay * wobble(draw, 0.12)),
      );
      site
        .carver(pose)
        .add(
          turnedOf(outline, 8),
          site.hue.trim,
          site.hue.tone - 0.04 + wobble(draw, 0.08),
        );
      if (site.decay > 0.25 && draw() < 0.45 + site.decay * 0.4) {
        site.paint.part("b/granary-moss", i % 6, mossTuft, {
          bag: "leaves",
          p: [x, h - 0.05, z],
          turn: draw() * 6,
          size: lerp(0.18, 0.34, site.decay),
          full: lerp(0.4, 1, site.decay),
          row: i % 2 === 0 ? R.moss : R.lichen,
          tone: -0.08,
        });
      }
    }
  }

  /** Upper storehouse walls with heavy oak framing, diagonal bracing, door and windows. */
  #upperStorehouse(): void {
    const site = this.#site;
    const w = this.#w;
    const l = this.#l;
    const y0 = this.#plinthH + 0.16;
    const eaveY = this.#eaveBaseY;
    const topY = this.#ridgeY;
    const faces: readonly (readonly [Matrix4, number, boolean, number])[] = [
      [frameAt(0, 0, l * 0.5, 0), w, true, 0],
      [frameAt(0, 0, -l * 0.5, Math.PI), w, true, 1],
      [frameAt(w * 0.5, 0, 0, Math.PI / 2), l, false, 2],
      [frameAt(-w * 0.5, 0, 0, -Math.PI / 2), l, false, 3],
    ];
    for (const [frame, wide, isGable, k] of faces) {
      const sheet = flatOf(
        frame,
        wide,
        y0,
        isGable ? topY : eaveY,
        this.#seed + 50 + k,
      );
      const openings = this.#wallOpenings(k, wide, y0);
      raise(site, sheet, this.#seed + 60 + k, {
        openings,
        top: isGable
          ? (t): number => this.#roofY((t - 0.5) * wide) - 0.1
          : undefined,
        isClean: true,
        thick: 0.28,
        hasInside: site.isDerelict,
        skin: this.#upperSkin,
        ivy: 0.22 + 0.52 * site.wild,
        course: 0.26,
        long: 0.5,
        drawn: 0.65,
        cell: 0.32,
        base: y0,
        foot: 0.6,
      });
      this.#fillOpenings(sheet, openings, k);
      if (this.#upperSkin === "plaster") {
        this.#timberBracing(frame, wide, y0, eaveY, isGable);
      }
    }
  }

  #wallOpenings(k: number, wide: number, y0: number): Opening[] {
    const out: Opening[] = [];
    if (k === 0) {
      out.push({
        t: 0.5,
        v: y0,
        w: Math.min(1.25, wide * 0.28),
        h: Math.min(2.02, this.#wallH * 0.72),
        isArched: true,
        kind: "door",
      });
      return out;
    }
    const bays = Math.max(2, Math.floor(wide / 2.2));
    for (let i = 0; i < bays; i++) {
      const t = (i + 0.5) / bays;
      out.push({
        t,
        v: y0 + this.#wallH * 0.42,
        w: 0.64,
        h: 0.92,
        isArched: false,
        kind: "window",
      });
    }
    return out;
  }

  #fillOpenings(sheet: Sheet, openings: readonly Opening[], k: number): void {
    const site = this.#site;
    const draw = this.#draw;
    for (const o of openings) {
      const frame = sheet.frameAt(o.t, o.v);
      if (o.kind === "door") {
        door(site, frame, o, draw, {
          deep: 0.22,
          row: R.timber,
          hasLamps: false,
        });
        // Warm doorway lantern mounted right beside the storehouse entrance.
        const lanternAt = within(
          frame,
          frameAt(o.w * 0.5 + 0.38, o.h * 0.78, 0.08, 0),
        );
        wallLantern(site, lanternAt, this.#age, 7.6 + site.rank * 0.4);
      } else {
        glaze(site, frame, o, draw, {
          deep: 0.14,
          isLit: !site.isRuined && (k === 2 || k === 3) && draw() < 0.78,
          hasBox: false,
          shutter: R.timber,
          hasStone: false,
        });
        this.#timberCasing(frame, o.w, o.h);
      }
    }
  }

  #timberCasing(frame: Matrix4, w: number, h: number): void {
    const joiner = this.#site.joiner(frame);
    for (const s of SIDES) {
      joiner.box(
        [s * (w * 0.5 + 0.06), h * 0.5, 0.04],
        [0.11, h + 0.12, 0.1],
        R.timber,
        -0.02,
      );
    }
    joiner.box([0, h + 0.06, 0.05], [w + 0.3, 0.11, 0.13], R.timber, 0.02);
    joiner.box([0, -0.05, 0.06], [w + 0.32, 0.09, 0.16], R.timber, 0.04);
  }

  #postTop(
    x: number,
    eaveY: number,
    isGable: boolean,
    isCorner: boolean,
  ): number {
    if (isGable && Math.abs(x) > 0.72) return this.#roofY(x) - 0.12;
    if (isGable && !isCorner) return eaveY - 0.06;
    return eaveY;
  }

  /** Heavy oak post-and-beam structure with proud corner posts, mid-rails and X/knee braces. */
  #timberBracing(
    frame: Matrix4,
    wide: number,
    y0: number,
    eaveY: number,
    isGable: boolean,
  ): void {
    const joiner = this.#site.joiner(frame);
    const bays = Math.max(2, Math.round(wide / 1.9));
    const midY = lerp(y0, eaveY, 0.54);
    for (let i = 0; i <= bays; i++) {
      const x = (i / bays - 0.5) * (wide - 0.14);
      const isCorner = i === 0 || i === bays;
      const top = this.#postTop(x, eaveY, isGable, isCorner);
      joiner.box(
        [x, (y0 + top) * 0.5, 0.045],
        [isCorner ? 0.2 : 0.14, Math.max(0.2, top - y0), 0.14],
        R.timber,
        isCorner ? -0.05 : -0.01,
      );
    }
    for (const y of [y0 + 0.06, midY, eaveY - 0.08]) {
      joiner.box([0, y, 0.055], [wide + 0.1, 0.17, 0.14], R.timber, 0.01);
    }
    const bayW = (wide - 0.14) / bays;
    for (const s of SIDES) {
      const outer = s * (wide * 0.5 - 0.1);
      const inner = outer - s * Math.min(0.82, bayW * 0.62);
      joiner.bar(
        [outer, eaveY - 0.92, 0.045],
        [inner, eaveY - 0.12, 0.045],
        0.11,
        R.timber,
        -0.03,
        0.09,
      );
      joiner.bar(
        [outer, y0 + 0.14, 0.045],
        [inner, midY - 0.08, 0.045],
        0.1,
        R.timber,
        -0.04,
        0.08,
      );
    }
    if (isGable) this.#gableCollar(frame, wide, eaveY);
  }

  #gableCollar(frame: Matrix4, wide: number, eaveY: number): void {
    const joiner = this.#site.joiner(frame);
    const collarY = lerp(eaveY, this.#ridgeY, 0.54);
    joiner.box([0, collarY, 0.055], [wide * 0.52, 0.14, 0.13], R.timber, 0.02);
    for (const s of SIDES) {
      joiner.bar(
        [s * wide * 0.28, eaveY, 0.045],
        [s * wide * 0.12, collarY, 0.045],
        0.1,
        R.timber,
        -0.02,
        0.08,
      );
    }
  }

  /** Shuttered upper loading doors, projecting gable hoist beam, hood, pulley rope & hanging bale. */
  #loadingBayAndHoist(): void {
    const site = this.#site;
    const zFront = this.#l * 0.5;
    const doorW = Math.min(1.24, this.#w * 0.26);
    const doorH = Math.min(1.52, this.#rise * 0.45);
    const sillY = this.#eaveBaseY + 0.04;
    const bayFrame = frameAt(0, sillY, zFront + 0.06, 0);
    this.#loadingDoors(bayFrame, doorW, doorH);
    // Projecting cathead hoist beam + sheltering clay-tile gablet hood.
    const beamY = this.#ridgeY - 0.32;
    const reach = 1.56 + site.rank * 0.14;
    const isBroken = site.isRuined;
    const tipZ = zFront + (isBroken ? reach * 0.66 : reach);
    const tipY = isBroken ? beamY - 0.56 : beamY;
    site
      .joiner()
      .bar(
        [0, beamY, zFront - 0.5],
        [0, tipY, tipZ],
        0.19,
        R.timber,
        -0.04,
        0.2,
      );
    site
      .joiner()
      .bar(
        [0, beamY - 0.96, zFront + 0.04],
        [0, lerp(beamY, tipY, 0.52), zFront + reach * 0.48],
        0.12,
        R.timber,
        -0.06,
      );
    this.#hoistHood(zFront, beamY + 0.24, reach * 0.78);
    this.#pulleyAndBale(tipY, tipZ, isBroken);
    if (!site.isRuined) {
      // Mount clear of the center hoist brace and hanging bale, above the right loading shutter.
      wallLantern(
        site,
        frameAt(doorW * 0.54, sillY + doorH + 0.24, zFront + 0.08, 0),
        this.#age,
        6.2,
      );
    }
  }

  /** Recessed oak loading doors with warm loft slit and hinged painted shutters. */
  #loadingDoors(bayFrame: Matrix4, doorW: number, doorH: number): void {
    const site = this.#site;
    const joiner = site.joiner(bayFrame);
    addDarkSlateBacking(site, bayFrame, doorW, doorH, -0.04);
    joiner.box([0, -0.06, 0.14], [doorW + 0.48, 0.13, 0.34], R.timber, 0.03);
    this.#timberCasing(bayFrame, doorW, doorH);
    for (const s of SIDES) {
      if (site.isRuined && s < 0) continue;
      const tilt = site.isRuined ? 0.18 : 0;
      joiner.box(
        [s * doorW * 0.24, doorH * 0.48, 0.015],
        [doorW * 0.45, doorH * 0.92, 0.055],
        R.timber,
        -0.02 + s * 0.02,
        tilt,
      );
      joiner.box(
        [s * doorW * 0.24, doorH * 0.32, 0.045],
        [doorW * 0.38, 0.045, 0.02],
        R.dark,
        0.08,
        tilt,
      );
    }
    if (this.#age <= 2) {
      site
        .carver(bayFrame)
        .add(
          boxOf(doorW * 0.56, 0.24, 0.04).shifted(0, doorH * 0.78, 0.045),
          R.lamp,
          0.26 - this.#age * 0.08,
        );
    }
    this.#loadingShutters(bayFrame, doorW, doorH);
  }

  /** Hinged painted open shutters flanking the upper loading doorway. */
  #loadingShutters(bayFrame: Matrix4, doorW: number, doorH: number): void {
    const site = this.#site;
    const draw = this.#draw;
    const joiner = site.joiner(bayFrame);
    const shutterRow = site.isRuined ? R.timber : R.clay;
    const shutterTone = site.isRuined ? -0.06 : 0.02;
    for (const s of SIDES) {
      if (site.isRuined && s > 0 && draw() < 0.65) continue;
      const hang = site.isRuined ? s * 0.24 : 0;
      const leafX = s * (doorW * 0.76 + 0.14);
      joiner.box(
        [leafX, doorH * 0.5, 0.08],
        [doorW * 0.48, doorH * 0.96, 0.06],
        shutterRow,
        shutterTone,
        hang,
      );
      for (const frac of [0.22, 0.78]) {
        joiner.box(
          [leafX, doorH * frac, 0.115],
          [doorW * 0.42, 0.055, 0.024],
          R.dark,
          0.08,
          hang,
        );
      }
    }
  }

  /** Little flared clay-tile canopy hood sheltering the hoist beam. */
  #hoistHood(zFront: number, apexY: number, proj: number): void {
    const site = this.#site;
    const halfW = 0.74;
    const drop = 0.52;
    const z0 = zFront - 0.12;
    const z1 = zFront + proj;
    for (const s of SIDES) {
      const long = Math.hypot(halfW, drop);
      const sheet = sheetOf(frameAt(0, 0, 0, 0), {
        at: (t, v) => {
          const c = 1 - v / long;
          return [
            s * halfW * c,
            lerp(apexY, apexY - drop, c),
            s > 0 ? lerp(z1, z0, t) : lerp(z0, z1, t),
          ];
        },
        low: 0,
        high: long,
        long: () => z1 - z0,
        isClosed: false,
        find: ([x, , z]) => [
          clamp((s > 0 ? z1 - z : z - z0) / (z1 - z0)),
          (1 - Math.abs(x) / halfW) * long,
        ],
      });
      roofOver(site, sheet, this.#seed + 130 + s, {
        green: 0.2,
        kind: site.roof,
      });
    }
  }

  /** Iron pulley wheel, hemp hoist rope, and suspended grain sack bale (broken at age 4). */
  #pulleyAndBale(tipY: number, tipZ: number, isBroken: boolean): void {
    const site = this.#site;
    const wheelY = tipY - 0.24;
    const pulleyZ = tipZ - 0.14;
    const carver = site.carver(frameAt(0, wheelY, pulleyZ, 0));
    carver.add(
      cylinderOf(0.16, 0.16, 0.06, 12).turnedZ(Math.PI / 2),
      R.dark,
      0.08,
    );
    carver.box([0, 0.11, 0], [0.1, 0.26, 0.05], R.dark, 0.06);
    const ropeLen = isBroken ? 0.65 : Math.max(1.2, this.#wallH * 0.56);
    const ropeEndY = wheelY - ropeLen;
    if (isBroken) {
      site
        .carver()
        .bar(
          [0, wheelY - 0.05, pulleyZ],
          [0.18, ropeEndY, pulleyZ],
          0.042,
          R.straw,
          -0.06,
        );
      return;
    }
    const balePart = site.paint.moving({
      kind: "sway",
      pivot: [0, wheelY, pulleyZ],
      axis: [0, 0, 1],
      amp: 0.055,
      speed: 0.95,
      phase: ((this.#seed * 0.6180339887) % 1) * TAU,
    });
    balePart.wood.bar(
      [0, wheelY - 0.05, pulleyZ],
      [0, ropeEndY, pulleyZ],
      [0.042, 0.042],
      R.straw,
      -0.06,
    );
    // Suspended plump burlap grain bale swinging below the pulley!
    const baleFrame = frameAt(0, ropeEndY - 0.58, pulleyZ, 0.3);
    const sackDraw = drawsFrom((this.#seed + 99) * 41 + 19);
    const s = 1.28 * lerp(0.92, 1.08, sackDraw());
    const row = sackDraw() < 0.65 ? R.straw : R.ochre;
    const h = 0.62 * s;
    const r = 0.25 * s;
    const sack = turnedOf(
      [
        [r * 0.78, 0],
        [r * 1.06, h * 0.28],
        [r * 1.0, h * 0.64],
        [r * 0.56, h * 0.82],
        [r * 0.34, h * 0.89],
        [r * 0.58, h * 1.04],
        [r * 0.14, h * 1.06],
      ],
      10,
    )
      .scaled(1, 1, 0.78)
      .turnedZ(wobble(sackDraw, 0.16))
      .turnedX(wobble(sackDraw, 0.14));
    balePart.wood.add(sack, row, -0.04 + wobble(sackDraw, 0.08), baleFrame);
    balePart.wood.add(
      cylinderOf(r * 0.38, r * 0.38, 0.04 * s, 8).shifted(0, h * 0.88, 0),
      R.dark,
      0.04,
      baleFrame,
    );
    balePart.wood.add(
      cylinderOf(0.28, 0.28, 0.05, 10).shifted(0, 0.42, 0),
      R.straw,
      -0.08,
      baleFrame,
    );
  }

  /** Steeply pitched clay-tile roof with sagging ridge, exposed rafters and slipped tiles in ruin. */
  #clayRoof(): void {
    const site = this.#site;
    const l = this.#l;
    const reach = this.#reach;
    const halfL = l * 0.5 + 0.42;
    const long = Math.hypot(reach, this.#ridgeY - this.#eaveY) * 1.03;
    for (const s of SIDES) {
      const sheet = sheetOf(frameAt(0, 0, 0, 0), {
        at: (t, v) => {
          const c = 1 - v / long;
          const sag = this.#sag * Math.sin(Math.PI * clamp(t)) * (1 - 0.35 * c);
          const wave = noise(t * l * 0.75 + this.#seed, v * 0.6 + s) - 0.5;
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
      const field = site.isDerelict
        ? tornIn(
            site,
            sheet,
            this.#seed + 200 + s,
            1.75,
            site.isRuined ? -0.24 : -0.3,
          )
        : undefined;
      roofOver(site, sheet, this.#seed + 210 + s, {
        green: 0.34 + 0.2 * site.wild,
        kind: site.roof,
        field,
      });
      if (!site.isRuined) {
        garland(
          site,
          [
            [s * reach, this.#roofY(reach) - 0.04, -halfL * 0.88],
            [s * reach, this.#roofY(reach) - 0.04, halfL * 0.88],
          ],
          this.#seed + 225 + s,
          { per: 78, drop: 0.3, bare: 0.32, size: 0.07 },
        );
      }
      this.#roofTimbers(s, reach, halfL);
    }
    this.#ridgeTiles(halfL);
    if (this.#rise > this.#w * 0.82) {
      addGableFinials(site, this.#ridgeY, halfL);
    }
    if (site.isDerelict) this.#slippedTiles();
  }

  #roofTimbers(s: Side, reach: number, halfL: number): void {
    const site = this.#site;
    const joiner = site.joiner();
    // Carved bargeboards on both gable ends.
    for (const ez of SIDES) {
      const at = (i: number): Vec3 => [
        s * reach * (i / 6),
        this.#roofY((reach * i) / 6) - 0.08,
        ez * (halfL + 0.02),
      ];
      for (let i = 1; i <= 6; i++) {
        joiner.bar(at(i - 1), at(i), 0.16, R.timber, 0.03, 0.07);
      }
    }
    // Exposed rafters visible under the eaves and through any ruined roof holes.
    const n = Math.max(6, Math.round((halfL * 2) / 0.75));
    for (let i = 0; i <= n; i++) {
      const z = lerp(-halfL + 0.25, halfL - 0.25, i / n);
      const t = (z + halfL) / (halfL * 2);
      const sag = this.#sag * Math.sin(Math.PI * clamp(t));
      joiner.bar(
        [s * reach * 0.96, this.#roofY(reach * 0.96) - 0.16, z],
        [0, this.#ridgeY - sag - 0.16, z],
        0.09,
        R.timber,
        -0.07,
        0.12,
      );
    }
  }

  #ridgeTiles(halfL: number): void {
    const site = this.#site;
    const draw = this.#draw;
    const row = ROOFS[site.roof].row;
    const n = Math.max(8, Math.round((halfL * 2) / 0.42));
    for (let i = 0; i <= n; i++) {
      if (site.isRuined && draw() < 0.26) continue;
      const frac = i / n;
      const y = this.#ridgeY + 0.05 - this.#sag * Math.sin(Math.PI * frac);
      site
        .joiner()
        .box(
          [0, y, lerp(-halfL, halfL, frac)],
          [0.28, 0.14, (halfL * 2) / n - 0.02],
          row,
          -0.02 + wobble(draw, 0.1),
        );
    }
  }

  /** Slipped clay tiles fallen near the eaves and apron at age 3..4. */
  #slippedTiles(): void {
    const site = this.#site;
    const draw = this.#draw;
    const row = ROOFS[site.roof].row;
    const count = site.isRuined ? 18 : 6;
    for (let i = 0; i < count; i++) {
      const s = i % 2 === 0 ? 1 : -1;
      const x = s * (this.#w * 0.5 + range(draw, 0.35, 1.35));
      const z = wobble(draw, this.#l * 0.85);
      const pose = within(
        frameAt(x, 0.03, z, draw() * 6),
        new Matrix4().makeRotationX(wobble(draw, 0.25)),
      );
      site
        .carver(pose)
        .add(boxOf(0.24, 0.035, 0.3), row, -0.06 + wobble(draw, 0.1));
    }
  }

  /** Side lean-to cart shed / covered loading bay. */
  #sideCartShed(): void {
    const site = this.#site;
    const s = this.#side;
    const shedW = 1.6 + Math.max(0, site.rank - 2) * 0.3;
    const shedL = this.#l * 0.56;
    const xIn = s * (this.#w * 0.5);
    const xOut = s * (this.#w * 0.5 + shedW);
    const hIn = this.#eaveBaseY - 0.25;
    const hOut = this.#plinthH + 1.45;
    const joiner = site.joiner();
    for (let i = 0; i < 3; i++) {
      const z = lerp(-shedL * 0.45, shedL * 0.45, i / 2);
      joiner.bar([xOut, -1.2, z], [xOut, hOut, z], 0.15, R.timber, -0.05);
      joiner.bar(
        [xOut, hOut - 0.55, z],
        [xOut - s * 0.45, hOut - 0.04, z],
        0.09,
        R.timber,
        -0.02,
      );
      site.post(xOut, z, 0.2, hOut);
    }
    joiner.bar(
      [xOut, hOut, -shedL * 0.52],
      [xOut, hOut, shedL * 0.52],
      0.14,
      R.timber,
      -0.03,
    );
    const long = Math.hypot(shedW + 0.35, hIn - hOut);
    const sheet = sheetOf(frameAt(0, 0, 0, 0), {
      at: (t, v) => {
        const k = v / long;
        return [
          lerp(xOut + s * 0.35, xIn, k),
          lerp(hOut - 0.1, hIn, k),
          s > 0
            ? lerp(shedL * 0.55, -shedL * 0.55, t)
            : lerp(-shedL * 0.55, shedL * 0.55, t),
        ];
      },
      low: 0,
      high: long,
      long: () => shedL * 1.1,
      isClosed: false,
      find: ([x, , z]) => [
        clamp(0.5 - (s * z) / (shedL * 1.1)),
        clamp((Math.abs(xOut + s * 0.35 - x) / (shedW + 0.35)) * long, 0, long),
      ],
    });
    roofOver(site, sheet, this.#seed + 260, { green: 0.3, kind: site.roof });
  }

  /** Stacked grain sacks and oak barrels sheltering under the front & side eaves. */
  #sacksAndProps(): void {
    const site = this.#site;
    const draw = this.#draw;
    const zFront = this.#l * 0.5 + 0.48;
    const halfW = this.#w * 0.5;
    // Cluster of grain sacks stacked beside the front steps.
    const clusters: readonly (readonly [number, number, number])[] = [
      [-halfW * 0.62, 0, zFront],
      [-halfW * 0.62 + 0.38, 0, zFront + 0.12],
      [-halfW * 0.62 + 0.16, 0.42, zFront - 0.04],
      [halfW * 0.66, 0, zFront - 0.08],
      [halfW * 0.66 - 0.34, 0, zFront + 0.16],
    ];
    for (const [i, [x, y, z]] of clusters.entries()) {
      if (site.isRuined && i === 2) continue;
      grainSack(site, frameAt(x, y, z, draw() * 6), 1.0, this.#seed + 300 + i);
    }
    // Coopered harvest barrels tucked under the sheltering eaves on the side.
    const sideX = -this.#side * (halfW + 0.42);
    for (let i = 0; i < 2 + Math.min(2, site.rank); i++) {
      const z = lerp(-this.#l * 0.3, this.#l * 0.25, i / 3);
      const tilt = site.isRuined && i === 0 ? 1.45 : 0;
      const pose = within(
        frameAt(sideX, tilt > 0 ? 0.25 : 0, z, draw() * 6),
        new Matrix4().makeRotationZ(tilt),
      );
      oakBarrel(site, pose, 0.95, this.#seed + 320 + i);
    }
  }

  /** Broad stone entry steps, flower/herb foot beds, ivy garlands and weathered rubble. */
  #entryAndBeds(): void {
    const site = this.#site;
    const draw = this.#draw;
    const zFront = this.#l * 0.5;
    steps(site, frameAt(0, 0, zFront - 0.12, 0), {
      wide: 1.7 + site.rank * 0.14,
      rise: this.#plinthH + 0.16,
      seed: this.#seed + 400,
      land: 0.65,
    });
    if (site.decay > 0.35) {
      jointGrass(site, [0, 0, zFront + 0.9], 22, 1.3, draw);
    }
    footBeds(
      site,
      site.draws("beds"),
      Math.hypot(this.#w, this.#l) * 0.5 + 0.24,
      {
        n: 12 + site.rank * 2,
        clear: 0.68,
        size: 0.96,
      },
    );
    if (site.isDerelict) {
      const line: Vec3[] = [
        [-this.#w * 0.45, this.#eaveBaseY, zFront + 0.08],
        [this.#w * 0.45, this.#eaveBaseY, zFront + 0.08],
      ];
      garland(site, line, this.#seed + 420, {
        per: 110,
        drop: 1.25,
        bare: 0.28,
        wide: 0.22,
      });
      rubble(
        site,
        site.draws("rubble"),
        site.isRuined ? 10 : 4,
        (d) => {
          const a = d() * 6.28;
          const r = Math.hypot(this.#w, this.#l) * 0.5 + range(d, 0.4, 1.3);
          return [Math.sin(a) * r, Math.cos(a) * r];
        },
        { size: 0.36 + site.rank * 0.04 },
      );
    }
  }

  #solids(): void {
    this.#site.solids.push({
      at: [0, this.#ridgeY * 0.5, 0],
      half: [this.#w * 0.52, this.#ridgeY * 0.5, this.#l * 0.52],
      turn: 0,
    });
  }
}

/** Builds a compositional raised Granary with varied cladding, roof dormers, chimney & cart shed. */
export function granary(asked: GranaryAsked, parts: Parts): Form {
  const defaults = pickBuildingDefaults("granary", asked);
  const site = openSite(asked, "granary", defaults, parts);
  const frontZ = new Granary(site, asked.age).build();
  return finishBuilding(site, frontZ, asked.weight);
}
