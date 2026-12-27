// Archive Pavilion: tall scholarly stone-and-plaster reading room with wide stepped
// stone entry porch (`stone-plinth`), tall sunlit `glass-arch` bay windows showing
// warm library glow at night, deep bracketed eaves, hipped slate roof with ridge
// lantern/cupola, and a welcoming `lantern-post` beside the steps.

import { TAU, type Vec3, clamp, lerp, oneOf } from "@gaia/numbers";
import { type Draw, wobble } from "../beds/chance.ts";
import { boxOf } from "../bodies.ts";
import type { Age, Form } from "../form.ts";
import {
  addStoneChimneyStack,
  pickBuildingDefaults,
} from "../buildings-a/kit.ts";
import { frameAt, within } from "../home/space.ts";
import { SIDES, flared } from "../home/volumes.ts";
import { footBeds } from "../landmark/beds.ts";
import { ring } from "../landmark/courses.ts";
import { garland } from "../landmark/garland.ts";
import { rubble, steps } from "../landmark/ground.ts";
import { door } from "../landmark/openings.ts";
import { ROOFS, type RoundShape, roofOver, tornIn } from "../landmark/roofs.ts";
import { type Opening, flatOf, sheetOf } from "../landmark/sheet.ts";
import { type Site, at5, range, seedOf } from "../landmark/site.ts";
import { column } from "../landmark/things.ts";
import { cupola, raise } from "../landmark/walls.ts";
import { R } from "../paint/light.ts";
import type { Parts } from "../paint/paint.ts";
import {
  type StoneHue,
  glassArch,
  lanternPost,
  stonePlinth,
} from "../parts/index.ts";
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
} from "./shared.ts";

export type ArchivePavilionAsked = BuildingAsked;

class ArchivePavilion {
  readonly #site: Site;
  readonly #age: Age;
  readonly #stone: StoneHue;
  readonly #draw: Draw;
  readonly #seed: number;
  readonly #w: number;
  readonly #l: number;
  readonly #plinthH: number;
  readonly #wallH: number;
  readonly #roofH: number;
  readonly #over: number;
  readonly #cupolaShape: RoundShape;
  readonly #hasChimneys: boolean;

  constructor(site: Site, age: Age, stone: StoneHue) {
    const { rank, isSlender } = site;
    const draw = site.draws("archive-pavilion");
    this.#site = site;
    this.#age = age;
    this.#stone = stone;
    this.#draw = draw;
    this.#seed = seedOf(draw);
    this.#w =
      at5([5.0, 5.9, 7.0, 8.2, 9.5], rank) *
      (isSlender ? 0.92 : 1.07) *
      range(draw, 0.94, 1.06);
    this.#l =
      at5([4.2, 4.9, 5.8, 6.8, 7.8], rank) *
      (isSlender ? 0.92 : 1.07) *
      range(draw, 0.94, 1.06);
    this.#plinthH = at5([0.66, 0.74, 0.84, 0.94, 1.06], rank);
    this.#wallH =
      at5([3.65, 4.25, 4.95, 5.7, 6.5], rank) * (isSlender ? 1.08 : 0.94);
    this.#roofH =
      at5([1.9, 2.3, 2.75, 3.25, 3.8], rank) * range(draw, 0.88, 1.18);
    this.#over = 0.78 + rank * 0.05;
    this.#cupolaShape = oneOf(["dome", "witch", "onion"] as const, draw);
    this.#hasChimneys = draw() < 0.65;
  }

  get #eaveY(): number {
    return this.#plinthH + this.#wallH;
  }

  get #ridgeY(): number {
    return this.#eaveY + this.#roofH;
  }

  get #porchR(): number {
    return Math.min(1.65, this.#w * 0.25);
  }

  get #porticoHalfW(): number {
    return this.#porchR * 0.72 + 0.32;
  }

  build(): number {
    this.#podiumAndEntryPorch();
    this.#readingHallWalls();
    this.#bayWindows();
    this.#deepBracketedEaves();
    this.#hippedSlateRoof();
    this.#ridgeLanternCupola();
    this.#welcomingLanternAndGrounds();
    this.#site.solids.push({
      at: [0, this.#ridgeY * 0.5, 0],
      half: [this.#w * 0.52, this.#ridgeY * 0.5, this.#l * 0.52],
      turn: 0,
    });
    return this.#l * 0.5 + 3.6;
  }

  /** Grounded stone podium (`sink: 1.2`) + wide stepped `stone-plinth` entry porch & portico. */
  #podiumAndEntryPorch(): void {
    const site = this.#site;
    const w = this.#w;
    const l = this.#l;
    const h = this.#plinthH;
    // Grounded stone podium base under the entire reading hall down to -1.25.
    const faces: readonly (readonly [Matrix4, number])[] = [
      [frameAt(0, 0, l * 0.5 + 0.14, 0), w + 0.28],
      [frameAt(0, 0, -l * 0.5 - 0.14, Math.PI), w + 0.28],
      [frameAt(w * 0.5 + 0.14, 0, 0, Math.PI / 2), l + 0.28],
      [frameAt(-w * 0.5 - 0.14, 0, 0, -Math.PI / 2), l + 0.28],
    ];
    for (const [k, [frame, wide]] of faces.entries()) {
      const sheet = flatOf(frame, wide, -1.25, h, this.#seed + 10 + k);
      raise(site, sheet, this.#seed + 20 + k, {
        thick: 0.38,
        hasInside: false,
        skin: "stone",
        ivy: 0.16 + 0.42 * site.wild,
        course: 0.28,
        long: 0.62,
        drawn: 0.72,
        cell: 0.3,
        foot: 1.2,
      });
      ring(site, sheet, h - 0.04, {
        h: 0.16,
        out: 0.12,
        deep: 0.34,
        seed: this.#seed + 25 + k,
      });
    }
    site
      .joiner()
      .box(
        [0, (h - 1.25) * 0.5, 0],
        [w + 0.16, h + 1.25, l + 0.16],
        site.hue.main,
        site.hue.tone - 0.1,
      );
    // Wide stepped octagonal `stone-plinth` forming the grand projecting entry landing!
    const porchR = this.#porchR;
    const porchZ = l * 0.5 + porchR * 0.58;
    const plinth = stonePlinth(
      {
        age: this.#age,
        seed: this.#seed + 31,
        radius: porchR,
        height: h,
        steps: 2,
        shape: "octagonal",
        stone: this.#stone,
        sink: 1.2,
        hasApron: true,
      },
      site.parts,
    );
    mountOnSite(site, plinth, [0, 0, porchZ], 0);
    // Broad worn stone entry steps climbing onto the front porch landing.
    steps(site, frameAt(0, 0, porchZ + porchR * 0.45, 0), {
      wide: porchR * 1.35,
      rise: h,
      seed: this.#seed + 34,
      land: 0.55,
    });
    this.#entryPortico(porchZ, porchR);
  }

  /** Sculpted stone columns & bracketed gabled portico framing the reading-hall doors. */
  #entryPortico(porchZ: number, porchR: number): void {
    const site = this.#site;
    const h = this.#plinthH;
    const colH = Math.min(this.#wallH * 0.68, 2.95);
    const span = porchR * 0.72;
    const colZ = porchZ + porchR * 0.36;
    for (const s of SIDES) {
      column(site, frameAt(s * span, h, colZ, 0), {
        h: colH,
        radius: 0.15 + site.rank * 0.015,
        seed: this.#seed + (s > 0 ? 41 : 42),
        left: 1,
      });
      site.post(s * span, colZ, 0.24, h + colH);
    }
    // Portico lintel beam + small gabled slate canopy protecting the threshold.
    const topY = h + colH + 0.42;
    const zBack = this.#l * 0.5 - 0.1;
    const zFront = colZ + 0.46;
    site
      .joiner()
      .box(
        [0, topY, colZ],
        [span * 2 + 0.62, 0.24, 0.36],
        site.hue.trim,
        site.hue.step - 0.02,
      );
    const halfW = this.#porticoHalfW;
    const peak = topY + halfW * 0.48;
    const long = Math.hypot(halfW, peak - topY);
    for (const s of SIDES) {
      const sheet = sheetOf(frameAt(0, 0, 0, 0), {
        at: (t, v) => {
          const c = 1 - v / long;
          return [
            s * halfW * c,
            lerp(peak, topY - 0.06, c),
            s > 0 ? lerp(zFront, zBack, t) : lerp(zBack, zFront, t),
          ];
        },
        low: 0,
        high: long,
        long: () => zFront - zBack,
        isClosed: false,
        find: ([x, , z]) => [
          clamp((s > 0 ? zFront - z : z - zBack) / (zFront - zBack)),
          (1 - Math.abs(x) / halfW) * long,
        ],
      });
      const field = site.isDerelict
        ? tornIn(
            site,
            sheet,
            this.#seed + 48 + s,
            1.4,
            site.isRuined ? -0.22 : -0.3,
          )
        : undefined;
      roofOver(site, sheet, this.#seed + 45 + s, {
        green: 0.24,
        kind: site.roof,
        field,
      });
    }
  }

  /** Tall scholarly stone-and-plaster reading room walls with corner quoins & paneled doors. */
  #readingHallWalls(): void {
    const site = this.#site;
    const draw = this.#draw;
    const w = this.#w;
    const l = this.#l;
    const y0 = this.#plinthH;
    const yTop = this.#eaveY;
    const faces: readonly (readonly [Matrix4, number, number])[] = [
      [frameAt(0, 0, l * 0.5, 0), w, 0],
      [frameAt(0, 0, -l * 0.5, Math.PI), w, 1],
      [frameAt(w * 0.5, 0, 0, Math.PI / 2), l, 2],
      [frameAt(-w * 0.5, 0, 0, -Math.PI / 2), l, 3],
    ];
    for (const [frame, wide, k] of faces) {
      const sheet = flatOf(frame, wide, y0, yTop, this.#seed + 60 + k);
      const entryDoor: Opening | undefined =
        k === 0
          ? {
              t: 0.5,
              v: y0 + 0.04,
              w: Math.min(1.52, w * 0.26),
              h: Math.min(2.45, this.#wallH * 0.64),
              isArched: true,
              kind: "door",
            }
          : undefined;
      raise(site, sheet, this.#seed + 70 + k, {
        openings: entryDoor === undefined ? [] : [entryDoor],
        thick: 0.34,
        hasInside: site.isDerelict,
        skin: "plaster",
        ledges: [yTop, y0 + 0.85],
        ivy: at5([0.58, 0.46, 0.34, 0.24, 0.26], site.care),
        course: 0.3,
        long: 0.58,
        base: y0,
      });
      if (entryDoor !== undefined) {
        door(site, sheet.frameAt(0.5, entryDoor.v), entryDoor, draw, {
          deep: 0.28,
          row: R.blue,
          hasLamps: false,
        });
      }
      quoinColumn(
        site,
        within(frame, frameAt(-wide * 0.5, 0, 0, 0)),
        y0,
        yTop,
        this.#seed + 80 + k,
      );
      ring(site, sheet, y0 + 0.78, {
        h: 0.14,
        out: 0.07,
        deep: 0.22,
        seed: this.#seed + 85 + k,
      });
    }
  }

  /** Tall sunlit `glass-arch` bay windows projecting from the reading room elevations. */
  #bayWindows(): void {
    const w = this.#w;
    const l = this.#l;
    const y0 = this.#plinthH + 0.28;
    const bayH = clamp(this.#wallH - 0.76, 2.45, 4.35);
    const bayDepth = 0.68;
    const sideBayW = clamp(l * 0.52, 1.9, 3.2);
    // Tall projecting arched glazing bays along left, right, and rear reading elevations.
    const placements: readonly (readonly [Vec3, number, number, number])[] = [
      [[w * 0.5 + bayDepth * 0.34, y0, 0], Math.PI / 2, sideBayW, 3],
      [[-w * 0.5 - bayDepth * 0.34, y0, 0], -Math.PI / 2, sideBayW, 3],
      [
        [0, y0, -l * 0.5 - bayDepth * 0.34],
        Math.PI,
        clamp(w * 0.46, 2.0, 3.6),
        3,
      ],
    ];
    for (const [i, [at, yaw, bw, bays]] of placements.entries()) {
      this.#mountGlassBay(
        at,
        yaw,
        bw,
        bayH,
        bayDepth,
        bays,
        this.#seed + 100 + i * 7,
      );
    }
    // Tall flanking reading bays on the main facade with >= 0.36m clearance from the portico roof.
    const innerBound = this.#porticoHalfW + 0.36;
    const outerBound = w * 0.5 - 0.34;
    const avail = outerBound - innerBound;
    if (avail >= 0.92) {
      const frontBayW = Math.min(avail, 1.72);
      const bxAbs = innerBound + avail * 0.5;
      for (const s of SIDES) {
        this.#mountGlassBay(
          [s * bxAbs, y0, l * 0.5 + bayDepth * 0.24],
          0,
          frontBayW,
          bayH * 0.92,
          bayDepth * 0.72,
          2,
          this.#seed + 130 + (s > 0 ? 1 : 2),
        );
      }
    }
  }

  /** Mounts one shared `glass-arch` sub-part with a grounded stone corbel base and slate hood. */
  #mountGlassBay(
    at: Vec3,
    yaw: number,
    width: number,
    height: number,
    depth: number,
    bays: number,
    seed: number,
  ): void {
    const site = this.#site;
    const bay = glassArch(
      {
        age: this.#age,
        seed,
        width,
        height,
        depth,
        bays,
        frame: "iron",
        lit: this.#age <= 2,
      },
      site.parts,
    );
    // At age 4 ensure every intact glass triangle stays dark slate so the reading hall is darkened.
    if (site.isRuined) {
      for (const paint of bay.paints) {
        for (let i = 0; i < paint.wood.rows.length; i++) {
          if (paint.wood.rows[i] === R.glass) paint.wood.rows[i] = R.slate;
        }
      }
    }
    mountOnSite(site, bay, at, yaw);
    // Dressed stone bay pedestal extending down to ground + pitched slate bay roof hood.
    const pose = frameAt(at[0], 0, at[2], yaw);
    site
      .joiner(pose)
      .box(
        [0, (at[1] - 0.8) * 0.5, 0],
        [width + 0.38, at[1] + 0.8, depth + 0.24],
        site.hue.main,
        site.hue.tone - 0.08,
      );
    const hoodY = at[1] + height + 0.04;
    const hoodRow = ROOFS[site.roof].row;
    const hood = within(pose, frameAt(0, hoodY, 0.02, 0));
    site
      .joiner(hood)
      .box(
        [0, 0.02, -0.02],
        [width + 0.36, 0.08, depth + 0.28],
        R.timber,
        -0.06,
      );
    site
      .joiner(hood)
      .box([0, 0.1, -0.06], [width + 0.28, 0.09, depth + 0.2], hoodRow, -0.04);
    site
      .joiner(hood)
      .box([0, 0.18, -0.14], [width + 0.1, 0.08, depth * 0.65], hoodRow, 0);
  }

  /** Deep overhanging eaves soffit ring supported by sculpted dark-oak brackets all around. */
  #deepBracketedEaves(): void {
    const site = this.#site;
    const w = this.#w;
    const l = this.#l;
    const y = this.#eaveY;
    const over = this.#over;
    const soffit = over + 0.14;
    // Hollow perimeter fascia & soffit ring (never a solid attic tabletop when roof slates fail!).
    for (const s of SIDES) {
      site
        .joiner()
        .box(
          [0, y - 0.06, s * (l * 0.5 + over * 0.45)],
          [w + over * 2, 0.14, soffit],
          R.timber,
          -0.08,
        );
      site
        .joiner()
        .box(
          [s * (w * 0.5 + over * 0.45), y - 0.06, 0],
          [soffit, 0.14, l + over * 2],
          R.timber,
          -0.08,
        );
    }
    // Exposed interior attic tie-beams visible through missing slates in ruin.
    for (let i = 0; i < 4; i++) {
      const x = lerp(-w * 0.38, w * 0.38, i / 3);
      site
        .joiner()
        .bar(
          [x, y - 0.08, -l * 0.48],
          [x, y - 0.08, l * 0.48],
          0.13,
          R.timber,
          -0.09,
        );
    }
    // Rhythmic curved/angled timber eaves brackets along all 4 elevations.
    const edges: readonly (readonly [Matrix4, number])[] = [
      [frameAt(0, y, l * 0.5, 0), w],
      [frameAt(0, y, -l * 0.5, Math.PI), w],
      [frameAt(w * 0.5, y, 0, Math.PI / 2), l],
      [frameAt(-w * 0.5, y, 0, -Math.PI / 2), l],
    ];
    for (const [frame, span] of edges) {
      const n = Math.max(4, Math.round(span / 0.92));
      const joiner = site.joiner(frame);
      for (let i = 0; i <= n; i++) {
        const x = lerp(-span * 0.46, span * 0.46, i / n);
        joiner.bar(
          [x, -0.62, 0.02],
          [x, -0.08, over * 0.82],
          0.095,
          R.timber,
          -0.05,
          0.12,
        );
        joiner.box(
          [x, -0.1, over * 0.42],
          [0.1, 0.1, over * 0.88],
          R.timber,
          -0.03,
        );
      }
    }
  }

  /** Graceful flared hipped slate roof with lead hip rolls and missing slates at age 4. */
  #hippedSlateRoof(): void {
    const site = this.#site;
    const rx = this.#w * 0.5 + this.#over;
    const rz = this.#l * 0.5 + this.#over;
    const ridgeHalf = Math.max(0.25, rx - rz * 0.72);
    const y0 = this.#eaveY - 0.08;
    const y1 = this.#ridgeY;
    const hipRow = site.roof === "tile" ? R.clay : R.lead;
    // Front & rear trapezoidal slopes.
    for (const sz of SIDES) {
      this.#hipSlopeZ(sz, rx, rz, ridgeHalf, y0, y1, hipRow);
    }
    // Left & right triangular hip ends.
    for (const sx of SIDES) {
      this.#hipSlopeX(sx, rx, rz, ridgeHalf, y0, y1);
    }
    // Crisp ridge cap along the central crest.
    site
      .joiner()
      .box([0, y1 + 0.05, 0], [ridgeHalf * 2 + 0.24, 0.14, 0.24], hipRow, 0.02);
  }

  #hipSlopeZ(
    sz: number,
    rx: number,
    rz: number,
    ridgeHalf: number,
    y0: number,
    y1: number,
    hipRow: number,
  ): void {
    const site = this.#site;
    const long = Math.hypot(rz, y1 - y0) * 1.03;
    const sheet = sheetOf(frameAt(0, 0, 0, 0), {
      at: (t, v) => {
        const k = clamp(v / long);
        const halfX = lerp(rx, ridgeHalf, k);
        const x = sz > 0 ? lerp(-halfX, halfX, t) : lerp(halfX, -halfX, t);
        return [x, lerp(y0, y1, 1 - flared(1 - k, 1.12)), sz * lerp(rz, 0, k)];
      },
      low: 0,
      high: long,
      long: (v) => 2 * lerp(rx, ridgeHalf, clamp(v / long)),
      isClosed: false,
      find: ([x, y]) => {
        const k = clamp((y - y0) / (y1 - y0));
        const halfX = Math.max(0.05, lerp(rx, ridgeHalf, k));
        return [clamp(0.5 + (sz * x) / (2 * halfX)), k * long];
      },
    });
    const field = site.isDerelict
      ? tornIn(
          site,
          sheet,
          this.#seed + 200 + sz,
          1.85,
          site.isRuined ? -0.26 : -0.32,
        )
      : undefined;
    roofOver(site, sheet, this.#seed + 210 + sz, {
      green: 0.24,
      kind: site.roof,
      field,
    });
    // Lead hip rolls meeting both ends of the ridge.
    for (const sx of SIDES) {
      site
        .joiner()
        .bar(
          [sx * rx, y0 + 0.04, sz * rz],
          [sx * ridgeHalf, y1 + 0.04, 0],
          0.11,
          hipRow,
          0.04,
        );
      if (site.isDerelict) {
        site
          .joiner()
          .bar(
            [sx * rx * 0.55, y0 - 0.1, sz * rz * 0.92],
            [sx * ridgeHalf * 0.5, y1 - 0.16, 0],
            0.09,
            R.timber,
            -0.08,
          );
      }
    }
  }

  #hipSlopeX(
    sx: number,
    rx: number,
    rz: number,
    ridgeHalf: number,
    y0: number,
    y1: number,
  ): void {
    const site = this.#site;
    const run = Math.max(0.4, rx - ridgeHalf);
    const long = Math.hypot(run, y1 - y0) * 1.03;
    const sheet = sheetOf(frameAt(0, 0, 0, 0), {
      at: (t, v) => {
        const k = clamp(v / long);
        const halfZ = lerp(rz, 0.02, k);
        const z = sx > 0 ? lerp(halfZ, -halfZ, t) : lerp(-halfZ, halfZ, t);
        return [
          sx * lerp(rx, ridgeHalf, k),
          lerp(y0, y1, 1 - flared(1 - k, 1.12)),
          z,
        ];
      },
      low: 0,
      high: long,
      long: (v) => Math.max(0.05, 2 * lerp(rz, 0.02, clamp(v / long))),
      isClosed: false,
      find: ([, y, z]) => {
        const k = clamp((y - y0) / (y1 - y0));
        const halfZ = Math.max(0.05, lerp(rz, 0.02, k));
        return [clamp(0.5 - (sx * z) / (2 * halfZ)), k * long];
      },
    });
    const field = site.isDerelict
      ? tornIn(
          site,
          sheet,
          this.#seed + 220 + sx,
          1.85,
          site.isRuined ? -0.26 : -0.32,
        )
      : undefined;
    roofOver(site, sheet, this.#seed + 230 + sx, {
      green: 0.24,
      kind: site.roof,
      field,
    });
  }

  /** Scholarly ridge lantern cupola & optional reading-room stone chimneys. */
  #ridgeLanternCupola(): void {
    const site = this.#site;
    const r = clamp(Math.min(this.#w, this.#l) * 0.15, 0.56, 1.05);
    const tall = 1.05 + r * 0.65;
    cupola(site, frameAt(0, this.#ridgeY - 0.16, 0, 0), {
      radius: r,
      tall,
      seed: this.#seed + 260,
      shape: this.#cupolaShape,
      kind: site.roof,
    });
    if (this.#hasChimneys) {
      for (const s of SIDES) {
        addStoneChimneyStack(
          site,
          frameAt(s * (this.#w * 0.34), 0, -this.#l * 0.32, 0),
          {
            width: 0.68,
            topY: this.#ridgeY + 0.75,
            pots: 2,
            seed: this.#seed + 280 + s,
            hasBreast: false,
          },
        );
      }
    }
    if (!site.isRuined && this.#age <= 2) {
      addNightLamp(site, [0, this.#ridgeY + tall * 0.5, 0], 5.4, this.#age);
    }
  }

  /** Welcoming `lantern-post` beside the steps, scholar's garden beds & ruin overgrowth. */
  #welcomingLanternAndGrounds(): void {
    const site = this.#site;
    const draw = this.#draw;
    const porchR = this.#porchR;
    const postX = porchR * 0.88 + 0.55;
    const postZ = this.#l * 0.5 + porchR * 1.15;
    const post = lanternPost(
      {
        age: this.#age,
        seed: this.#seed + 300,
        height: 2.95 + site.rank * 0.08,
        material: "iron",
        arm: "scroll",
        reach: 7.4 + site.rank * 0.35,
      },
      site.parts,
    );
    mountOnSite(site, post, [postX, 0, postZ], -0.42);
    footBeds(
      site,
      site.draws("beds"),
      Math.hypot(this.#w, this.#l) * 0.5 + 0.55,
      {
        n: 10 + site.rank * 2,
        clear: 0.72,
        size: 0.96,
      },
    );
    if (site.decay > 0.3) {
      // Overgrown grass & moss cushions invading the stepped stone entry porch.
      jointGrass(
        site,
        [0, this.#plinthH * 0.45, postZ - 0.2],
        32,
        porchR * 0.95,
        draw,
      );
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU;
        site.paint.part("b/archive-moss", i % 6, mossTuft, {
          bag: "leaves",
          p: [
            Math.sin(a) * porchR * 0.75,
            this.#plinthH * lerp(0.3, 0.95, draw()),
            this.#l * 0.5 + porchR * 0.58 + Math.cos(a) * porchR * 0.75,
          ],
          turn: draw() * 6,
          size: lerp(0.2, 0.38, site.decay),
          full: lerp(0.45, 1, site.decay),
          row: i % 2 === 0 ? R.moss : R.lichen,
          tone: -0.09,
        });
      }
    }
    if (!site.isDerelict) return;
    // Ivy garlands draping the deep eaves and fallen slates around the reading hall.
    const zF = this.#l * 0.5 + this.#over * 0.65;
    garland(
      site,
      [
        [-this.#w * 0.44, this.#eaveY - 0.1, zF],
        [this.#w * 0.44, this.#eaveY - 0.1, zF],
      ],
      this.#seed + 340,
      { per: 120, drop: 1.45, bare: 0.25, wide: 0.24 },
    );
    const slateRow = ROOFS[site.roof].row;
    for (let i = 0; i < (site.isRuined ? 18 : 6); i++) {
      const a = draw() * TAU;
      const dist = Math.hypot(this.#w, this.#l) * 0.52 + range(draw, 0.2, 1.3);
      site
        .carver(
          frameAt(Math.sin(a) * dist, 0.025, Math.cos(a) * dist, draw() * 6),
        )
        .add(boxOf(0.24, 0.03, 0.3), slateRow, -0.08 + wobble(draw, 0.08));
    }
    rubble(
      site,
      site.draws("rubble"),
      site.isRuined ? 8 : 3,
      (d) => {
        const a = d() * TAU;
        const r = Math.hypot(this.#w, this.#l) * 0.55 + range(d, 0.3, 1.2);
        return [Math.sin(a) * r, Math.cos(a) * r];
      },
      { size: 0.34 + site.rank * 0.04 },
    );
  }
}

/** Builds a compositional Archive Pavilion with varied cupola crowns, stone palettes, chimneys & ivy. */
export function archivePavilion(
  asked: ArchivePavilionAsked,
  parts: Parts,
): Form {
  const defaults = pickBuildingDefaults("archive-pavilion", asked, {
    roofs: ["slate", "tile"],
  });
  const site = openSite(asked, "archive-pavilion", defaults, parts);
  const frontZ = new ArchivePavilion(site, asked.age, defaults.stone).build();
  return finishBuilding(site, frontZ, asked.weight);
}
