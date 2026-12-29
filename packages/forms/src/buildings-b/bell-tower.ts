// Bell Tower: slender stone-and-timber belfry rising from a `stone-plinth`,
// recessed arched timber belfry openings at the top with a hung cast-bronze bell
// visible inside, painted Roman-numeral clock face on the main face, pyramidal
// slate or terracotta spire with finial, and warm illuminated clock & doorway
// lantern at night.

import { TAU, type Vec3, add, clamp, lerp } from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import { boxOf, cylinderOf, sphereOf, turnedOf } from "../bodies.ts";
import type { Age, Form } from "../form.ts";
import { Joiner } from "../home/joiner.ts";
import { frameAt, placeIn, wayIn, within } from "../home/space.ts";
import { SIDES, type Side } from "../home/volumes.ts";
import { footBeds } from "../landmark/beds.ts";
import { corbels, ring } from "../landmark/courses.ts";
import { garland } from "../landmark/garland.ts";
import { rubble, steps } from "../landmark/ground.ts";
import { archway, door, glaze } from "../landmark/openings.ts";
import { ROOFS, roofOver, tornIn } from "../landmark/roofs.ts";
import {
  type Opening,
  type Sheet,
  flatOf,
  sheetOf,
} from "../landmark/sheet.ts";
import { type Site, at5, range, seedOf } from "../landmark/site.ts";
import { buttress } from "../landmark/things.ts";
import { raise } from "../landmark/walls.ts";
import { R } from "../paint/light.ts";
import type { Parts } from "../paint/paint.ts";
import { type StoneHue, stonePlinth } from "../parts/index.ts";
import { Matrix4 } from "../three.ts";
import {
  type BuildingAsked,
  addNightLamp,
  finishBuilding,
  jointGrass,
  mossTuft,
  mountOnSite,
  openSite,
  quoinColumn,
  wallLantern,
} from "./shared.ts";

export type BellTowerAsked = BuildingAsked;

const FACE_TURNS = [0, Math.PI / 2, Math.PI, -Math.PI / 2] as const;

class BellTower {
  readonly #site: Site;
  readonly #age: Age;
  readonly #stone: StoneHue;
  readonly #draw: Draw;
  readonly #seed: number;
  readonly #w: number;
  readonly #plinthH: number;
  readonly #shaftH: number;
  readonly #belfryH: number;
  readonly #spireH: number;
  readonly #side: Side;

  constructor(site: Site, age: Age, stone: StoneHue) {
    const { rank, isSlender } = site;
    const draw = site.draws("bell-tower");
    this.#site = site;
    this.#age = age;
    this.#stone = stone;
    this.#draw = draw;
    this.#seed = seedOf(draw);
    this.#w =
      at5([2.35, 2.7, 3.1, 3.55, 4.05], rank) *
      (isSlender ? 0.92 : 1.08) *
      range(draw, 0.96, 1.04);
    this.#plinthH = at5([0.62, 0.72, 0.82, 0.92, 1.04], rank);
    this.#shaftH =
      at5([4.2, 5.2, 6.4, 7.6, 9.0], rank) * (isSlender ? 1.08 : 0.94);
    this.#belfryH = at5([1.85, 2.15, 2.5, 2.85, 3.25], rank);
    this.#spireH =
      at5([3.0, 3.7, 4.5, 5.4, 6.4], rank) * (isSlender ? 1.1 : 0.94);
    this.#side = draw() < 0.5 ? -1 : 1;
  }

  get #belfryBaseY(): number {
    return this.#plinthH + this.#shaftH;
  }

  get #spireBaseY(): number {
    return this.#belfryBaseY + this.#belfryH;
  }

  build(): number {
    this.#plinthBase();
    const shaftSheets = this.#stoneShaft();
    this.#clockFaces();
    this.#belfryChamber(shaftSheets);
    this.#castBronzeBell();
    this.#pyramidalSpire();
    this.#surroundings();
    this.#site.solids.push({
      at: [0, (this.#spireBaseY + this.#spireH) * 0.5, 0],
      half: [
        this.#w * 0.56,
        (this.#spireBaseY + this.#spireH) * 0.5,
        this.#w * 0.56,
      ],
      turn: 0,
    });
    return this.#w * 0.85 + 2.4;
  }

  /** Stepped octagonal `stone-plinth` base grounded to `sink: 1.2`. */
  #plinthBase(): void {
    const site = this.#site;
    const plinthR = this.#w * 0.92;
    const plinth = stonePlinth(
      {
        age: this.#age,
        seed: this.#seed + 7,
        radius: plinthR,
        height: this.#plinthH,
        steps: 2,
        shape: "octagonal",
        stone: this.#stone,
        sink: 1.2,
        hasApron: true,
      },
      site.parts,
    );
    mountOnSite(site, plinth);
    // Deep masonry core directly beneath the square tower shaft down to -1.25.
    site
      .joiner()
      .box(
        [0, (this.#plinthH - 1.25) * 0.5, 0],
        [this.#w + 0.14, this.#plinthH + 1.25, this.#w + 0.14],
        site.hue.main,
        site.hue.tone - 0.08,
      );
    steps(site, frameAt(0, 0, this.#w * 0.5 + 0.05, 0), {
      wide: 1.55 + site.rank * 0.12,
      rise: this.#plinthH + 0.08,
      seed: this.#seed + 14,
      land: 0.55,
    });
  }

  /** Four dressed-stone shaft walls with corner quoins, arched door, stair lancets & ivy. */
  #stoneShaft(): Sheet[] {
    const site = this.#site;
    const w = this.#w;
    const y0 = this.#plinthH;
    const yTop = this.#belfryBaseY;
    const sheets: Sheet[] = [];
    for (const [k, turn] of FACE_TURNS.entries()) {
      const frame = within(frameAt(0, 0, 0, turn), frameAt(0, 0, w * 0.5, 0));
      const sheet = flatOf(frame, w, y0 - 0.1, yTop, this.#seed + 30 + k);
      const openings = this.#shaftOpenings(k, y0, yTop);
      const clockR = Math.min(w * 0.34, 0.92);
      const clockY = yTop - clockR - 0.48;
      const isClockFace = k === 0 || (k === 2 && site.rank >= 3);
      raise(site, sheet, this.#seed + 40 + k, {
        openings,
        thick: 0.36 + site.rank * 0.03,
        hasInside: site.isDerelict,
        skin: "stone",
        ledges: [yTop, lerp(y0, yTop, 0.5)],
        ivy: at5([0.66, 0.52, 0.34, 0.2, 0.26], site.care),
        taken: isClockFace
          ? (t, v): number =>
              Math.hypot((t - 0.5) * w, v - clockY) - (clockR + 0.12)
          : undefined,
        per: 350,
        leaf: 0.082,
        course: 0.32,
        long: 0.58,
      });
      this.#fillShaftOpenings(sheet, openings);
      // Corner quoins and mid-height stone string course.
      quoinColumn(
        site,
        within(frame, frameAt(-w * 0.5, 0, 0, 0)),
        y0,
        yTop,
        this.#seed + 50 + k,
      );
      ring(site, sheet, lerp(y0, yTop, 0.5), {
        h: 0.22,
        out: 0.11,
        deep: 0.3,
        seed: this.#seed + 60 + k,
        gone: site.decay * 0.22,
      });
      sheets.push(sheet);
    }
    if (site.rank >= 2) this.#cornerButtresses();
    return sheets;
  }

  #shaftOpenings(k: number, y0: number, yTop: number): Opening[] {
    const out: Opening[] = [];
    if (k === 0) {
      out.push({
        t: 0.5,
        v: y0 + 0.02,
        w: Math.min(1.18, this.#w * 0.38),
        h: Math.min(2.05, this.#shaftH * 0.44),
        isArched: true,
        kind: "door",
      });
      return out;
    }
    // Tall slender lancet windows climbing the side/rear stair shaft.
    const count = Math.max(1, Math.floor((yTop - y0 - 1.4) / 2.2));
    for (let i = 0; i < count; i++) {
      const v = lerp(y0 + 1.1, yTop - 1.5, (i + 0.5) / count);
      out.push({
        t: 0.5,
        v,
        w: 0.42 + this.#site.rank * 0.025,
        h: 1.05 + this.#site.rank * 0.06,
        isArched: true,
        kind: "window",
      });
    }
    return out;
  }

  #fillShaftOpenings(sheet: Sheet, openings: readonly Opening[]): void {
    const site = this.#site;
    const draw = this.#draw;
    for (const o of openings) {
      const frame = sheet.frameAt(o.t, o.v);
      if (o.kind === "door") {
        door(site, frame, o, draw, {
          deep: 0.26,
          row: R.timber,
          hasLamps: false,
        });
        wallLantern(
          site,
          within(frame, frameAt(o.w * 0.5 + 0.36, o.h * 0.76, 0.08, 0)),
          this.#age,
          7.4 + site.rank * 0.4,
        );
      } else {
        glaze(site, frame, o, draw, {
          deep: 0.18,
          isLit: !site.isRuined && draw() < 0.65,
          hasBox: false,
        });
      }
    }
  }

  #cornerButtresses(): void {
    const site = this.#site;
    const w = this.#w;
    for (const sx of SIDES) {
      for (const sz of SIDES) {
        if (sz > 0 && site.rank < 3) continue;
        const turn = Math.atan2(sx, sz);
        const pose = frameAt(sx * w * 0.52, this.#plinthH, sz * w * 0.52, turn);
        buttress(site, pose, {
          h: this.#shaftH * 0.52,
          w: 0.52 + site.rank * 0.05,
          deep: 0.68 + site.rank * 0.08,
          seed: this.#seed + sx * 13 + sz * 7,
          foot: -this.#plinthH - 0.6,
        });
      }
    }
  }

  /** Painted Roman-numeral clock face on the main face (and rear face on larger towers). */
  #clockFaces(): void {
    const faces = this.#site.rank >= 3 ? [0, Math.PI] : [0];
    const clockR = Math.min(this.#w * 0.34, 0.92);
    const clockY = this.#belfryBaseY - clockR - 0.48;
    for (const turn of faces) {
      const frame = within(
        frameAt(0, clockY, 0, turn),
        frameAt(0, 0, this.#w * 0.5 + 0.06, 0),
      );
      this.#oneClockFace(frame, clockR);
    }
  }

  #oneClockFace(frame: Matrix4, r: number): void {
    const site = this.#site;
    const carver = site.carver(frame);
    const joiner = site.joiner(frame);
    // Molded dark-iron & stone bezel ring (16 chamfered segments).
    for (let i = 0; i < 16; i++) {
      const a0 = (i / 16) * TAU;
      const a1 = ((i + 1) / 16) * TAU;
      joiner.bar(
        [Math.sin(a0) * r, Math.cos(a0) * r, 0.05],
        [Math.sin(a1) * r, Math.cos(a1) * r, 0.05],
        0.085,
        R.dark,
        0.08,
      );
      joiner.bar(
        [Math.sin(a0) * (r + 0.08), Math.cos(a0) * (r + 0.08), 0.02],
        [Math.sin(a1) * (r + 0.08), Math.cos(a1) * (r + 0.08), 0.02],
        0.075,
        site.hue.trim,
        0.02,
      );
    }
    // Dial disc: warm illuminated R.lamp at age 0..2, dim R.cream at 3, dark R.slate at age 4!
    let dialRow = R.lamp;
    let dialTone = 0.24 - this.#age * 0.07;
    if (this.#age === 3) {
      dialRow = R.cream;
      dialTone = -0.08;
    } else if (site.isRuined) {
      dialRow = R.slate;
      dialTone = -0.14;
    }
    carver.add(
      cylinderOf(r * 0.96, r * 0.96, 0.05, 24)
        .turnedX(Math.PI / 2)
        .shifted(0, 0, 0.015),
      dialRow,
      dialTone,
    );
    this.#clockNumeralsAndHands(frame, r);
    if (!site.isRuined) {
      addNightLamp(
        site,
        placeIn(frame, 0, 0, 0.65),
        6.4 + site.rank * 0.4,
        this.#age,
      );
    }
  }

  /** Painted Roman numeral hour bars around the dial rim. */
  #clockNumerals(frame: Matrix4, r: number): void {
    const carver = this.#site.carver(frame);
    const numR = r * 0.76;
    for (let h = 0; h < 12; h++) {
      const a = (h / 12) * TAU;
      const isCardinal = h % 3 === 0;
      const tickLen = r * (isCardinal ? 0.19 : 0.13);
      const tickW = r * (isCardinal ? 0.048 : 0.032);
      const p0: Vec3 = [
        Math.sin(a) * (numR - tickLen * 0.5),
        Math.cos(a) * (numR - tickLen * 0.5),
        0.055,
      ];
      const p1: Vec3 = [
        Math.sin(a) * (numR + tickLen * 0.5),
        Math.cos(a) * (numR + tickLen * 0.5),
        0.055,
      ];
      carver.bar(p0, p1, tickW, R.dark, 0.06);
      if (isCardinal) {
        const perpX = Math.cos(a) * r * 0.055;
        const perpY = -Math.sin(a) * r * 0.055;
        carver.bar(
          [p0[0] + perpX, p0[1] + perpY, 0.055],
          [p1[0] + perpX, p1[1] + perpY, 0.055],
          tickW * 0.72,
          R.dark,
          0.06,
        );
      }
    }
  }

  /** Painted Roman numeral hour bars, central brass boss, hands, and ruin crack. */
  #clockNumeralsAndHands(frame: Matrix4, r: number): void {
    const site = this.#site;
    const carver = site.carver(frame);
    this.#clockNumerals(frame, r);
    const hourA = site.isRuined ? Math.PI * 0.92 : -Math.PI * 0.34;
    const minA = site.isRuined ? Math.PI * 1.06 : Math.PI * 0.32;
    const dialAxis = wayIn(frame, 0, 0, -1);
    const hourCarver = site.isRuined
      ? carver
      : new Joiner(
          site.paint.moving({
            kind: "spin",
            pivot: placeIn(frame, 0, 0, 0.075),
            axis: dialAxis,
            speed: 0.105 / 12,
            phase: 0,
          }).wood,
          frame,
        );
    hourCarver.bar(
      [0, 0, 0.075],
      [Math.sin(hourA) * r * 0.48, Math.cos(hourA) * r * 0.48, 0.075],
      r * 0.055,
      R.dark,
      0.04,
    );
    if (!site.isRuined || this.#draw() < 0.65) {
      const minCarver = site.isRuined
        ? carver
        : new Joiner(
            site.paint.moving({
              kind: "spin",
              pivot: placeIn(frame, 0, 0, 0.088),
              axis: dialAxis,
              speed: 0.105,
              phase: 0,
            }).wood,
            frame,
          );
      minCarver.bar(
        [0, 0, 0.088],
        [Math.sin(minA) * r * 0.72, Math.cos(minA) * r * 0.72, 0.088],
        r * 0.038,
        R.dark,
        0.04,
      );
    }
    carver.add(
      sphereOf(r * 0.09, 8, 6).shifted(0, 0, 0.085),
      site.isRuined ? R.dark : R.gold,
      0.04,
    );
    if (site.isRuined) {
      carver.bar(
        [-r * 0.55, r * 0.62, 0.065],
        [r * 0.12, -r * 0.08, 0.065],
        0.035,
        R.dark,
        -0.1,
      );
      carver.bar(
        [r * 0.12, -r * 0.08, 0.065],
        [r * 0.52, -r * 0.64, 0.065],
        0.03,
        R.dark,
        -0.1,
      );
    }
  }

  /** Corbelled cornice + open arched stone-and-timber belfry chamber with louvres. */
  #belfryChamber(shaftSheets: readonly Sheet[]): void {
    const site = this.#site;
    const draw = this.#draw;
    const w = this.#w;
    const y0 = this.#belfryBaseY;
    const h = this.#belfryH;
    // Corbelled cornice ring separating shaft from belfry chamber.
    for (const [k, sheet] of shaftSheets.entries()) {
      corbels(site, sheet, y0 - 0.02, {
        h: 0.34,
        out: 0.24,
        every: 0.56,
        seed: this.#seed + 100 + k,
        gone: site.decay * 0.18,
      });
      ring(site, sheet, y0 + 0.06, {
        h: 0.22,
        out: 0.26,
        deep: 0.45,
        seed: this.#seed + 110 + k,
        gone: site.decay * 0.16,
      });
    }
    // Recessed belfry floor deck inside the open bell chamber.
    site
      .joiner()
      .box([0, y0 + 0.04, 0], [w - 0.12, 0.16, w - 0.12], R.timber, -0.08);
    // Four open arched belfry walls with recessed timber frames and lower louvre boards.
    const archW = w * 0.54;
    const archH = h * 0.72;
    const bw = w + 0.16;
    for (const [k, turn] of FACE_TURNS.entries()) {
      const frame = within(frameAt(0, 0, 0, turn), frameAt(0, 0, bw * 0.5, 0));
      const sheet = flatOf(frame, bw, y0, y0 + h, this.#seed + 120 + k);
      const opening: Opening = {
        t: 0.5,
        v: y0 + h * 0.16,
        w: archW,
        h: archH,
        isArched: true,
        kind: "bare",
      };
      raise(site, sheet, this.#seed + 130 + k, {
        openings: [opening],
        holes: site.isRuined ? 0.68 : undefined,
        thick: 0.3,
        hasInside: true,
        skin: "stone",
        ledges: [y0 + h],
        ivy: at5([0.58, 0.4, 0.22, 0.08, 0.1], site.care),
        course: 0.26,
        long: 0.5,
        base: y0,
      });
      const archFrame = sheet.frameAt(0.5, opening.v);
      archway(site, archFrame, opening, draw, {
        wide: 0.2,
        out: 0.07,
        deep: 0.34,
        gone: site.decay * 0.34,
      });
      this.#belfryTimberFrame(archFrame, archW, archH);
    }
  }

  /** Recessed dark-oak timber framing and lower louvre slats inside each belfry arch. */
  #belfryTimberFrame(frame: Matrix4, archW: number, archH: number): void {
    const site = this.#site;
    const draw = this.#draw;
    const joiner = site.joiner(within(frame, frameAt(0, 0, -0.12, 0)));
    const spring = archH - archW * 0.5;
    for (const s of SIDES) {
      joiner.box(
        [s * (archW * 0.48), spring * 0.5, 0],
        [0.1, spring, 0.14],
        R.timber,
        -0.05,
      );
      // Curved corner knee braces framing the top of the timber opening.
      joiner.bar(
        [s * (archW * 0.46), spring * 0.72, 0],
        [s * (archW * 0.18), spring + archW * 0.28, 0],
        0.08,
        R.timber,
        -0.04,
      );
    }
    // Low timber sill + two slatted sound louvres at the very bottom (leaving the bell clearly visible!).
    joiner.box([0, 0.04, 0], [archW + 0.08, 0.09, 0.22], R.timber, 0.02);
    for (let i = 0; i < 2; i++) {
      if (site.isRuined && draw() < 0.45) continue;
      const tilt = site.isRuined ? wobble(draw, 0.25) : 0;
      joiner.box(
        [0, 0.18 + i * 0.14, 0],
        [archW * 0.9, 0.04, 0.16],
        R.timber,
        -0.02,
        tilt,
      );
    }
  }

  /** Heavy oak headstock beam, wooden ringing wheel, and hung cast-bronze bell visible inside. */
  #castBronzeBell(): void {
    const site = this.#site;
    const w = this.#w;
    const beamY = this.#belfryBaseY + this.#belfryH * 0.76;
    const tilt = site.isRuined ? this.#side * 0.14 : 0;
    const bellFrame = within(
      frameAt(0, beamY, 0, 0),
      new Matrix4().makeRotationZ(tilt),
    );
    const joiner = site.joiner(bellFrame);
    const carver = site.carver(bellFrame);
    // Heavy oak yoke / headstock beam spanning the bell chamber (static).
    joiner.box([0, 0.06, 0], [w * 0.84, 0.2, 0.22], R.timber, -0.06);
    const bellMotion = site.isRuined
      ? undefined
      : site.paint.moving({
          kind: "sway",
          pivot: [0, beamY, 0],
          axis: [1, 0, 0],
          amp: 0.08,
          speed: 1.1,
          phase: range(this.#draw, 0, TAU),
        });
    const bellJoiner = bellMotion
      ? new Joiner(bellMotion.built, bellFrame)
      : joiner;
    const bellCarver = bellMotion
      ? new Joiner(bellMotion.wood, bellFrame)
      : carver;
    bellJoiner.box([0, -0.08, 0], [0.44, 0.18, 0.28], R.timber, -0.02);
    // Cast-bronze bell silhouette (classic flared profile with sound bow & crown).
    const bellH = Math.min(this.#belfryH * 0.46, w * 0.34);
    const bellR = bellH * 0.46;
    const profile: readonly (readonly [number, number])[] = [
      [bellR * 0.26, 0],
      [bellR * 0.42, -bellH * 0.14],
      [bellR * 0.5, -bellH * 0.42],
      [bellR * 0.68, -bellH * 0.72],
      [bellR * 1.02, -bellH * 0.95],
      [bellR * 0.92, -bellH],
      [bellR * 0.78, -bellH * 0.92],
    ];
    const bellRow = site.isRuined ? R.ochre : R.gold;
    const bellTone = site.isRuined ? -0.14 : -0.02;
    bellCarver.add(turnedOf(profile, 14), bellRow, bellTone);
    // Cast bronze sound rim band + iron clapper hanging underneath.
    bellCarver.add(
      cylinderOf(bellR * 1.04, bellR * 1.04, bellH * 0.07, 14).shifted(
        0,
        -bellH * 0.92,
        0,
      ),
      bellRow,
      bellTone + 0.05,
    );
    bellCarver.bar(
      [0, -bellH * 0.3, 0],
      [0, -bellH * 1.08, 0],
      0.04,
      R.dark,
      0.08,
    );
    bellCarver.add(
      sphereOf(bellR * 0.16, 8, 6).shifted(0, -bellH * 1.1, 0),
      R.dark,
      0.06,
    );
    // Warm golden belfry glow illuminating the bronze bell from within at night (age 0..2).
    if (this.#age <= 2) {
      carver.add(
        sphereOf(0.11, 8, 6).shifted(0, -0.14, 0),
        R.lamp,
        0.32 - this.#age * 0.08,
      );
      addNightLamp(site, [0, beamY - bellH * 0.4, 0], 5.8, this.#age);
    }
  }

  /** Steep concave-flared pyramidal slate or terracotta spire with finial (tilted at age 4). */
  #pyramidalSpire(): void {
    const site = this.#site;
    const baseY = this.#spireBaseY;
    const half = this.#w * 0.5 + 0.42;
    const tall = this.#spireH;
    const long = Math.hypot(half, tall) * 1.03;
    const left = (v: number): number => (1 - clamp(v / long)) ** 1.18;
    const frame = frameAt(0, baseY - 0.04, 0, 0);
    // Projecting timber eaves cornice under the spire.
    site
      .joiner(frame)
      .box([0, 0.04, 0], [half * 1.88, 0.16, half * 1.88], R.timber, -0.05);
    const hipRow = site.roof === "tile" ? R.clay : R.lead;
    for (const [i, turn] of FACE_TURNS.entries()) {
      const sheet = sheetOf(within(frame, frameAt(0, 0, 0, turn)), {
        at: (t, v) => [
          (t - 0.5) * 2 * half * left(v),
          tall * clamp(v / long),
          half * left(v),
        ],
        low: 0,
        high: long * 0.985,
        long: (v) => Math.max(0.05, 2 * half * left(v)),
        isClosed: false,
        find: ([x, y]) => {
          const k = clamp(y / tall);
          const wide = Math.max(0.02, 2 * half * (1 - k) ** 1.18);
          return [clamp(x / wide + 0.5), k * long];
        },
      });
      const field = site.isDerelict
        ? tornIn(
            site,
            sheet,
            this.#seed + 200 + i,
            1.55,
            site.isRuined ? -0.24 : -0.3,
          )
        : undefined;
      roofOver(site, sheet, this.#seed + 210 + i, {
        green: 0.22,
        kind: site.roof,
        field,
      });
      // Hip rolls along the 4 edges + dark rafters visible behind any ruined holes.
      for (let k = 0; k < 8; k++) {
        const a = add(sheet.at(0, (long * 0.985 * k) / 8), [0, 0.03, 0]);
        const b = add(
          sheet.at(0, (long * 0.985 * (k + 1.02)) / 8),
          [0, 0.03, 0],
        );
        if (!site.isRuined || k > 1) {
          site.joiner().bar(a, b, 0.11, hipRow, 0.04);
        }
      }
      if (site.isDerelict) {
        for (const tFrac of [0.32, 0.68]) {
          const rafterBase = sheet.at(tFrac, 0.1);
          site
            .joiner()
            .bar(
              [rafterBase[0] * 0.86, baseY + 0.05, rafterBase[2] * 0.86],
              [0, baseY + tall - 0.15, 0],
              0.085,
              R.timber,
              -0.08,
            );
        }
      }
    }
    this.#spireFinial(baseY + tall);
  }

  /** Sculpted forged-iron & brass finial atop the spire (bent/tilted at age 4). */
  #spireFinial(tipY: number): void {
    const site = this.#site;
    const tilt = site.isRuined ? this.#side * 0.34 : 0;
    const pose = within(
      frameAt(0, tipY - 0.08, 0, 0),
      new Matrix4().makeRotationZ(tilt),
    );
    const carver = site.carver(pose);
    carver.add(
      cylinderOf(0.035, 0.095, 0.5, 8).shifted(0, 0.22, 0),
      R.dark,
      0.08,
    );
    carver.add(
      sphereOf(0.14 + site.rank * 0.015, 10, 8).shifted(0, 0.54, 0),
      site.isRuined ? R.ochre : R.gold,
      site.isRuined ? -0.14 : 0.04,
    );
    carver.add(
      cylinderOf(0.016, 0.028, 1.05, 6).shifted(0, 1.05, 0),
      R.dark,
      0.1,
    );
    // Cardinal iron weathervane crossbars (static) + swaying gilded vane arrow.
    carver.box([0, 1.24, 0], [0.52, 0.04, 0.04], R.dark, 0.1);
    const vaneCarver = site.isRuined
      ? carver
      : new Joiner(
          site.paint.moving({
            kind: "sway",
            pivot: placeIn(pose, 0, 1.38, 0),
            axis: wayIn(pose, 0, 1, 0),
            amp: 0.22,
            speed: 0.65,
            phase: range(this.#draw, 0, TAU),
          }).wood,
          pose,
        );
    vaneCarver.box(
      [0.18, 1.38, 0],
      [0.46, 0.07, 0.025],
      site.isRuined ? R.dark : R.gold,
      0.02,
    );
  }

  /** Climbing ivy garlands, foot beds, overgrown plinth moss and fallen spire tiles. */
  #surroundings(): void {
    const site = this.#site;
    const draw = this.#draw;
    const w = this.#w;
    footBeds(site, site.draws("beds"), w * 0.98, {
      n: 8 + site.rank * 2,
      clear: 0.65,
      size: 0.9,
    });
    if (site.decay > 0.35) {
      jointGrass(site, [0, 0, w * 0.8], 20, 1.1, draw);
      for (const s of SIDES) {
        site.paint.part("b/bell-moss", s > 0 ? 1 : 2, mossTuft, {
          bag: "leaves",
          p: [s * w * 0.52, this.#belfryBaseY + 0.12, w * 0.52],
          turn: draw() * 6,
          size: lerp(0.22, 0.42, site.decay),
          full: lerp(0.5, 1, site.decay),
          row: R.moss,
          tone: -0.08,
        });
      }
    }
    if (!site.isDerelict) return;
    // Thick hanging ivy spilling from the cracked belfry ledge.
    for (const turn of [0, Math.PI / 2, -Math.PI / 2]) {
      const frame = within(
        frameAt(0, this.#belfryBaseY + 0.12, 0, turn),
        frameAt(0, 0, w * 0.54, 0),
      );
      garland(
        site,
        [placeIn(frame, -w * 0.42, 0, 0), placeIn(frame, w * 0.42, 0, 0)],
        this.#seed + Math.round(turn * 100) + 300,
        { per: 130, drop: 1.85, bare: 0.22, wide: 0.26, size: 0.085 },
      );
    }
    rubble(
      site,
      site.draws("rubble"),
      site.isRuined ? 10 : 4,
      (d) => {
        const a = d() * TAU;
        const r = w * 0.98 + range(d, 0.25, 1.1);
        return [Math.sin(a) * r, Math.cos(a) * r];
      },
      { size: 0.34 + site.rank * 0.04 },
    );
    // Fallen spire slates/tiles scattered around the plinth apron at age 4.
    const row = ROOFS[site.roof].row;
    for (let i = 0; i < (site.isRuined ? 14 : 4); i++) {
      const a = draw() * TAU;
      const dist = w * 0.95 + range(draw, 0.2, 1.3);
      site
        .carver(
          frameAt(Math.sin(a) * dist, 0.025, Math.cos(a) * dist, draw() * 6),
        )
        .add(boxOf(0.22, 0.03, 0.28), row, -0.08 + wobble(draw, 0.08));
    }
  }
}

/** Builds a slender stone-and-timber Bell Tower with bronze bell, clock face and spire. */
export function bellTower(asked: BellTowerAsked, parts: Parts): Form {
  const stone = asked.stone ?? "honey";
  const site = openSite(
    asked,
    "bell-tower",
    { stone, roof: "slate", build: "slender" },
    parts,
  );
  const frontZ = new BellTower(site, asked.age, stone).build();
  return finishBuilding(site, frontZ, asked.weight);
}
