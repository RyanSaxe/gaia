// Plot Windmill: compact plot-scale conical stone-and-timber smock/tower windmill
// with wooden cap turret, slatted canvas-and-timber sails, tailpole stair/brace,
// arched miller's door, and warm window & doorway lantern.

import { TAU, type Vec3, add, clamp, lerp, oneOf } from "@gaia/numbers";
import type { Draw } from "../beds/chance.ts";
import { cylinderOf } from "../bodies.ts";
import type { Age, Form } from "../form.ts";
import { frameAt, placeIn, within } from "../home/space.ts";
import { SIDES, type Side } from "../home/volumes.ts";
import { footBeds } from "../landmark/beds.ts";
import { corbels, ring } from "../landmark/courses.ts";
import { garland } from "../landmark/garland.ts";
import { rubble, steps } from "../landmark/ground.ts";
import { door, glaze } from "../landmark/openings.ts";
import { roundRoof } from "../landmark/roofs.ts";
import { balcony, fit, winding, withDoor } from "../landmark/round.ts";
import { sails } from "../landmark/sails.ts";
import {
  type Opening,
  type Profile,
  type Sheet,
  drumOf,
  sheetOf,
  turnOf,
  turned,
} from "../landmark/sheet.ts";
import { type Site, at5, range, seedOf } from "../landmark/site.ts";
import { raise, roundWall } from "../landmark/walls.ts";
import { R } from "../paint/light.ts";
import type { Parts } from "../paint/paint.ts";
import { Surface } from "../surface.ts";
import { Matrix4 } from "../three.ts";
import {
  type BuildingAsked,
  addNightLamp,
  finishBuilding,
  grainSack,
  openSite,
  wallLantern,
} from "./shared.ts";

export type PlotWindmillAsked = BuildingAsked;

const EIGHTH = TAU / 8;

class PlotWindmill {
  readonly #site: Site;
  readonly #age: Age;
  readonly #draw: Draw;
  readonly #seed: number;
  readonly #radius: number;
  readonly #plinthH: number;
  readonly #high: number;
  readonly #neck: number;
  readonly #side: Side;
  readonly #hasGallery: boolean;

  constructor(site: Site, age: Age) {
    const { rank, isSlender } = site;
    const draw = site.draws("plot-windmill");
    this.#site = site;
    this.#age = age;
    this.#draw = draw;
    this.#seed = seedOf(draw);
    // Compact plot-scale footprint (distinctly smaller than the giant region-heart landmark mill).
    this.#radius =
      at5([1.45, 1.72, 2.02, 2.34, 2.68], rank) *
      (isSlender ? 0.92 : 1.06) *
      range(draw, 0.96, 1.04);
    this.#high =
      at5([4.2, 5.1, 6.1, 7.2, 8.4], rank) *
      (isSlender ? 1.08 : 0.95) *
      range(draw, 0.96, 1.04);
    this.#plinthH = this.#high * range(draw, 0.34, 0.42);
    this.#neck = this.#radius * range(draw, 0.58, 0.66);
    this.#side = draw() < 0.5 ? -1 : 1;
    this.#hasGallery = rank >= 2;
  }

  build(): number {
    const baseWall = this.#stoneBase();
    const neckWall = this.#smockUpper(baseWall);
    if (this.#hasGallery) this.#millerGallery(baseWall);
    this.#capAndSails(neckWall);
    this.#tailpoleAndStair();
    this.#yardDetails(baseWall);
    this.#site.post(0, 0, this.#radius * 1.12, this.#high + this.#neck * 1.4);
    return this.#radius + 2.4;
  }

  /** Grounded battered stone base (`sink: 1.2`) with arched miller's door & creeping ruin ivy. */
  #stoneBase(): Sheet {
    const site = this.#site;
    const draw = this.#draw;
    const r = this.#radius;
    const h = this.#plinthH;
    const profile: Profile = [
      [r * 1.16, -1.25],
      [r * 1.1, 0.18],
      [r * 1.04, h * 0.55],
      [r * 0.98, h],
    ];
    const way: Opening = {
      t: 0,
      v: 0.14,
      w: 0.94 + site.rank * 0.06,
      h: Math.min(h - 0.32, 1.82 + site.rank * 0.08),
      isArched: true,
      kind: "door",
    };
    const sideWin: Opening = {
      t: this.#side * 0.26,
      v: Math.min(h * 0.5, 1.1),
      w: 0.48,
      h: 0.72,
      isArched: true,
      kind: "window",
    };
    const openings = h > 2.2 ? [way, sideWin] : [way];
    const wall = roundWall(site, frameAt(0, 0, 0, 0), profile, this.#seed, {
      openings,
      thick: 0.38,
      hasInside: site.isDerelict,
      skin: "stone",
      ledges: [h],
      ivy: at5([0.62, 0.54, 0.34, 0.18, 0.24], site.care),
      per: 360,
      leaf: 0.082,
      course: 0.3,
      long: 0.56,
    });
    const { sheet } = wall;
    door(site, sheet.frameAt(0, way.v), way, draw, {
      deep: 0.26,
      row: R.timber,
      hasLamps: false,
      radius: sheet.radius(way.v + way.h * 0.5),
    });
    // Warm miller's doorway lantern mounted beside the arched door.
    const lanternFrame = sheet.frameAt(
      (way.w * 0.5 + 0.42) / sheet.long(way.v + 1.3),
      way.v + way.h * 0.72,
      0.06,
    );
    wallLantern(site, lanternFrame, this.#age, 7.2 + site.rank * 0.4);
    if (openings.length > 1) {
      glaze(site, sheet.frameAt(sideWin.t, sideWin.v), sideWin, draw, {
        deep: 0.16,
        isLit: !site.isRuined,
        hasBox: site.isTended,
        shutter: R.blue,
      });
    }
    ring(site, sheet, 0.2, {
      h: 0.38,
      out: 0.1,
      deep: 0.34,
      seed: this.#seed + 2,
      from: 0.08,
      till: 0.92,
      gone: site.decay * 0.14,
    });
    ring(site, sheet, h - 0.04, {
      h: 0.22,
      out: 0.14,
      deep: 0.36,
      seed: this.#seed + 3,
      gone: site.decay * 0.12,
    });
    return sheet;
  }

  /** Conical/octagonal timber-boarded smock upper body with corner posts and winding windows. */
  #smockUpper(baseWall: Sheet): Sheet {
    const site = this.#site;
    const draw = this.#draw;
    const r0 = baseWall.radius(this.#plinthH) * 0.98;
    const neck = this.#neck;
    const tall = this.#high - this.#plinthH;
    const at = frameAt(0, this.#plinthH, 0, 0);
    const eight = sheetOf(at, {
      at: (t, y) => {
        const a = t * TAU;
        const k = clamp(y / tall);
        const off = (turned(a / EIGHTH) - 0.5) * EIGHTH;
        const c = Math.cos(Math.PI / 8) / Math.cos(off);
        const d = lerp(r0, neck, k ** 0.88) * lerp(c, 1, 0.18);
        return [Math.sin(a) * d, y, Math.cos(a) * d];
      },
      low: 0,
      high: tall,
      long: (y) => TAU * lerp(r0, neck, clamp(y / tall)),
      isClosed: true,
      find: ([x, y, z]) => [turnOf(Math.atan2(x, z)), y],
      radius: (y) => lerp(r0, neck, clamp(y / tall)),
    });
    const windows: Opening[] = [
      {
        t: 0.14,
        v: clamp(tall * 0.28, 0.55, tall - 1.1),
        w: 0.52 + site.rank * 0.03,
        h: 0.86 + site.rank * 0.04,
        isArched: true,
        kind: "window",
      },
      {
        t: 0.86,
        v: clamp(tall * 0.52, 0.65, tall - 1.05),
        w: 0.48 + site.rank * 0.03,
        h: 0.82 + site.rank * 0.04,
        isArched: true,
        kind: "window",
      },
      ...winding(site.draws("windows"), {
        from: 0.75,
        to: tall - 0.35,
        every: 1.9,
        w: 0.46 + site.rank * 0.03,
        h: 0.78 + site.rank * 0.04,
        start: 0.34,
        turn: 0.32,
        slits: 0.4,
      }),
    ];
    const fakeDoor: Opening = {
      t: 0,
      v: -1,
      w: 0.1,
      h: 0.1,
      isArched: false,
      kind: "bare",
    };
    const openings = withDoor(eight, fakeDoor, windows).slice(1);
    raise(site, eight, this.#seed + 40, {
      openings,
      skin: "boards",
      thick: 0.22,
      hasInside: site.isDerelict,
      ledges: [tall],
      base: -2,
      ivy: at5([0.48, 0.38, 0.22, 0.1, 0.14], site.care),
      from: 0,
      cell: 0.24,
      holes: site.isFailing ? 0.74 : undefined,
      tone: 0.02,
    });
    fit(site, eight, openings, draw, {
      lit: site.isRuined ? 0 : 0.85,
      box: 0.5,
      shutter: 0.45,
      deep: 0.12,
    });
    if (!site.isRuined) {
      addNightLamp(
        site,
        [r0 * 0.9, this.#plinthH + tall * 0.38, r0 * 0.9],
        5.8 + site.rank * 0.3,
        this.#age,
      );
    }
    // Eight corner oak framing posts up the octagonal smock ribs.
    for (let i = 0; i < 8; i++) {
      for (let k = 0; k < 6; k++) {
        const a = eight.at(i / 8, (tall * k) / 6);
        const b = eight.at(i / 8, (tall * (k + 1.02)) / 6);
        site.joiner().bar(a, b, 0.14, R.timber, -0.02);
      }
    }
    return eight;
  }

  /** Compact timber miller's stage gallery wrapping the stone-to-smock transition. */
  #millerGallery(baseWall: Sheet): void {
    const inner = baseWall.radius(this.#plinthH);
    balcony(
      this.#site,
      frameAt(0, this.#plinthH + 0.05, 0, 0),
      inner,
      inner + 0.88,
      this.#draw,
    );
    ring(this.#site, baseWall, this.#plinthH - 0.16, {
      h: 0.18,
      out: 0.12,
      seed: this.#seed + 19,
      row: R.timber,
    });
  }

  /** Wooden cap turret (tilted slightly in ruin) + mounted slatted canvas-and-timber sails. */
  #capAndSails(neckWall: Sheet): void {
    const site = this.#site;
    const draw = this.#draw;
    const neck = this.#neck;
    const capH = neck * range(draw, 1.18, 1.48);
    const tiltZ = site.isRuined ? this.#side * 0.09 : 0;
    const capFrame = within(
      frameAt(0, this.#high + 0.06, 0, 0),
      new Matrix4().makeRotationZ(tiltZ),
    );
    // Wooden curb ring and bracket corbels under the revolving cap.
    corbels(site, neckWall, this.#high - this.#plinthH, {
      h: 0.28,
      out: 0.22,
      every: 0.62,
      seed: this.#seed + 60,
      gone: site.decay * 0.18,
    });
    const neckDrum = drumOf(
      frameAt(0, 0, 0, 0),
      [
        [neck, this.#high - 0.4],
        [neck, this.#high + 0.12],
      ],
      { seed: this.#seed + 61 },
    );
    ring(site, neckDrum, this.#high + 0.04, {
      h: 0.2,
      deep: 0.44,
      out: 0.26,
      row: R.timber,
      seed: this.#seed + 62,
    });
    // Domed / onion wooden shingle cap turret.
    roundRoof(site, capFrame, {
      radius: neck * 1.06,
      tall: capH,
      seed: this.#seed + 65,
      shape: oneOf(["onion", "dome", "onion"] as const, draw),
      over: 0.26,
      green: 0.18,
      kind: site.roof,
    });
    // Windshaft brow housing + heavy oak axle projecting forward.
    const axleY = capH * 0.36;
    const axleZ = neck * 1.08 + 0.66;
    const joiner = site.joiner(within(capFrame, frameAt(0, axleY, 0, 0)));
    joiner.box(
      [0, -0.04, neck * 0.92],
      [neck * 0.56, neck * 0.56, neck * 0.62],
      R.timber,
      -0.02,
    );
    joiner.box(
      [0, neck * 0.28, neck * 0.96],
      [neck * 0.78, 0.11, neck * 0.72],
      R.timber,
      0.05,
    );
    const axleR = 0.13 + site.rank * 0.015;
    joiner.add(
      cylinderOf(axleR, axleR, axleZ - neck * 0.42, 10)
        .turnedX(Math.PI / 2)
        .shifted(0, 0, (axleZ + neck * 0.42) * 0.5),
      R.timber,
      -0.08,
    );
    // Compact plot-scale sail wheel (keeps clear of ground, tattered & broken at age 4!).
    const maxClear = this.#high + axleY - 0.72;
    const desired =
      at5([2.45, 3.05, 3.65, 4.35, 5.05], site.rank) * range(draw, 0.95, 1.04);
    const sailLen = Math.min(desired, maxClear);
    const spin = range(draw, 0.32, 1.25);
    const arms = [0, 1, 2, 3];
    const sailFrame = within(capFrame, frameAt(0, axleY, axleZ, 0));
    const sailDraw = site.draws("sails");
    const speed = site.isRuined
      ? 0
      : range(
          sailDraw,
          at5([0, 0.18, 0.22, 0.36, 0.44], site.care),
          at5([0, 0.23, 0.28, 0.45, 0.54], site.care),
        );
    const phase = range(sailDraw, 0, TAU);
    sails(
      site,
      sailFrame,
      { long: sailLen, start: spin, arms, of: 4, speed, phase },
      sailDraw,
    );
    // In ruin add tattered weathered canvas remnants clinging to the intact inner spars (< 0.45 * sailLen).
    if (site.isRuined) this.#tatteredCloth(sailFrame, sailLen, spin);
  }

  /** Torn canvas tatters kept strictly within the minimum unbroken spar length (<= 0.42 * sailLen). */
  #tatteredCloth(sailFrame: Matrix4, sailLen: number, spin: number): void {
    const wide = sailLen * 0.19;
    const from = sailLen * 0.19;
    for (const armIdx of [0, 2]) {
      const armFrame = within(
        sailFrame,
        new Matrix4().makeRotationZ(spin + (armIdx * TAU) / 4),
      );
      const joiner = this.#site.joiner(armFrame);
      const rag1 = Surface.of(
        [
          [0.02, from, 0.1],
          [wide * 0.9, from + 0.04, 0.14],
          [wide * 0.62, sailLen * 0.33, 0.18],
          [0.05, sailLen * 0.36, 0.12],
        ],
        [0, 1, 2, 0, 2, 3],
        undefined,
        [0, 0.72, 0.82, 0],
      );
      const rag2 = Surface.of(
        [
          [0.04, sailLen * 0.35, 0.1],
          [wide * 0.56, sailLen * 0.37, 0.16],
          [wide * 0.22, sailLen * 0.42, 0.19],
        ],
        [0, 1, 2],
        undefined,
        [0, 0.75, 0.85],
      );
      joiner.add(rag1, R.bone, -0.06);
      joiner.add(rag2, R.bone, -0.1);
    }
  }

  /** Tailpole stair and diagonal A-frame wind-turning braces descending from the cap rear. */
  #tailpoleAndStair(): void {
    const site = this.#site;
    const draw = this.#draw;
    const neck = this.#neck;
    const topY = this.#high + 0.35;
    const footZ = -this.#radius - 1.65 - this.#high * 0.1;
    const foot: Vec3 = [0, 0.55, footZ];
    const tailFrame = frameAt(0, 0, 0, -0.26);
    const carver = site.carver(tailFrame);
    // Main sloping tailpole + wooden ladder rungs climbing toward the cap.
    const head: Vec3 = [0, topY + 0.25, -neck * 1.05];
    carver.bar(head, foot, 0.16, R.timber, -0.02);
    const rungs = Math.max(5, Math.round(this.#high * 1.1));
    for (let i = 1; i < rungs; i++) {
      if (site.isRuined && draw() < 0.42) continue;
      const k = i / rungs;
      const p: Vec3 = [
        0,
        lerp(foot[1] + 0.2, head[1] - 0.3, k),
        lerp(foot[2], head[2], k),
      ];
      carver.bar(
        add(p, [-0.26, 0, 0]),
        add(p, [0.26, 0, 0]),
        0.055,
        R.timber,
        0.05,
      );
    }
    // Two diagonal A-frame wind-braces flanking the tailpole.
    for (const s of SIDES) {
      if (site.isRuined && s < 0 && draw() < 0.7) continue;
      carver.bar(
        [s * neck * 0.96, topY + 0.05, -neck * 0.42],
        add(foot, [s * 0.16, 0, 0]),
        0.13,
        R.timber,
        -0.04 + draw() * 0.05,
      );
    }
    // Cross-handle & ground anchor post (grounded into earth).
    carver.bar(
      [-0.68, foot[1], footZ],
      [0.68, foot[1], footZ],
      0.1,
      R.timber,
      0.05,
    );
    carver.bar(foot, [0, -0.5, footZ], 0.13, R.timber, -0.04);
    const anchor = placeIn(tailFrame, 0, 0, footZ);
    site.post(anchor[0], anchor[2], 0.35, 1.4);
  }

  /** Steps, leaning carved millstone, flour sacks, foot beds, and ruin ivy/rubble. */
  #yardDetails(baseWall: Sheet): void {
    const site = this.#site;
    const r = this.#radius;
    steps(site, baseWall.frameAt(0, 0, -0.06), {
      wide: 1.55 + site.rank * 0.1,
      rise: 0.28,
      seed: this.#seed + 90,
      land: 0.45,
    });
    // Carved stone millstone leaning naturally against the lower tower plinth.
    const msA = -this.#side * 0.62;
    const msDist = r * 1.12;
    const msPose = within(
      frameAt(Math.sin(msA) * msDist, 0.44, Math.cos(msA) * msDist, msA),
      new Matrix4().makeRotationX(Math.PI / 2 - 0.26),
    );
    site
      .carver(msPose)
      .add(
        cylinderOf(0.46, 0.48, 0.17, 16),
        site.hue.trim,
        site.hue.tone - 0.05,
      );
    site.carver(msPose).add(cylinderOf(0.11, 0.11, 0.19, 10), R.dark, -0.04);
    // Flour sacks beside the miller's door.
    const sackA = this.#side * 0.56;
    for (let i = 0; i < 2; i++) {
      const a = sackA + this.#side * i * 0.22;
      const d = r * 1.16 + i * 0.1;
      grainSack(
        site,
        frameAt(Math.sin(a) * d, 0, Math.cos(a) * d, a),
        0.92,
        this.#seed + 110 + i,
      );
    }
    footBeds(site, site.draws("beds"), r * 1.14, {
      n: 8 + site.rank * 2,
      clear: 0.62,
      size: 0.9,
    });
    if (site.isDerelict) {
      const collar: Vec3[] = Array.from({ length: 12 }, (_, i) => {
        const a = (i / 11) * TAU;
        return [
          Math.sin(a) * (r * 1.02),
          this.#plinthH + 0.08,
          Math.cos(a) * (r * 1.02),
        ];
      });
      garland(site, collar, this.#seed + 140, {
        per: 100,
        drop: 1.1,
        bare: 0.25,
        wide: 0.2,
      });
      rubble(
        site,
        site.draws("rubble"),
        site.isRuined ? 10 : 4,
        (d) => {
          const a = d() * TAU;
          const dist = r * 1.2 + range(d, 0.2, 1.1);
          return [Math.sin(a) * dist, Math.cos(a) * dist];
        },
        { size: 0.36 + site.rank * 0.04 },
      );
    }
  }
}

/** Builds a compact plot-scale conical stone-and-timber Windmill with slatted sails and tailpole. */
export function plotWindmill(asked: PlotWindmillAsked, parts: Parts): Form {
  const site = openSite(
    asked,
    "plot-windmill",
    { stone: "chalk", roof: "tile", build: "slender" },
    parts,
  );
  const frontZ = new PlotWindmill(site, asked.age).build();
  return finishBuilding(site, frontZ, asked.weight);
}
